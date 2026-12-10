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
  CalculateProductCostingPayload,
  ProductCatalogueItem,
  ProductCostingPayload,
  ProductCostingRecord,
  ProductCostingStatus,
  ProductionOrderCostingOption,
  UpdateProductCostingPayload,
} from '../../../interface/finished-goods';
import {
  FinishedGoodsApiService,
  finishedGoodsError,
} from '../../../services/finished-goods-api.service';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import {
  downloadCsv,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQty,
  todayIsoDate,
} from '../../../utils/format';

@Component({
  selector: 'app-product-costing',
  standalone: false,
  templateUrl: './product-costing.component.html',
  styleUrl: './product-costing.component.scss',
})
export class ProductCostingComponent implements OnInit {
  private readonly api = inject(FinishedGoodsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly dateTimeFmt = formatDateTime;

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

  protected readonly records = signal<ProductCostingRecord[]>([]);
  protected readonly catalogue = signal<ProductCatalogueItem[]>([]);
  protected readonly productionOrders = signal<ProductionOrderCostingOption[]>([]);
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

  protected readonly productionOrderOptions = computed<SelectOption[]>(() =>
    this.productionOrders().map((po) => ({
      value: po._id,
      label: `${po.orderNumber} — ${po.productSku} (${po.productName})`,
      badge: po.status,
      badgeTone: po.status === 'completed' ? ('green' as const) : ('amber' as const),
    })),
  );

  protected readonly sortOptions = dateSorts<ProductCostingRecord>(
    (row) => row.calculatedAt || row.createdAt,
    alphabetical<ProductCostingRecord>('Costing # A–Z', (row) => row.costingNumber),
    highestFirst<ProductCostingRecord>('Highest unit cost', (row) => row.unitCost),
    highestFirst<ProductCostingRecord>('Highest batch cost', (row) => row.totalBatchCost),
  );

  protected readonly selected = signal<ProductCostingRecord | null>(null);
  protected readonly finalizeTarget = signal<ProductCostingRecord | null>(null);
  protected readonly deleteTarget = signal<ProductCostingRecord | null>(null);

  // Auto-calculate from Production Order modal
  protected readonly autoCalcOpen = signal(false);
  protected readonly calcOrderId = signal('');
  protected readonly calcManualOrderId = signal('');
  protected readonly calcLaborCost = signal(0);
  protected readonly calcPackagingOverhead = signal(0);
  protected readonly calcNotes = signal('');

  // Manual Create / Edit modal
  protected readonly editorOpen = signal(false);
  protected readonly editingRecord = signal<ProductCostingRecord | null>(null);
  protected readonly editingId = computed(() => this.editingRecord()?._id ?? null);
  protected readonly formProductId = signal('');
  protected readonly formSku = signal('');
  protected readonly formProductName = signal('');
  protected readonly formBatchNumber = signal('');
  protected readonly formProductionOrderNumber = signal('');
  protected readonly formUnit = signal('kg');
  protected readonly formGrossProducedQty = signal(0);
  protected readonly formWastageScrapQty = signal(0);
  protected readonly formQcRejectedQty = signal(0);
  protected readonly formNetApprovedQty = signal(0);
  protected readonly formMaterialCost = signal(0);
  protected readonly formWastageCost = signal(0);
  protected readonly formLaborCost = signal(0);
  protected readonly formPackagingOverhead = signal(0);
  protected readonly formNotes = signal('');

  protected readonly previewTotalBatchCost = computed(
    () =>
      (Number(this.formMaterialCost()) || 0) +
      (Number(this.formWastageCost()) || 0) +
      (Number(this.formLaborCost()) || 0) +
      (Number(this.formPackagingOverhead()) || 0),
  );

  protected readonly previewEffectiveUnitCost = computed(() => {
    const netQty = Number(this.formNetApprovedQty()) || 0;
    if (netQty <= 0) return 0;
    return this.previewTotalBatchCost() / netQty;
  });

  protected readonly statusTabs = computed(() => {
    const rows = this.records();
    return [
      { key: 'all', label: 'All costings', count: rows.length },
      { key: 'draft', label: 'Draft', count: rows.filter((r) => r.status === 'draft').length },
      {
        key: 'finalized',
        label: 'Finalized',
        count: rows.filter((r) => r.status === 'finalized').length,
      },
    ];
  });

  protected readonly filtered = computed(() => {
    const status = this.statusFilter();
    const query = this.searchTerm().trim().toLowerCase();
    return this.records().filter((rec) => {
      if (status !== 'all' && rec.status !== status) return false;
      if (!query) return true;
      return (
        rec.costingNumber.toLowerCase().includes(query) ||
        rec.sku.toLowerCase().includes(query) ||
        rec.productName.toLowerCase().includes(query) ||
        (rec.batchNumber || '').toLowerCase().includes(query) ||
        (rec.productionOrderNumber || '').toLowerCase().includes(query)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.records();
    const finalized = rows.filter((r) => r.status === 'finalized');
    const drafts = rows.length - finalized.length;
    const totalBatchValue = rows.reduce((sum, r) => sum + Number(r.totalBatchCost || 0), 0);
    const totalApprovedQty = rows.reduce((sum, r) => sum + Number(r.netApprovedQty || 0), 0);
    const weightedUnitCost = totalApprovedQty > 0 ? totalBatchValue / totalApprovedQty : 0;
    return {
      total: rows.length,
      finalizedCount: finalized.length,
      draftCount: drafts,
      totalBatchValue,
      weightedUnitCost,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.finalizeTarget()) return;
    if (this.autoCalcOpen() && !this.saving()) {
      this.autoCalcOpen.set(false);
    } else if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadCostings();
    this.loadReferenceData();
  }

  protected loadCostings(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listProductCostings()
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

  private loadReferenceData(): void {
    this.api
      .listProductCatalogue({ status: 'active' })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of<ProductCatalogueItem[]>([])),
      )
      .subscribe((rows) => this.catalogue.set(rows));

    this.api
      .listOptionalProductionOrders()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((orders) => this.productionOrders.set(orders));
  }

  protected openAutoCalculate(): void {
    this.modalError.set('');
    this.calcOrderId.set(this.productionOrders()[0]?._id ?? '');
    this.calcManualOrderId.set('');
    this.calcLaborCost.set(0);
    this.calcPackagingOverhead.set(0);
    this.calcNotes.set('');
    this.autoCalcOpen.set(true);
  }

  protected runAutoCalculate(): void {
    const orderId = (this.calcOrderId() || this.calcManualOrderId()).trim();
    if (!orderId) {
      this.modalError.set('Select or enter a Production Order ID to calculate batch costing.');
      return;
    }

    const laborCost = Number(this.calcLaborCost()) || 0;
    const packagingOverhead = Number(this.calcPackagingOverhead()) || 0;
    if (laborCost < 0 || packagingOverhead < 0) {
      this.modalError.set('Labor/processing cost and packaging overhead cannot be negative.');
      return;
    }

    const payload: CalculateProductCostingPayload = {
      laborAndProcessingCost: laborCost,
      packagingOverhead: packagingOverhead > 0 ? packagingOverhead : undefined,
      notes: this.calcNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .calculateProductCosting(orderId, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (created) => {
          this.autoCalcOpen.set(false);
          this.selected.set(created);
          this.notice.set(
            `Calculated costing ${created.costingNumber} (${this.money(created.unitCost)} / ${created.unit}). Review and finalize when ready.`,
          );
          this.loadCostings();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected openCreate(): void {
    this.editingRecord.set(null);
    this.modalError.set('');
    this.formProductId.set('');
    this.formSku.set('');
    this.formProductName.set('');
    this.formBatchNumber.set('');
    this.formProductionOrderNumber.set('');
    this.formUnit.set('kg');
    this.formGrossProducedQty.set(0);
    this.formWastageScrapQty.set(0);
    this.formQcRejectedQty.set(0);
    this.formNetApprovedQty.set(0);
    this.formMaterialCost.set(0);
    this.formWastageCost.set(0);
    this.formLaborCost.set(0);
    this.formPackagingOverhead.set(0);
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(record: ProductCostingRecord): void {
    if (record.status === 'finalized') {
      this.error.set(`Costing ${record.costingNumber} is finalized and locked.`);
      return;
    }
    this.editingRecord.set(record);
    this.modalError.set('');
    this.formProductId.set(record.productId || '');
    this.formSku.set(record.sku);
    this.formProductName.set(record.productName);
    this.formBatchNumber.set(record.batchNumber || '');
    this.formProductionOrderNumber.set(record.productionOrderNumber || '');
    this.formUnit.set(record.unit || 'kg');
    this.formGrossProducedQty.set(Number(record.grossProducedQty) || 0);
    this.formWastageScrapQty.set(Number(record.wastageScrapQty) || 0);
    this.formQcRejectedQty.set(Number(record.qcRejectedQty) || 0);
    this.formNetApprovedQty.set(Number(record.netApprovedQty) || 0);
    this.formMaterialCost.set(Number(record.materialCost) || 0);
    this.formWastageCost.set(Number(record.wastageCost) || 0);
    this.formLaborCost.set(Number(record.laborAndProcessingCost) || 0);
    this.formPackagingOverhead.set(Number(record.packagingOverhead) || 0);
    this.formNotes.set(record.notes || '');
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

  protected syncNetApprovedQty(): void {
    const gross = Number(this.formGrossProducedQty()) || 0;
    const scrap = Number(this.formWastageScrapQty()) || 0;
    const rejected = Number(this.formQcRejectedQty()) || 0;
    this.formNetApprovedQty.set(Math.max(0, Number((gross - scrap - rejected).toFixed(3))));
  }

  protected saveCosting(): void {
    const grossProducedQty = Number(this.formGrossProducedQty());
    const wastageScrapQty = Number(this.formWastageScrapQty()) || 0;
    const qcRejectedQty = Number(this.formQcRejectedQty()) || 0;
    const netApprovedQty = Number(this.formNetApprovedQty());
    const materialCost = Number(this.formMaterialCost()) || 0;
    const wastageCost = Number(this.formWastageCost()) || 0;
    const laborAndProcessingCost = Number(this.formLaborCost()) || 0;
    const packagingOverhead = Number(this.formPackagingOverhead()) || 0;

    if (!Number.isFinite(grossProducedQty) || grossProducedQty <= 0) {
      this.modalError.set('Gross produced quantity must be greater than zero.');
      return;
    }
    if (
      wastageScrapQty < 0 ||
      qcRejectedQty < 0 ||
      netApprovedQty < 0 ||
      materialCost < 0 ||
      wastageCost < 0 ||
      laborAndProcessingCost < 0 ||
      packagingOverhead < 0
    ) {
      this.modalError.set('Quantities and cost components cannot be negative.');
      return;
    }

    const existing = this.editingRecord();
    if (!existing) {
      const sku = this.formSku().trim().toUpperCase();
      const productName = this.formProductName().trim();
      if (sku.length < 2 || productName.length < 2) {
        this.modalError.set('SKU and product name are required.');
        return;
      }

      const payload: ProductCostingPayload = {
        productId: this.formProductId() || undefined,
        sku,
        productName,
        batchNumber: this.formBatchNumber().trim().toUpperCase() || undefined,
        productionOrderNumber: this.formProductionOrderNumber().trim() || undefined,
        unit: this.formUnit().trim() || 'kg',
        grossProducedQty,
        wastageScrapQty,
        qcRejectedQty,
        netApprovedQty,
        materialCost,
        wastageCost,
        laborAndProcessingCost,
        packagingOverhead,
        notes: this.formNotes().trim(),
      };

      this.saving.set(true);
      this.modalError.set('');
      this.api
        .createProductCosting(payload)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.saving.set(false)),
        )
        .subscribe({
          next: (saved) => {
            this.editorOpen.set(false);
            this.notice.set(`Costing sheet ${saved.costingNumber} created.`);
            this.loadCostings();
          },
          error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
        });
      return;
    }

    const updatePayload: UpdateProductCostingPayload = {
      grossProducedQty,
      wastageScrapQty,
      qcRejectedQty,
      netApprovedQty,
      materialCost,
      wastageCost,
      laborAndProcessingCost,
      packagingOverhead,
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .updateProductCosting(existing._id, updatePayload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Costing sheet ${saved.costingNumber} updated.`);
          this.loadCostings();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected confirmFinalize(): void {
    const target = this.finalizeTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .finalizeProductCosting(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.finalizeTarget.set(null);
        }),
      )
      .subscribe({
        next: (finalized) => {
          this.notice.set(
            `Costing ${finalized.costingNumber} finalized at ${this.money(finalized.unitCost)} / ${finalized.unit}.`,
          );
          this.loadCostings();
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteProductCosting(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Costing sheet ${target.costingNumber} deleted.`);
          if (this.selected()?._id === target._id) {
            this.selected.set(null);
          }
          this.loadCostings();
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected statusBadgeTone(status: ProductCostingStatus): string {
    return status === 'finalized' ? 'converted' : 'revised';
  }

  protected statusLabel(status: ProductCostingStatus): string {
    return status === 'finalized' ? 'Finalized' : 'Draft';
  }

  protected exportCsv(): void {
    const headers = [
      'Costing #',
      'PO #',
      'SKU',
      'Product Name',
      'Batch #',
      'Unit',
      'Gross Qty',
      'Wastage Qty',
      'QC Rejected Qty',
      'Net Approved Qty',
      'Material Cost',
      'Wastage Cost',
      'Labor & Processing Cost',
      'Packaging Overhead',
      'Total Batch Cost',
      'Effective Unit Cost',
      'Status',
    ];
    const rows = this.filtered().map((r) => [
      r.costingNumber,
      r.productionOrderNumber || '',
      r.sku,
      r.productName,
      r.batchNumber || '',
      r.unit,
      r.grossProducedQty,
      r.wastageScrapQty,
      r.qcRejectedQty,
      r.netApprovedQty,
      r.materialCost,
      r.wastageCost,
      r.laborAndProcessingCost,
      r.packagingOverhead,
      r.totalBatchCost,
      r.unitCost,
      r.status,
    ]);
    downloadCsv(`fg-product-costing-${todayIsoDate()}.csv`, headers, rows);
  }
}
