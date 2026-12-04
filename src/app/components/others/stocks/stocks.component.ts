import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type {
  StockAdjustMode,
  StockItemPayload,
  StockItemRecord,
  StockItemType,
} from '../../../interface/others';
import { OthersApiService } from '../../../services/others-api.service';
import { salesError } from '../../../services/sales-api.service';
import { SessionService } from '../../../services/session.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

@Component({
  selector: 'app-stocks',
  standalone: false,
  templateUrl: './stocks.component.html',
  styleUrl: './stocks.component.scss',
})
export class StocksComponent implements OnInit {
  private readonly api = inject(OthersApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);

  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;
  protected readonly stockTypeOptions: readonly SelectOption[] = [
    { value: 'raw_material', label: 'Raw Material' },
    { value: 'finished_good', label: 'Finished Good' },
    { value: 'packaging', label: 'Packaging' },
    { value: 'consumable', label: 'Consumable' },
  ];
  protected readonly adjustModeOptions: readonly SelectOption[] = [
    { value: 'in', label: 'Stock In (+) — Receipt from Vendor / Production', badge: '+ In', badgeTone: 'green' },
    { value: 'out', label: 'Stock Out (-) — Issued to Floor / Dispatch', badge: '- Out', badgeTone: 'amber' },
    { value: 'set', label: 'Set Exact Count — Physical Stock Audit', badge: 'Audit', badgeTone: 'blue' },
  ];

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly stocks = signal<StockItemRecord[]>([]);
  protected readonly filterTab = signal('all');
  protected readonly searchTerm = signal('');

  protected readonly selected = signal<StockItemRecord | null>(null);
  protected readonly deleteTarget = signal<StockItemRecord | null>(null);

  // Add / Edit Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly formSku = signal('');
  protected readonly formName = signal('');
  protected readonly formType = signal<StockItemType>('raw_material');
  protected readonly formCategory = signal('Raw Material');
  protected readonly formHsn = signal('');
  protected readonly formUnit = signal('kg');
  protected readonly formQty = signal(0);
  protected readonly formReorder = signal(0);
  protected readonly formUnitCost = signal(0);
  protected readonly formLocation = signal('Main Store');
  protected readonly formBatch = signal('');
  protected readonly formSupplier = signal('');
  protected readonly formLastPurchaseDate = signal('');
  protected readonly formNotes = signal('');

  // Quick Stock Adjustment Modal
  protected readonly adjustTarget = signal<StockItemRecord | null>(null);
  protected readonly adjustMode = signal<StockAdjustMode>('in');
  protected readonly adjustQty = signal(0);
  protected readonly adjustBatch = signal('');
  protected readonly adjustSupplier = signal('');
  protected readonly adjustNotes = signal('');

  protected readonly filterTabs = computed(() => {
    const rows = this.stocks();
    const byType = (t: StockItemType) => rows.filter((r) => r.itemType === t).length;
    const alerts = rows.filter((r) => r.status === 'low_stock' || r.status === 'out_of_stock').length;
    return [
      { key: 'all', label: 'All Items', count: rows.length },
      { key: 'raw_material', label: 'Raw Materials', count: byType('raw_material') },
      { key: 'finished_good', label: 'Finished Goods', count: byType('finished_good') },
      { key: 'packaging', label: 'Packaging', count: byType('packaging') },
      { key: 'consumable', label: 'Consumables', count: byType('consumable') },
      { key: 'alerts', label: 'Low / Out of Stock', count: alerts },
    ];
  });

