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
  FinishedGoodsBatchQcStatus,
  FinishedGoodsMovementType,
  FinishedGoodsStockAdjustPayload,
  FinishedGoodsStockItem,
  FinishedGoodsStockPayload,
  FinishedGoodsStockStatus,
  ProductCatalogueItem,
} from '../../../interface/finished-goods';
import {
  FinishedGoodsApiService,
  finishedGoodsError,
} from '../../../services/finished-goods-api.service';
import { alphabetical, highestFirst } from '../../../shared/list-sort';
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
  selector: 'app-finished-goods-stock',
  standalone: false,
  templateUrl: './finished-goods-stock.component.html',
  styleUrl: './finished-goods-stock.component.scss',
})
export class FinishedGoodsStockComponent implements OnInit {
  private readonly api = inject(FinishedGoodsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly dateTimeFmt = formatDateTime;

  protected readonly adjustTypeOptions: readonly SelectOption[] = [
    {
      value: 'manual_in',
      label: 'Manual Stock In (+) — Add to Available Stock',
      badge: '+ In',
      badgeTone: 'green',
    },
    {
      value: 'manual_out',
      label: 'Manual Stock Out (-) — Deduct from Available Stock',
      badge: '- Out',
      badgeTone: 'amber',
    },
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

  protected readonly stockItems = signal<FinishedGoodsStockItem[]>([]);
  protected readonly catalogue = signal<ProductCatalogueItem[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');

  protected readonly catalogueOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Manual / Unlinked SKU' },
    ...this.catalogue().map((p) => ({
      value: p._id,
      label: `${p.sku} — ${p.productName}`,
      badge: p.unit,
      badgeTone: 'blue' as const,
    })),
  ]);

  protected readonly sortOptions = [
    alphabetical<FinishedGoodsStockItem>('Product A–Z', (row) => row.productName),
    alphabetical<FinishedGoodsStockItem>('SKU A–Z', (row) => row.sku),
    highestFirst<FinishedGoodsStockItem>('Highest available qty', (row) => row.availableQty),
    highestFirst<FinishedGoodsStockItem>('Highest pending QC', (row) => row.pendingQcQty),
    highestFirst<FinishedGoodsStockItem>('Highest packed qty', (row) => row.packedQty),
  ];

  protected readonly selected = signal<FinishedGoodsStockItem | null>(null);
  protected readonly detailTab = signal<'batches' | 'movements'>('batches');
  protected readonly deleteTarget = signal<FinishedGoodsStockItem | null>(null);

  // Create / Edit Stock Profile Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly formProductId = signal('');
  protected readonly formSku = signal('');
  protected readonly formProductName = signal('');
  protected readonly formUnit = signal('kg');
  protected readonly formReorderLevel = signal(100);
  protected readonly formUnitCost = signal(0);
  protected readonly formLocation = signal('Finished Goods Warehouse');

  // Guarded Stock Adjustment Modal
  protected readonly adjustTarget = signal<FinishedGoodsStockItem | null>(null);
  protected readonly adjustType = signal<'manual_in' | 'manual_out'>('manual_in');
  protected readonly adjustQty = signal(0);
  protected readonly adjustBatchNumber = signal('');
  protected readonly adjustReference = signal('');
  protected readonly adjustNotes = signal('');

  protected readonly statusTabs = computed(() => {
    const rows = this.stockItems();
    const count = (status: FinishedGoodsStockStatus) =>
      rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All SKUs', count: rows.length },
      { key: 'in_stock', label: 'In Stock', count: count('in_stock') },
      { key: 'qc_hold', label: 'QC Hold', count: count('qc_hold') },
      { key: 'low_stock', label: 'Low Stock', count: count('low_stock') },
      { key: 'out_of_stock', label: 'Out of Stock', count: count('out_of_stock') },
    ];
  });

