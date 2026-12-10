import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, of } from 'rxjs';
import type {
  ProductCatalogueItem,
  QualityControlChecklistItem,
  QualityControlPayload,
  QualityControlRecord,
  QualityControlReleaseStatus,
  QualityControlStatus,
  ReleaseQualityControlPayload,
  UpdateQualityControlPayload,
} from '../../../interface/finished-goods';
import {
  FinishedGoodsApiService,
  finishedGoodsError,
} from '../../../services/finished-goods-api.service';
import { SessionService } from '../../../services/session.service';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import {
  downloadCsv,
  formatDate,
  formatDateTime,
  formatQty,
  todayIsoDate,
} from '../../../utils/format';

function defaultChecklist(): QualityControlChecklistItem[] {
  return [
    {
      parameter: 'Viscosity @ 25°C',
      specification: '350 – 450 cPs',
      actualResult: '',
      passed: true,
    },
    { parameter: 'Acid Value', specification: '< 25 mg KOH/g', actualResult: '', passed: true },
    { parameter: 'Gel Time @ 25°C', specification: '14 – 18 min', actualResult: '', passed: true },
    {
      parameter: 'Appearance & Clarity',
      specification: 'Clear, free of foreign matter',
      actualResult: '',
      passed: true,
    },
  ];
}

@Component({
  selector: 'app-quality-control',
  standalone: false,
  templateUrl: './quality-control.component.html',
  styleUrl: './quality-control.component.scss',
})
export class QualityControlComponent implements OnInit {
  private readonly api = inject(FinishedGoodsApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);

  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly dateTimeFmt = formatDateTime;

  protected readonly qcStatusOptions: readonly SelectOption[] = [
    { value: 'pending', label: 'Pending Inspection', badge: 'Pending', badgeTone: 'amber' },
    { value: 'hold', label: 'On Hold (Investigation)', badge: 'Hold', badgeTone: 'amber' },
    {
      value: 'passed',
      label: 'Passed (Ready for Stock Release)',
      badge: 'Pass',
      badgeTone: 'green',
    },
    { value: 'failed', label: 'Failed (Reject Batch)', badge: 'Fail', badgeTone: 'amber' },
  ];