  protected readonly filtered = computed(() => {
    const tab = this.filterTab();
    const q = this.searchTerm().trim().toLowerCase();
    return this.stocks().filter((row) => {
      if (tab === 'alerts') {
        if (row.status !== 'low_stock' && row.status !== 'out_of_stock') return false;
      } else if (tab !== 'all' && row.itemType !== tab) {
        return false;
      }
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.itemName.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        (row.supplierName || '').toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        (row.batchNumber || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.stocks();
    const totalValue = rows.reduce((s, r) => s + r.stockValue, 0);
    const rawCount = rows.filter((r) => r.itemType === 'raw_material').length;
    const finishedCount = rows.filter((r) => r.itemType === 'finished_good').length;
    const alertCount = rows.filter(
      (r) => r.status === 'low_stock' || r.status === 'out_of_stock',
    ).length;
    return { total: rows.length, rawCount, finishedCount, alertCount, totalValue };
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
    this.loadStocks();
  }

  protected loadStocks(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listStocks()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => {
          this.stocks.set(rows);
          if (this.selected()) {
            this.selected.set(rows.find((r) => r._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.modalError.set('');
    this.formSku.set('');
    this.formName.set('');
    this.formType.set('raw_material');
    this.formCategory.set('Raw Material');
    this.formHsn.set('');
    this.formUnit.set('kg');
    this.formQty.set(0);
    this.formReorder.set(100);
    this.formUnitCost.set(0);
    this.formLocation.set('Main Store');
    this.formBatch.set('');
    this.formSupplier.set('');
    this.formLastPurchaseDate.set(todayIsoDate());
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(row: StockItemRecord): void {
    this.editingId.set(row._id);
    this.modalError.set('');
    this.formSku.set(row.sku);
    this.formName.set(row.itemName);
    this.formType.set(row.itemType);
    this.formCategory.set(row.category);
    this.formHsn.set(row.hsnCode || '');
    this.formUnit.set(row.unit);
    this.formQty.set(row.currentQty);
    this.formReorder.set(row.reorderLevel);
    this.formUnitCost.set(row.unitCost);
    this.formLocation.set(row.location);
    this.formBatch.set(row.batchNumber || '');
    this.formSupplier.set(row.supplierName || '');
    this.formLastPurchaseDate.set(row.lastPurchaseDate ? row.lastPurchaseDate.slice(0, 10) : '');
    this.formNotes.set(row.notes || '');
    this.editorOpen.set(true);
  }

  protected saveStock(): void {
    const sku = this.formSku().trim().toUpperCase();
    const itemName = this.formName().trim();
    if (sku.length < 2 || itemName.length < 2) {
      this.modalError.set('Enter a valid SKU and item name (at least 2 characters each).');
      return;
    }

    const payload: StockItemPayload = {
      sku,
      itemName,
      itemType: this.formType(),
      category: this.formCategory().trim() || 'General',
      hsnCode: this.formHsn().trim(),
      unit: this.formUnit().trim() || 'kg',
      currentQty: Math.max(0, Number(this.formQty()) || 0),
      reorderLevel: Math.max(0, Number(this.formReorder()) || 0),
      unitCost: Math.max(0, Number(this.formUnitCost()) || 0),
      location: this.formLocation().trim() || 'Main Store',
      batchNumber: this.formBatch().trim(),
      supplierName: this.formSupplier().trim(),
      lastPurchaseDate: this.formLastPurchaseDate() || undefined,
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id ? this.api.updateStock(id, payload) : this.api.createStock(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Stock item ${saved.sku} (${saved.itemName}) saved.`);
          this.loadStocks();
        },
        error: (err: unknown) => this.modalError.set(salesError(err)),
      });
  }

  protected openAdjust(row: StockItemRecord): void {
    this.adjustTarget.set(row);
    this.adjustMode.set('in');
    this.adjustQty.set(0);
    this.adjustBatch.set(row.batchNumber || '');
    this.adjustSupplier.set(row.supplierName || '');
    this.adjustNotes.set(row.notes || '');
    this.modalError.set('');
  }

  protected submitAdjust(): void {
    const target = this.adjustTarget();
    if (!target) return;
    const quantity = Number(this.adjustQty());
    if (Number.isNaN(quantity) || quantity < 0) {
      this.modalError.set('Enter a non-negative quantity.');
      return;
    }
    if (this.adjustMode() === 'out' && quantity > target.currentQty) {
      this.modalError.set(`Cannot deduct ${quantity} ${target.unit}; only ${target.currentQty} available.`);
      return;
    }

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .adjustStock(target._id, {
        mode: this.adjustMode(),
        quantity,
        batchNumber: this.adjustBatch().trim(),
        supplierName: this.adjustSupplier().trim(),
        notes: this.adjustNotes().trim(),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.adjustTarget.set(null);
          this.notice.set(
            `Updated stock for ${updated.sku}: ${updated.currentQty} ${updated.unit} (${updated.status.replace('_', ' ')}).`,
          );
          this.loadStocks();
        },
        error: (err: unknown) => this.modalError.set(salesError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteStock(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Stock item ${target.sku} removed.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadStocks();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected typeLabel(t: StockItemType): string {
    const map: Record<StockItemType, string> = {
      raw_material: 'Raw Material',
      finished_good: 'Finished Good',
      packaging: 'Packaging',
      consumable: 'Consumable',
    };
    return map[t] ?? t;
  }

  protected pillClass(status: string): string {
    if (status === 'in_stock') return 'pill green';
    if (status === 'low_stock') return 'pill amber';
    if (status === 'out_of_stock') return 'pill red';
    return 'pill neutral';
  }

  protected exportCsv(): void {
    const headers = [
      'SKU',
      'Item Name',
      'Type',
      'Category',
      'HSN',
      'Current Qty',
      'Unit',
      'Reorder Level',
      'Unit Cost',
      'Stock Value',
      'Location',
      'Batch',
      'Supplier / Source',
      'Status',
    ];
    const rows = this.filtered().map((r) => [
      r.sku,
      r.itemName,
      this.typeLabel(r.itemType),
      r.category,
      r.hsnCode || '',
      r.currentQty,
      r.unit,
      r.reorderLevel,
      r.unitCost,
      r.stockValue,
      r.location,
      r.batchNumber || '',
      r.supplierName || '',
      r.status,
    ]);
    downloadCsv(`stocks-${todayIsoDate()}.csv`, headers, rows);
  }
}