  protected readonly filtered = computed(() => {
    const status = this.statusFilter();
    const query = this.searchTerm().trim().toLowerCase();
    return this.stockItems().filter((item) => {
      if (status !== 'all' && item.status !== status) return false;
      if (!query) return true;
      return (
        item.sku.toLowerCase().includes(query) ||
        item.productName.toLowerCase().includes(query) ||
        (item.location || '').toLowerCase().includes(query) ||
        (item.batches ?? []).some((b) => b.batchNumber.toLowerCase().includes(query))
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.stockItems();
    const pendingQc = rows.reduce((sum, r) => sum + Number(r.pendingQcQty || 0), 0);
    const available = rows.reduce((sum, r) => sum + Number(r.availableQty || 0), 0);
    const packed = rows.reduce((sum, r) => sum + Number(r.packedQty || 0), 0);
    const rejected = rows.reduce((sum, r) => sum + Number(r.rejectedQty || 0), 0);
    const lowOrOut = rows.filter(
      (r) => r.status === 'low_stock' || r.status === 'out_of_stock',
    ).length;
    const qcHoldCount = rows.filter((r) => r.pendingQcQty > 0).length;
    return {
      totalSkus: rows.length,
      pendingQc,
      available,
      packed,
      rejected,
      lowOrOut,
      qcHoldCount,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.adjustTarget() && !this.saving()) {
      this.adjustTarget.set(null);
    } else if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadStock();
    this.loadCatalogueOptions();
  }

  protected loadStock(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listStock()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => {
          this.stockItems.set(rows);
          const openItem = this.selected();
          if (openItem) {
            const refreshed = rows.find((r) => r._id === openItem._id) ?? null;
            this.selected.set(refreshed);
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

  protected openDetail(
    item: FinishedGoodsStockItem,
    tab: 'batches' | 'movements' = 'batches',
  ): void {
    this.detailTab.set(tab);
    this.selected.set(item);
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.modalError.set('');
    this.formProductId.set('');
    this.formSku.set('');
    this.formProductName.set('');
    this.formUnit.set('kg');
    this.formReorderLevel.set(100);
    this.formUnitCost.set(0);
    this.formLocation.set('Finished Goods Warehouse');
    this.editorOpen.set(true);
  }

  protected openEdit(item: FinishedGoodsStockItem): void {
    this.editingId.set(item._id);
    this.modalError.set('');
    this.formProductId.set(item.productId || '');
    this.formSku.set(item.sku);
    this.formProductName.set(item.productName);
    this.formUnit.set(item.unit || 'kg');
    this.formReorderLevel.set(Number(item.reorderLevel) || 0);
    this.formUnitCost.set(Number(item.unitCost) || 0);
    this.formLocation.set(item.location || '');
    this.editorOpen.set(true);
  }

  protected onCatalogueProductChange(productId: string): void {
    this.formProductId.set(productId);
    const match = this.catalogue().find((p) => p._id === productId);
    if (match) {
      this.formSku.set(match.sku);
      this.formProductName.set(match.productName);
      this.formUnit.set(match.unit || 'kg');
      if (this.formUnitCost() <= 0 && match.standardPrice > 0) {
        this.formUnitCost.set(match.standardPrice);
      }
    }
  }

  protected saveStockProfile(): void {
    const sku = this.formSku().trim().toUpperCase();
    const productName = this.formProductName().trim();
    const reorderLevel = Number(this.formReorderLevel());
    const unitCost = Number(this.formUnitCost());

    if (sku.length < 2) {
      this.modalError.set('SKU must be at least 2 characters.');
      return;
    }
    if (productName.length < 2) {
      this.modalError.set('Product name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
      this.modalError.set('Reorder level cannot be negative.');
      return;
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      this.modalError.set('Unit cost cannot be negative.');
      return;
    }

    const payload: FinishedGoodsStockPayload = {
      productId: this.formProductId() || undefined,
      sku,
      productName,
      unit: this.formUnit().trim() || 'kg',
      reorderLevel,
      unitCost,
      location: this.formLocation().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id ? this.api.updateStockItem(id, payload) : this.api.createStockItem(payload);

    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Finished goods stock record for ${saved.sku} saved.`);
          this.loadStock();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected openAdjust(item: FinishedGoodsStockItem): void {
    this.adjustTarget.set(item);
    this.modalError.set('');
    this.adjustType.set('manual_in');
    this.adjustQty.set(0);
    this.adjustBatchNumber.set('');
    this.adjustReference.set('');
    this.adjustNotes.set('');
  }

  protected submitAdjustment(): void {
    const target = this.adjustTarget();
    if (!target) return;

    const qty = Number(this.adjustQty());
    if (!Number.isFinite(qty) || qty <= 0) {
      this.modalError.set('Adjustment quantity must be greater than zero.');
      return;
    }
    if (this.adjustType() === 'manual_out' && qty > target.availableQty) {
      this.modalError.set(
        `Cannot deduct ${qty} ${target.unit}. Only ${target.availableQty} ${target.unit} of QC-released Available Stock is on hand (Pending QC stock is locked).`,
      );
      return;
    }

    const payload: FinishedGoodsStockAdjustPayload = {
      type: this.adjustType(),
      qty,
      batchNumber: this.adjustBatchNumber().trim() || undefined,
      referenceNumber: this.adjustReference().trim() || undefined,
      notes: this.adjustNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .adjustStock(target._id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.adjustTarget.set(null);
          const dir = payload.type === 'manual_in' ? '+' : '-';
          this.notice.set(
            `Adjusted ${updated.sku} available stock by ${dir}${qty} ${updated.unit}.`,
          );
          this.loadStock();
        },
        error: (err: unknown) => this.modalError.set(finishedGoodsError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteStockItem(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Finished goods stock record ${target.sku} deleted.`);
          if (this.selected()?._id === target._id) {
            this.selected.set(null);
          }
          this.loadStock();
        },
        error: (err: unknown) => this.error.set(finishedGoodsError(err)),
      });
  }

  protected stockStatusTone(status: FinishedGoodsStockStatus): string {
    switch (status) {
      case 'in_stock':
        return 'converted';
      case 'qc_hold':
      case 'low_stock':
        return 'revised';
      case 'out_of_stock':
        return 'expired';
      default:
        return 'draft';
    }
  }

  protected stockStatusLabel(status: FinishedGoodsStockStatus): string {
    const labels: Record<FinishedGoodsStockStatus, string> = {
      in_stock: 'In Stock',
      low_stock: 'Low Stock',
      out_of_stock: 'Out of Stock',
      qc_hold: 'QC Hold',
    };
    return labels[status] ?? status;
  }

  protected batchQcTone(status: FinishedGoodsBatchQcStatus): string {
    switch (status) {
      case 'released':
        return 'converted';
      case 'passed':
        return 'approved';
      case 'pending':
      case 'hold':
        return 'revised';
      case 'failed':
        return 'expired';
      default:
        return 'draft';
    }
  }

  protected movementLabel(type: FinishedGoodsMovementType): string {
    const labels: Record<FinishedGoodsMovementType, string> = {
      receipt_pending_qc: 'Receipt (Pending QC)',
      qc_release: 'QC Release',
      qc_reject: 'QC Reject',
      packaging_allocation: 'Packaging Allocation',
      packaging_reversal: 'Packaging Reversal',
      manual_in: 'Manual In (+)',
      manual_out: 'Manual Out (-)',
    };
    return labels[type] ?? type;
  }

  protected movementTone(type: FinishedGoodsMovementType): string {
    if (type === 'qc_release' || type === 'manual_in' || type === 'packaging_reversal') {
      return 'converted';
    }
    if (type === 'receipt_pending_qc' || type === 'packaging_allocation') {
      return 'sent';
    }
    if (type === 'manual_out') {
      return 'revised';
    }
    return 'expired';
  }

  protected exportCsv(): void {
    const headers = [
      'SKU',
      'Product Name',
      'Unit',
      'Pending QC Qty',
      'Available Qty',
      'Packed Qty',
      'Rejected Qty',
      'Reorder Level',
      'Unit Cost',
      'Location',
      'Status',
    ];
    const rows = this.filtered().map((item) => [
      item.sku,
      item.productName,
      item.unit,
      item.pendingQcQty,
      item.availableQty,
      item.packedQty,
      item.rejectedQty,
      item.reorderLevel,
      item.unitCost,
      item.location || '',
      item.status,
    ]);
    downloadCsv(`fg-stock-balances-${todayIsoDate()}.csv`, headers, rows);
  }
}
