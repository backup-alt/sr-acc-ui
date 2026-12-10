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
  FinalizePackagingPayload,
  FinishedGoodsStockItem,
  PackagingPayload,
  PackagingRecord,
  PackagingStatus,
  QualityControlRecord,
  UpdatePackagingPayload,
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
  formatMoney,
  formatQty,
  todayIsoDate,
} from '../../../utils/format';

@Component({
  selector: 'app-packaging',
  standalone: false,
  templateUrl: './packaging.component.html',
  styleUrl: './packaging.component.scss',
})
export class PackagingComponent implements OnInit {
  private readonly api = inject(FinishedGoodsApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;

  protected readonly containerTypeOptions: readonly SelectOption[] = [
    { value: '200kg MS Drum', label: '200kg MS Drum', badge: '200 kg', badgeTone: 'blue' },
    { value: '50kg HDPE Carboy', label: '50kg HDPE Carboy', badge: '50 kg', badgeTone: 'blue' },
    { value: '35kg Jerrycan', label: '35kg Jerrycan', badge: '35 kg', badgeTone: 'blue' },
    { value: '25kg Jerrycan', label: '25kg Jerrycan', badge: '25 kg', badgeTone: 'blue' },
    { value: '1000kg IBC Tank', label: '1000kg IBC Tank', badge: '1000 kg', badgeTone: 'green' },
    { value: '25kg HDPE Bag', label: '25kg HDPE Bag', badge: '25 kg', badgeTone: 'amber' },
  ];

  protected readonly statusOptions: readonly SelectOption[] = [
    { value: 'draft', label: 'Draft (Not Yet Allocated)' },
    { value: 'packed', label: 'Packed (Allocates Stock)' },
    { value: 'dispatch_ready', label: 'Dispatch Ready' },
  ];

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly records = signal<PackagingRecord[]>([]);
  protected readonly releasedQcRecords = signal<QualityControlRecord[]>([]);
  protected readonly stockItems = signal<FinishedGoodsStockItem[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');

  protected readonly releasedQcOptions = computed<SelectOption[]>(() =>
    this.releasedQcRecords().map((qc) => ({
      value: qc._id,
      label: `${qc.qcNumber} · ${qc.sku} · Batch ${qc.batchNumber} (${this.qtyFmt(qc.approvedQty)} ${qc.unit})`,
      badge: 'Released',
      badgeTone: 'green' as const,
    })),
  );

  protected readonly sortOptions = dateSorts<PackagingRecord>(
    (row) => row.packedDate || row.createdAt,
    alphabetical<PackagingRecord>('Packaging # A–Z', (row) => row.packagingNumber),
    highestFirst<PackagingRecord>('Largest packed qty', (row) => row.totalPackedQty),
    highestFirst<PackagingRecord>('Highest overhead', (row) => row.totalPackagingOverhead),
  );

  protected readonly selected = signal<PackagingRecord | null>(null);
  protected readonly deleteTarget = signal<PackagingRecord | null>(null);

  // Finalize modal
  protected readonly finalizeTarget = signal<PackagingRecord | null>(null);
  protected readonly finalizeDispatchUnits = signal(0);
  protected readonly finalizeNotes = signal('');

  // Create / Edit modal
  protected readonly editorOpen = signal(false);
  protected readonly editingRecord = signal<PackagingRecord | null>(null);
  protected readonly editingId = computed(() => this.editingRecord()?._id ?? null);
  protected readonly formQcInspectionId = signal('');
  protected readonly formContainerType = signal('200kg MS Drum');
  protected readonly formPackSpec = signal('');
  protected readonly formUnitsPerPack = signal(200);
  protected readonly formPackCount = signal(1);
  protected readonly formDispatchReadyUnits = signal(1);
  protected readonly formOverheadPerUnit = signal(0);
  protected readonly formPackedBy = signal('');
  protected readonly formPackedDate = signal(todayIsoDate());
  protected readonly formStatus = signal<PackagingStatus>('packed');
  protected readonly formNotes = signal('');

  protected readonly selectedQcRecord = computed(
    () => this.releasedQcRecords().find((qc) => qc._id === this.formQcInspectionId()) ?? null,
  );

  protected readonly selectedBatchAvailableQty = computed(() => {
    const qc = this.selectedQcRecord();
    if (!qc) return null;
    const stock = this.stockItems().find((s) => s.sku === qc.sku);
    if (!stock) return null;
    const batch = (stock.batches ?? []).find((b) => b.batchNumber === qc.batchNumber);
    return batch ? batch.availableQty : stock.availableQty;
  });

  protected readonly previewTotalPackedQty = computed(() => {
    const units = Number(this.formUnitsPerPack()) || 0;
    const packs = Number(this.formPackCount()) || 0;
    return Number((units * packs).toFixed(3));
  });

  protected readonly previewTotalOverhead = computed(() => {
    const qty = this.previewTotalPackedQty();
    const rate = Number(this.formOverheadPerUnit()) || 0;
    return Number((qty * rate).toFixed(2));
  });

  protected readonly statusTabs = computed(() => {
    const rows = this.records();
    const count = (status: PackagingStatus) => rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All runs', count: rows.length },
      { key: 'draft', label: 'Draft', count: count('draft') },
      { key: 'packed', label: 'Packed', count: count('packed') },
      { key: 'dispatch_ready', label: 'Dispatch Ready', count: count('dispatch_ready') },
    ];
  });

  protected readonly filtered = computed(() => {
    const status = this.statusFilter();
    const query = this.searchTerm().trim().toLowerCase();
    return this.records().filter((rec) => {
      if (status !== 'all' && rec.status !== status) return false;
      if (!query) return true;
      return (
        rec.packagingNumber.toLowerCase().includes(query) ||
        rec.sku.toLowerCase().includes(query) ||
        rec.productName.toLowerCase().includes(query) ||
        rec.batchNumber.toLowerCase().includes(query) ||
        (rec.qcNumber || '').toLowerCase().includes(query) ||
        rec.containerType.toLowerCase().includes(query)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.records();
    const totalPackedQty = rows.reduce((sum, r) => sum + Number(r.totalPackedQty || 0), 0);
    const dispatchReadyCount = rows.filter((r) => r.status === 'dispatch_ready').length;
    const totalDispatchUnits = rows
      .filter((r) => r.status === 'dispatch_ready')
      .reduce((sum, r) => sum + Number(r.dispatchReadyUnits || r.packCount || 0), 0);
    const totalOverhead = rows.reduce((sum, r) => sum + Number(r.totalPackagingOverhead || 0), 0);
    return {
      totalRuns: rows.length,
      totalPackedQty,
      dispatchReadyCount,
      totalDispatchUnits,
      totalOverhead,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.finalizeTarget() && !this.saving()) {
      this.finalizeTarget.set(null);
    } else if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadPackaging();
    this.loadReleasedBatches();
  }

  protected loadPackaging(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listPackaging()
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

  private loadReleasedBatches(): void {
    this.api
      .listQualityControls({ releaseStatus: 'released' })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of<QualityControlRecord[]>([])),
      )
      .subscribe((rows) => {
        this.releasedQcRecords.set(rows.filter((r) => r.releaseStatus === 'released'));
      });

    this.api
      .listStock()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of<FinishedGoodsStockItem[]>([])),
      )
      .subscribe((rows) => this.stockItems.set(rows));
  }

  protected openCreate(): void {
    this.editingRecord.set(null);
    this.modalError.set('');
    const firstQc = this.releasedQcRecords()[0];
    this.formQcInspectionId.set(firstQc?._id ?? '');
    this.formContainerType.set('200kg MS Drum');
    this.formPackSpec.set('UN-approved closed-head steel drum, tamper-evident seal');
    this.formUnitsPerPack.set(200);
    this.formPackCount.set(1);
    this.formDispatchReadyUnits.set(1);
    this.formOverheadPerUnit.set(0);
    this.formPackedBy.set(this.session.user()?.name || '');
    this.formPackedDate.set(todayIsoDate());
    this.formStatus.set('packed');
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(record: PackagingRecord): void {
    if (record.status === 'dispatch_ready') {
      this.error.set(`Packaging ${record.packagingNumber} is finalized for dispatch and locked.`);
      return;
    }
    this.editingRecord.set(record);
    this.modalError.set('');
    this.formQcInspectionId.set(record.qcInspectionId || '');
    this.formContainerType.set(record.containerType);
    this.formPackSpec.set(record.packSpec || '');
    this.formUnitsPerPack.set(Number(record.unitsPerPack) || 1);
    this.formPackCount.set(Number(record.packCount) || 1);
    this.formDispatchReadyUnits.set(Number(record.dispatchReadyUnits) || 0);
    this.formOverheadPerUnit.set(Number(record.packagingOverheadPerUnit) || 0);
    this.formPackedBy.set(record.packedBy || '');
    this.formPackedDate.set(record.packedDate ? record.packedDate.slice(0, 10) : todayIsoDate());
    this.formStatus.set(record.status);
    this.formNotes.set(record.notes || '');
    this.editorOpen.set(true);
  }

  protected onContainerTypeChange(containerType: string): void {
    this.formContainerType.set(containerType);
    const match = containerType.match(/^(\d+(?:\.\d+)?)/);
    if (match) {
      this.formUnitsPerPack.set(Number(match[1]));
    }
  }

  protected savePackaging(): void {
    const qcInspectionId = this.formQcInspectionId().trim();
    const containerType = this.formContainerType().trim();
    const unitsPerPack = Number(this.formUnitsPerPack());
    const packCount = Number(this.formPackCount());
    const dispatchReadyUnits = Number(this.formDispatchReadyUnits()) || 0;
    const overheadPerUnit = Number(this.formOverheadPerUnit()) || 0;

    if (!qcInspectionId) {
      this.modalError.set('Select a QC-released batch before creating a packaging run.');
      return;
    }
    if (!containerType) {
      this.modalError.set('Container type is required.');
      return;
    }
    if (!Number.isFinite(unitsPerPack) || unitsPerPack <= 0) {
      this.modalError.set('Units per pack must be greater than zero.');
      return;
    }
    if (!Number.isInteger(packCount) || packCount <= 0) {
      this.modalError.set('Pack count must be a positive whole number.');
      return;
    }
    if (dispatchReadyUnits < 0 || overheadPerUnit < 0) {
      this.modalError.set('Dispatch-ready units and overhead rate cannot be negative.');
      return;
    }

    const existing = this.editingRecord();
    if (!existing) {
      const qc = this.selectedQcRecord();
      const payload: PackagingPayload = {
        qcInspectionId,
        qcNumber: qc?.qcNumber,
        productId: qc?.productId,
        sku: qc?.sku ?? '',
        productName: qc?.productName ?? '',
        batchNumber: qc?.batchNumber ?? '',
        containerType,
        packSpec: this.formPackSpec().trim(),
        unitsPerPack,
        packCount,
        dispatchReadyUnits,
        packagingOverheadPerUnit: overheadPerUnit,
        packedBy: this.formPackedBy().trim(),
        packedDate: this.formPackedDate() || undefined,
        status: this.formStatus(),
        notes: this.formNotes().trim(),
      };

      this.saving.set(true);
      this.modalError.set('');
      this.api
        .createPackaging(payload)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.saving.set(false)),
        )
        .subscribe({
          next: (saved) => {
            this.editorOpen.set(false);
            this.notice.set(
              `Packaging run ${saved.packagingNumber} saved (${saved.packCount} × ${saved.unitsPerPack} = ${this.qtyFmt(saved.totalPackedQty)}).`,
            );
            this.loadPackaging();
            this.loadReleasedBatches();
          },
          error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
        });
      return;
    }

    const updatePayload: UpdatePackagingPayload = {
      qcInspectionId,
      containerType,
      packSpec: this.formPackSpec().trim(),
      unitsPerPack,
      packCount,
      dispatchReadyUnits,
      packagingOverheadPerUnit: overheadPerUnit,
      packedBy: this.formPackedBy().trim(),
      packedDate: this.formPackedDate() || undefined,
      status: this.formStatus(),
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .updatePackaging(existing._id, updatePayload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Packaging run ${saved.packagingNumber} updated.`);
          this.loadPackaging();
          this.loadReleasedBatches();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected openFinalizeModal(record: PackagingRecord): void {
    this.finalizeTarget.set(record);
    this.modalError.set('');
    this.finalizeDispatchUnits.set(
      record.dispatchReadyUnits > 0 ? record.dispatchReadyUnits : record.packCount,
    );
    this.finalizeNotes.set(record.notes || '');
  }

  protected confirmFinalize(): void {
    const target = this.finalizeTarget();
    if (!target) return;
    const dispatchUnits = Number(this.finalizeDispatchUnits());
    if (!Number.isFinite(dispatchUnits) || dispatchUnits < 0) {
      this.modalError.set('Dispatch-ready unit count cannot be negative.');
      return;
    }

    const payload: FinalizePackagingPayload = {
      status: 'dispatch_ready',
      dispatchReadyUnits: dispatchUnits,
      packedBy: this.session.user()?.name || target.packedBy || undefined,
      notes: this.finalizeNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .finalizePackaging(target._id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (finalized) => {
          this.finalizeTarget.set(null);
          this.notice.set(
            `Packaging ${finalized.packagingNumber} finalized — ${finalized.dispatchReadyUnits} unit(s) marked Dispatch Ready.`,
          );
          this.loadPackaging();
          this.loadReleasedBatches();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deletePackaging(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Packaging run ${target.packagingNumber} deleted and stock reversed.`);
          if (this.selected()?._id === target._id) {
            this.selected.set(null);
          }
          this.loadPackaging();
          this.loadReleasedBatches();
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected statusBadgeTone(status: PackagingStatus): string {
    switch (status) {
      case 'dispatch_ready':
        return 'converted';
      case 'packed':
        return 'sent';
      case 'draft':
      default:
        return 'revised';
    }
  }

  protected statusLabel(status: PackagingStatus): string {
    const labels: Record<PackagingStatus, string> = {
      draft: 'Draft',
      packed: 'Packed',
      dispatch_ready: 'Dispatch Ready',
    };
    return labels[status] ?? status;
  }

  protected exportCsv(): void {
    const headers = [
      'Packaging #',
      'Packed Date',
      'QC #',
      'SKU',
      'Product Name',
      'Batch #',
      'Container Type',
      'Pack Count',
      'Units / Pack',
      'Total Packed Qty',
      'Dispatch-Ready Units',
      'Total Overhead',
      'Status',
    ];
    const rows = this.filtered().map((r) => [
      r.packagingNumber,
      r.packedDate ? r.packedDate.slice(0, 10) : '',
      r.qcNumber || '',
      r.sku,
      r.productName,
      r.batchNumber,
      r.containerType,
      r.packCount,
      r.unitsPerPack,
      r.totalPackedQty,
      r.dispatchReadyUnits,
      r.totalPackagingOverhead,
      r.status,
    ]);
    downloadCsv(`fg-packaging-${todayIsoDate()}.csv`, headers, rows);
  }
}