  protected readonly unitOptions: readonly SelectOption[] = [
    { value: 'kg', label: 'Kilograms (kg)' },
    { value: 'ltr', label: 'Litres (ltr)' },
    { value: 'drum', label: 'Drums' },
    { value: 'mt', label: 'Metric Tons (MT)' },
    { value: 'pcs', label: 'Pieces (pcs)' },
  ];

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly records = signal<QualityControlRecord[]>([]);
  protected readonly catalogue = signal<ProductCatalogueItem[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');

  protected readonly catalogueOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Manual SKU Entry' },
    ...this.catalogue().map((p) => ({
      value: p._id,
      label: `${p.sku} — ${p.productName}`,
      badge: p.unit,
      badgeTone: 'blue' as const,
    })),
  ]);

  protected readonly sortOptions = dateSorts<QualityControlRecord>(
    (row) => row.inspectionDate || row.createdAt,
    alphabetical<QualityControlRecord>('QC # A–Z', (row) => row.qcNumber),
    highestFirst<QualityControlRecord>('Largest inspected qty', (row) => row.inspectedQty),
  );

  protected readonly selected = signal<QualityControlRecord | null>(null);
  protected readonly deleteTarget = signal<QualityControlRecord | null>(null);

  // Release to Stock Modal
  protected readonly releaseTarget = signal<QualityControlRecord | null>(null);
  protected readonly releaseBy = signal('');
  protected readonly releaseRemarks = signal('');

  // Create / Edit Inspection Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingRecord = signal<QualityControlRecord | null>(null);
  protected readonly editingId = computed(() => this.editingRecord()?._id ?? null);
  protected readonly formProductId = signal('');
  protected readonly formSku = signal('');
  protected readonly formProductName = signal('');
  protected readonly formBatchNumber = signal('');
  protected readonly formUnit = signal('kg');
  protected readonly formProductionOrderNumber = signal('');
  protected readonly formProductionReceiptNumber = signal('');
  protected readonly formInspectedQty = signal(0);
  protected readonly formApprovedQty = signal(0);
  protected readonly formRejectedQty = signal(0);
  protected readonly formStatus = signal<QualityControlStatus>('pending');
  protected readonly formInspectorName = signal('');
  protected readonly formInspectionDate = signal(todayIsoDate());
  protected readonly formRejectionReason = signal('');
  protected readonly formRemarks = signal('');
  protected readonly formChecklist = signal<QualityControlChecklistItem[]>(defaultChecklist());

  protected readonly statusTabs = computed(() => {
    const rows = this.records();
    const count = (status: QualityControlStatus) => rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All inspections', count: rows.length },
      { key: 'pending', label: 'Pending', count: count('pending') },
      { key: 'hold', label: 'On Hold', count: count('hold') },
      { key: 'passed', label: 'Passed', count: count('passed') },
      { key: 'failed', label: 'Failed', count: count('failed') },
    ];
  });

  protected readonly filtered = computed(() => {
    const status = this.statusFilter();
    const query = this.searchTerm().trim().toLowerCase();
    return this.records().filter((rec) => {
      if (status !== 'all' && rec.status !== status) return false;
      if (!query) return true;
      return (
        rec.qcNumber.toLowerCase().includes(query) ||
        rec.sku.toLowerCase().includes(query) ||
        rec.productName.toLowerCase().includes(query) ||
        rec.batchNumber.toLowerCase().includes(query) ||
        (rec.productionOrderNumber || '').toLowerCase().includes(query) ||
        (rec.productionReceiptNumber || '').toLowerCase().includes(query) ||
        (rec.inspectorName || '').toLowerCase().includes(query)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.records();
    const pendingOrHold = rows.filter((r) => r.status === 'pending' || r.status === 'hold').length;
    const readyToRelease = rows.filter((r) => this.canRelease(r)).length;
    const released = rows.filter((r) => r.releaseStatus === 'released').length;
    const approvedQty = rows
      .filter((r) => r.releaseStatus === 'released')
      .reduce((sum, r) => sum + Number(r.approvedQty || 0), 0);
    const rejectedQty = rows.reduce((sum, r) => sum + Number(r.rejectedQty || 0), 0);
    return {
      total: rows.length,
      pendingOrHold,
      readyToRelease,
      released,
      approvedQty,
      rejectedQty,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.releaseTarget() && !this.saving()) {
      this.releaseTarget.set(null);
    } else if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadRecords();
    this.loadCatalogueOptions();
  }

  protected loadRecords(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listQualityControls()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => {
          this.records.set(rows);
          const openItem = this.selected();
          if (openItem) {
            this.selected.set(rows.find((r) => r._id === openItem._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  private loadCatalogueOptions(): void {
    this.api
      .listProductCatalogue({ status: 'active' })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of<ProductCatalogueItem[]>([])),
      )
      .subscribe((rows) => this.catalogue.set(rows));
  }

  protected canRelease(record: QualityControlRecord): boolean {
    return (
      record.status === 'passed' && record.approvedQty > 0 && record.releaseStatus !== 'released'
    );
  }

  protected checklistPassedCount(record: QualityControlRecord): number {
    return (record.checklist ?? []).filter((row) => row.passed).length;
  }

  protected openCreate(): void {
    this.editingRecord.set(null);
    this.modalError.set('');
    this.formProductId.set('');
    this.formSku.set('');
    this.formProductName.set('');
    this.formBatchNumber.set('');
    this.formUnit.set('kg');
    this.formProductionOrderNumber.set('');
    this.formProductionReceiptNumber.set('');
    this.formInspectedQty.set(0);
    this.formApprovedQty.set(0);
    this.formRejectedQty.set(0);
    this.formStatus.set('pending');
    this.formInspectorName.set(this.session.user()?.name || '');
    this.formInspectionDate.set(todayIsoDate());
    this.formRejectionReason.set('');
    this.formRemarks.set('');
    this.formChecklist.set(defaultChecklist());
    this.editorOpen.set(true);
  }

  protected openEdit(record: QualityControlRecord): void {
    if (record.releaseStatus === 'released') {
      this.error.set(`QC record ${record.qcNumber} is already released to stock and locked.`);
      return;
    }
    this.editingRecord.set(record);
    this.modalError.set('');
    this.formProductId.set(record.productId || '');
    this.formSku.set(record.sku);
    this.formProductName.set(record.productName);
    this.formBatchNumber.set(record.batchNumber);
    this.formUnit.set(record.unit || 'kg');
    this.formProductionOrderNumber.set(record.productionOrderNumber || '');
    this.formProductionReceiptNumber.set(record.productionReceiptNumber || '');
    this.formInspectedQty.set(Number(record.inspectedQty) || 0);
    this.formApprovedQty.set(Number(record.approvedQty) || 0);
    this.formRejectedQty.set(Number(record.rejectedQty) || 0);
    this.formStatus.set(record.status);
    this.formInspectorName.set(record.inspectorName || this.session.user()?.name || '');
    this.formInspectionDate.set(
      record.inspectionDate ? record.inspectionDate.slice(0, 10) : todayIsoDate(),
    );
    this.formRejectionReason.set(record.rejectionReason || '');
    this.formRemarks.set(record.remarks || '');
    this.formChecklist.set(
      record.checklist && record.checklist.length > 0
        ? record.checklist.map((row) => ({ ...row }))
        : defaultChecklist(),
    );
    this.editorOpen.set(true);
  }

  protected onCatalogueProductChange(productId: string): void {
    this.formProductId.set(productId);
    const match = this.catalogue().find((p) => p._id === productId);
    if (match) {
      this.formSku.set(match.sku);
      this.formProductName.set(match.productName);
      this.formUnit.set(match.unit || 'kg');
    }
  }

  protected approveFullQuantity(): void {
    const inspected = Number(this.formInspectedQty()) || 0;
    if (inspected > 0) {
      this.formApprovedQty.set(inspected);
      this.formRejectedQty.set(0);
      this.formStatus.set('passed');
    }
  }

  protected addChecklistRow(): void {
    this.formChecklist.update((rows) => [
      ...rows,
      { parameter: '', specification: '', actualResult: '', passed: true },
    ]);
  }

  protected removeChecklistRow(index: number): void {
    this.formChecklist.update((rows) => rows.filter((_, i) => i !== index));
  }

  protected updateChecklistField(
    index: number,
    field: keyof QualityControlChecklistItem,
    value: string | boolean,
  ): void {
    this.formChecklist.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  protected saveInspection(): void {
    const inspectedQty = Number(this.formInspectedQty());
    const approvedQty = Number(this.formApprovedQty());
    const rejectedQty = Number(this.formRejectedQty());

    if (!Number.isFinite(inspectedQty) || inspectedQty <= 0) {
      this.modalError.set('Inspected quantity must be greater than zero.');
      return;
    }
    if (
      !Number.isFinite(approvedQty) ||
      approvedQty < 0 ||
      !Number.isFinite(rejectedQty) ||
      rejectedQty < 0
    ) {
      this.modalError.set('Approved and rejected quantities cannot be negative.');
      return;
    }
    if (approvedQty + rejectedQty > inspectedQty + 1e-6) {
      this.modalError.set('Approved qty + Rejected qty cannot exceed Inspected qty.');
      return;
    }

    const cleanedChecklist = this.formChecklist()
      .map((row) => ({
        parameter: row.parameter.trim(),
        specification: row.specification.trim(),
        actualResult: row.actualResult.trim(),
        passed: !!row.passed,
      }))
      .filter((row) => row.parameter.length > 0);

    const existing = this.editingRecord();
    if (!existing) {
      const sku = this.formSku().trim().toUpperCase();
      const productName = this.formProductName().trim();
      const batchNumber = this.formBatchNumber().trim().toUpperCase();
      if (sku.length < 2) {
        this.modalError.set('SKU must be at least 2 characters.');
        return;
      }
      if (productName.length < 2) {
        this.modalError.set('Product name must be at least 2 characters.');
        return;
      }
      if (batchNumber.length < 2) {
        this.modalError.set('Batch number is required.');
        return;
      }

      const payload: QualityControlPayload = {
        productId: this.formProductId() || undefined,
        sku,
        productName,
        batchNumber,
        unit: this.formUnit().trim() || 'kg',
        productionOrderNumber: this.formProductionOrderNumber().trim() || undefined,
        productionReceiptNumber: this.formProductionReceiptNumber().trim() || undefined,
        inspectedQty,
        approvedQty,
        rejectedQty,
        checklist: cleanedChecklist,
        status: this.formStatus(),
        inspectorName: this.formInspectorName().trim(),
        inspectionDate: this.formInspectionDate() || undefined,
        rejectionReason: this.formRejectionReason().trim(),
        remarks: this.formRemarks().trim(),
      };

      this.saving.set(true);
      this.modalError.set('');
      this.api
        .createQualityControl(payload)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.saving.set(false)),
        )
        .subscribe({
          next: (saved) => {
            this.editorOpen.set(false);
            this.notice.set(
              `QC inspection ${saved.qcNumber} created (batch ${saved.batchNumber}).`,
            );
            this.loadRecords();
          },
          error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
        });
      return;
    }

    const updatePayload: UpdateQualityControlPayload = {
      inspectedQty,
      approvedQty,
      rejectedQty,
      checklist: cleanedChecklist,
      status: this.formStatus(),
      inspectorName: this.formInspectorName().trim(),
      inspectionDate: this.formInspectionDate() || undefined,
      rejectionReason: this.formRejectionReason().trim(),
      remarks: this.formRemarks().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .updateQualityControl(existing._id, updatePayload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`QC inspection ${saved.qcNumber} updated.`);
          this.loadRecords();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected openReleaseModal(record: QualityControlRecord): void {
    this.releaseTarget.set(record);
    this.modalError.set('');
    this.releaseBy.set(this.session.user()?.name || record.inspectorName || '');
    this.releaseRemarks.set(record.remarks || '');
  }

  protected confirmRelease(): void {
    const target = this.releaseTarget();
    if (!target) return;

    const payload: ReleaseQualityControlPayload = {
      releasedBy: this.releaseBy().trim() || undefined,
      remarks: this.releaseRemarks().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .releaseQualityControl(target._id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (released) => {
          this.releaseTarget.set(null);
          this.notice.set(
            `Released ${released.qcNumber} (Batch ${released.batchNumber}): ${this.qtyFmt(released.approvedQty)} ${released.unit} moved to Available Finished Goods Stock.`,
          );
          this.loadRecords();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteQualityControl(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`QC inspection ${target.qcNumber} deleted.`);
          if (this.selected()?._id === target._id) {
            this.selected.set(null);
          }
          this.loadRecords();
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected qcStatusTone(status: QualityControlStatus): string {
    switch (status) {
      case 'passed':
        return 'converted';
      case 'pending':
      case 'hold':
        return 'revised';
      case 'failed':
        return 'expired';
      default:
        return 'draft';
    }
  }

  protected releaseStatusTone(status: QualityControlReleaseStatus): string {
    switch (status) {
      case 'released':
        return 'approved';
      case 'held':
        return 'revised';
      case 'rejected':
        return 'expired';
      default:
        return 'draft';
    }
  }

  protected exportCsv(): void {
    const headers = [
      'QC Number',
      'Inspection Date',
      'SKU',
      'Product Name',
      'Batch Number',
      'Unit',
      'Inspected Qty',
      'Approved Qty',
      'Rejected Qty',
      'QC Status',
      'Release Status',
      'Inspector',
      'Released By',
    ];
    const rows = this.filtered().map((r) => [
      r.qcNumber,
      r.inspectionDate ? r.inspectionDate.slice(0, 10) : '',
      r.sku,
      r.productName,
      r.batchNumber,
      r.unit,
      r.inspectedQty,
      r.approvedQty,
      r.rejectedQty,
      r.status,
      r.releaseStatus,
      r.inspectorName || '',
      r.releasedBy || '',
    ]);
    downloadCsv(`fg-quality-control-${todayIsoDate()}.csv`, headers, rows);
  }
}
