import { Component, DestroyRef, HostListener, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, of } from 'rxjs';
import type {
  BatchExpiryStatus,
  PurchaseOrderOption,
  StockAdjustMode,
  StockBatchItemRecord,
  StockBatchItemsSummary,
  StockBatchPayload,
  StockBatchRecord,
  StockItemPayload,
  StockItemRecord,
  StockItemType,
  StockItemUpdatePayload,
} from '../../../interface/others';
import { BatchQrModalComponent } from './batch-qr-modal/batch-qr-modal.component';
import { OthersApiService } from '../../../services/others-api.service';
import { salesError } from '../../../services/sales-api.service';
import { SessionService } from '../../../services/session.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { alphabetical, highestFirst } from '../../../shared/list-sort';
import { downloadCsv, formatDate, formatDateTime, formatMoney, todayIsoDate } from '../../../utils/format';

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
  protected readonly dateTimeFmt = formatDateTime;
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
  protected readonly seeding = signal(false);
  protected readonly printingQr = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly qrError = signal('');
  protected readonly notice = signal('');

  protected readonly stocks = signal<StockItemRecord[]>([]);
  protected readonly purchaseOrders = signal<PurchaseOrderOption[]>([]);
  protected readonly poSelectOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Manual Stock' },
    ...this.purchaseOrders().map((po) => ({
      value: po._id,
      label: po.vendorName ? `${po.orderNumber} — ${po.vendorName}` : po.orderNumber,
    })),
  ]);
  protected readonly filterTab = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly hasActiveFilters = computed(() => this.filterTab() !== 'all' || this.searchTerm().trim().length > 0);
  protected readonly sortOptions = [
    alphabetical<StockItemRecord>('Item name A–Z', (row) => row.itemName),
    alphabetical<StockItemRecord>('Item name Z–A', (row) => row.itemName, true),
    highestFirst<StockItemRecord>('Highest stock value', (row) => row.stockValue),
    alphabetical<StockItemRecord>('SKU A–Z', (row) => row.sku),
  ];
  protected readonly expandedIds = signal<Record<string, boolean>>({});

  protected readonly selected = signal<StockItemRecord | null>(null);
  protected readonly deleteTarget = signal<StockItemRecord | null>(null);
  protected readonly deleteBatchTarget = signal<{ product: StockItemRecord; batch: StockBatchRecord } | null>(null);
  protected readonly qrTarget = signal<{ product: StockItemRecord; batch: StockBatchRecord | null } | null>(null);
  @ViewChild(BatchQrModalComponent) private batchQrModal?: BatchQrModalComponent;

  // View Batch Individual QR Items Modal
  protected readonly viewItemsTarget = signal<{ product: StockItemRecord; batch: StockBatchRecord } | null>(null);
  protected readonly viewItemsLoading = signal(false);
  protected readonly viewItemsSeeding = signal(false);
  protected readonly viewItemsError = signal('');
  protected readonly viewItemsList = signal<StockBatchItemRecord[]>([]);
  protected readonly viewItemsSummary = signal<StockBatchItemsSummary>({
    total: 0,
    stored: 0,
    taken: 0,
    expiringSoon: 0,
    expired: 0,
  });
  protected readonly viewItemsFilter = signal<'all' | 'stored' | 'taken' | 'expiring'>('all');
  protected readonly viewItemsSearch = signal('');

  protected readonly viewItemsExpiryWarningCount = computed(() => {
    const s = this.viewItemsSummary();
    return s.expiringSoon + s.expired;
  });

  protected readonly filteredViewItems = computed(() => {
    const tab = this.viewItemsFilter();
    const q = this.viewItemsSearch().trim().toLowerCase();
    return this.viewItemsList().filter((row) => {
      if (tab === 'stored' && row.status !== 'stored') return false;
      if (tab === 'taken' && row.status !== 'taken') return false;
      if (tab === 'expiring' && row.expiryStatus !== 'expired' && row.expiryStatus !== 'expiring_soon') return false;
      if (!q) return true;
      return (
        row.drumId.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        row.materialName.toLowerCase().includes(q) ||
        row.productSku.toLowerCase().includes(q)
      );
    });
  });

  // Add / Edit Product Modal
  protected readonly editorOpen = signal(false);
  private readonly editingItem = signal<StockItemRecord | null>(null);
  protected readonly editingId = computed(() => this.editingItem()?._id ?? null);
  protected readonly formSku = signal('');
  protected readonly formName = signal('');
  protected readonly formType = signal<StockItemType>('finished_good');
  protected readonly formCategory = signal('Polyester Resin');
  protected readonly formHsn = signal('');
  protected readonly formUnit = signal('kg');
  protected readonly formQty = signal(0);
  protected readonly formReorder = signal(100);
  protected readonly formUnitCost = signal(0);
  protected readonly formLocation = signal('Main Store');
  protected readonly formPurchaseOrderId = signal('');
  protected readonly formBatch = signal('');
  protected readonly formInitialBatchExpiry = signal('');
  protected readonly formInitialBatchPackSize = signal('');
  protected readonly formSupplier = signal('');
  protected readonly formLastPurchaseDate = signal('');
  protected readonly formNotes = signal('');

  // Add / Edit Batch Modal
  protected readonly batchModalProduct = signal<StockItemRecord | null>(null);
  protected readonly editingBatch = signal<StockBatchRecord | null>(null);
  protected readonly batchMode = signal<'create' | 'edit' | 'add_qty'>('create');
  protected readonly batchSku = signal('');
  protected readonly batchExpiryDate = signal('');
  protected readonly batchPurchasePrice = signal(0);
  protected readonly batchQuantity = signal(0);
  protected readonly batchPackSize = signal('');
  protected readonly batchSupplier = signal('');
  protected readonly batchPurchaseOrderId = signal('');
  protected readonly batchNotes = signal('');

  // Independent Product Configuration Modal
  protected readonly configTarget = signal<StockItemRecord | null>(null);
  protected readonly configMinQty = signal(0);

  // Quick Stock Adjustment Modal (legacy & direct count)
  protected readonly adjustTarget = signal<StockItemRecord | null>(null);
  protected readonly adjustMode = signal<StockAdjustMode>('in');
  protected readonly adjustQty = signal(0);
  protected readonly adjustBatch = signal('');
  protected readonly adjustSupplier = signal('');
  protected readonly adjustNotes = signal('');

  protected readonly lowStockAlerts = computed(() =>
    this.stocks().filter((r) => r.status === 'low_stock' || r.status === 'out_of_stock'),
  );

  protected readonly expiryAlerts = computed(() =>
    this.stocks()
      .flatMap((product) =>
        (product.batches ?? [])
          .filter((b) => b.quantity > 0 && (b.expiryStatus === 'expired' || b.expiryStatus === 'expiring_soon'))
          .map((batch) => ({
            product,
            batch,
          })),
      )
      .sort((a, b) => (a.batch.daysToExpiry ?? 9999) - (b.batch.daysToExpiry ?? 9999)),
  );

  protected readonly filterTabs = computed(() => {
    const rows = this.stocks();
    const byType = (t: StockItemType) => rows.filter((r) => r.itemType === t).length;
    const lowCount = this.lowStockAlerts().length;
    const expiryProductCount = rows.filter(
      (r) => (r.expiredBatchCount ?? 0) + (r.expiringSoonBatchCount ?? 0) > 0,
    ).length;
    return [
      { key: 'all', label: 'All Products', count: rows.length },
      { key: 'finished_good', label: 'Finished Goods', count: byType('finished_good') },
      { key: 'raw_material', label: 'Raw Materials', count: byType('raw_material') },
      { key: 'packaging', label: 'Packaging', count: byType('packaging') },
      { key: 'consumable', label: 'Consumables', count: byType('consumable') },
      { key: 'alerts', label: 'Low / Out of Stock', count: lowCount },
      { key: 'expiring', label: 'Expiry Alerts', count: expiryProductCount },
    ];
  });

  protected readonly filtered = computed(() => {
    const tab = this.filterTab();
    const q = this.searchTerm().trim().toLowerCase();
    return this.stocks().filter((row) => {
      if (tab === 'alerts') {
        if (row.status !== 'low_stock' && row.status !== 'out_of_stock') return false;
      } else if (tab === 'expiring') {
        if ((row.expiredBatchCount ?? 0) + (row.expiringSoonBatchCount ?? 0) === 0) return false;
      } else if (tab !== 'all' && row.itemType !== tab) {
        return false;
      }
      if (!q) return true;
      const batchMatch = (row.batches ?? []).some(
        (b) =>
          b.sku.toLowerCase().includes(q) ||
          (b.packSize || '').toLowerCase().includes(q) ||
          (b.supplierName || '').toLowerCase().includes(q) ||
          (b.purchaseOrderNumber || '').toLowerCase().includes(q),
      );
      return (
        batchMatch ||
        row.sku.toLowerCase().includes(q) ||
        row.itemName.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        (row.supplierName || '').toLowerCase().includes(q) ||
        (row.purchaseOrderNumber || '').toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        (row.batchNumber || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.stocks();
    const totalValue = rows.reduce((s, r) => s + r.stockValue, 0);
    const totalBatches = rows.reduce((s, r) => s + (r.batches?.length ?? 0), 0);
    const alertCount = this.lowStockAlerts().length;
    const expiryCount = this.expiryAlerts().length;
    return { total: rows.length, totalBatches, alertCount, expiryCount, totalValue };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.deleteBatchTarget()) return;
    if (this.viewItemsTarget() && !this.viewItemsSeeding()) {
      this.viewItemsTarget.set(null);
    } else if (this.qrTarget() && !this.printingQr()) {
      this.qrTarget.set(null);
    } else if (this.configTarget() && !this.saving()) {
      this.configTarget.set(null);
    } else if (this.batchModalProduct() && !this.saving()) {
      this.batchModalProduct.set(null);
    } else if (this.adjustTarget() && !this.saving()) {
      this.adjustTarget.set(null);
    } else if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadStocks();
    this.api
      .listPurchaseOrderOptions()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of<PurchaseOrderOption[]>([])),
      )
      .subscribe((orders) => this.purchaseOrders.set(orders));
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

  protected loadProductMaster(): void {
    this.seeding.set(true);
    this.error.set('');
    this.api
      .loadSrResinsProductMaster()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.seeding.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.notice.set(
            res.created > 0
              ? `Loaded ${res.created} SR Resins stock products (${res.skipped} already present).`
              : `All ${res.total} SR Resins stock products are already loaded.`,
          );
          this.loadStocks();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected toggleExpanded(productId: string): void {
    this.expandedIds.update((curr) => ({ ...curr, [productId]: !curr[productId] }));
  }

  protected isExpanded(productId: string): boolean {
    return !!this.expandedIds()[productId];
  }

  protected toggleFilterTab(key: string): void {
    this.filterTab.set(this.filterTab() === key ? 'all' : key);
  }

  protected clearFilters(): void {
    this.filterTab.set('all');
    this.searchTerm.set('');
  }

  // ── Product Create / Edit ──────────────────────────────────────────────────

  protected openCreate(): void {
    this.editingItem.set(null);
    this.modalError.set('');
    this.formSku.set('');
    this.formName.set('');
    this.formType.set('finished_good');
    this.formCategory.set('Polyester Resin');
    this.formHsn.set('39079120');
    this.formUnit.set('kg');
    this.formQty.set(0);
    this.formReorder.set(100);
    this.formUnitCost.set(0);
    this.formLocation.set('Main Store');
    this.formPurchaseOrderId.set('');
    this.formBatch.set('');
    this.formInitialBatchExpiry.set('');
    this.formInitialBatchPackSize.set('');
    this.formSupplier.set('');
    this.formLastPurchaseDate.set(todayIsoDate());
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(row: StockItemRecord): void {
    this.editingItem.set(row);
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
    this.formPurchaseOrderId.set(row.purchaseOrderId || '');
    this.formBatch.set(row.batchNumber || '');
    this.formSupplier.set(row.supplierName || '');
    this.formLastPurchaseDate.set(row.lastPurchaseDate ? row.lastPurchaseDate.slice(0, 10) : '');
    this.formNotes.set(row.notes || '');
    this.editorOpen.set(true);
  }

  protected saveStock(): void {
    const sku = this.formSku().trim().toUpperCase();
    const itemName = this.formName().trim();
    const original = this.editingItem();
    if (itemName.length < 2) {
      this.modalError.set('Enter a valid product name (at least 2 characters).');
      return;
    }
    if (original && sku.length < 2) {
      this.modalError.set('Enter a valid product code (at least 2 characters).');
      return;
    }

    const initialBatchSku = this.formBatch().trim().toUpperCase();
    const openingQty = Math.max(0, Number(this.formQty()) || 0);
    const unitCost = Math.max(0, Number(this.formUnitCost()) || 0);
    const selectedPoId = this.formPurchaseOrderId().trim();
    const selectedPoNumber =
      this.purchaseOrders().find((po) => po._id === selectedPoId)?.orderNumber ??
      (original?.purchaseOrderId === selectedPoId ? original.purchaseOrderNumber || '' : '');

    const batches: StockBatchPayload[] | undefined =
      !original && initialBatchSku.length >= 2
        ? [
            {
              sku: initialBatchSku,
              expiryDate: this.formInitialBatchExpiry() || undefined,
              purchasePrice: unitCost,
              quantity: openingQty,
              packSize: this.formInitialBatchPackSize().trim(),
              supplierName: this.formSupplier().trim(),
              receivedDate: this.formLastPurchaseDate() || undefined,
              sourceType: selectedPoId ? 'purchase_order' : 'manual',
              sourceId: selectedPoId || '',
              sourceNumber: selectedPoNumber,
              purchaseOrderId: selectedPoId || undefined,
              purchaseOrderNumber: selectedPoNumber,
              notes: this.formNotes().trim(),
            },
          ]
        : undefined;

    const payload: StockItemPayload = {
      ...(sku.length >= 2 ? { sku } : {}),
      itemName,
      itemType: this.formType(),
      category: this.formCategory().trim() || 'General',
      hsnCode: this.formHsn().trim(),
      unit: this.formUnit().trim() || 'kg',
      currentQty: openingQty,
      reorderLevel: Math.max(0, Number(this.formReorder()) || 0),
      unitCost,
      location: this.formLocation().trim() || 'Main Store',
      batchNumber: initialBatchSku,
      purchaseOrderId: selectedPoId || undefined,
      purchaseOrderNumber: selectedPoNumber,
      supplierName: this.formSupplier().trim(),
      lastPurchaseDate: this.formLastPurchaseDate() || undefined,
      notes: this.formNotes().trim(),
      ...(batches ? { batches } : {}),
    };

    this.saving.set(true);
    this.modalError.set('');
    const req$ = original
      ? this.api.updateStock(original._id, this.changedStockDetails(payload, original))
      : this.api.createStock(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Product ${saved.itemName} saved.`);
          this.loadStocks();
        },
        error: (err: unknown) => this.modalError.set(salesError(err)),
      });
  }

  private changedStockDetails(payload: StockItemPayload, original: StockItemRecord): StockItemUpdatePayload {
    const fields = <K extends keyof StockItemPayload>(key: K, previous = original[key]) =>
      payload[key] === previous ? {} : { [key]: payload[key] };
    const prevPoId = original.purchaseOrderId ?? '';
    const nextPoId = payload.purchaseOrderId ?? '';
    const poChange: StockItemUpdatePayload =
      prevPoId === nextPoId
        ? {}
        : nextPoId
          ? { purchaseOrderId: nextPoId, purchaseOrderNumber: payload.purchaseOrderNumber ?? '' }
          : { clearPurchaseOrder: true };
    return {
      ...fields('sku'),
      ...fields('itemName'),
      ...fields('itemType'),
      ...fields('category'),
      ...fields('hsnCode', original.hsnCode ?? ''),
      ...fields('unit'),
      ...fields('reorderLevel'),
      ...fields('unitCost'),
      ...fields('location'),
      ...fields('batchNumber', original.batchNumber ?? ''),
      ...fields('supplierName', original.supplierName ?? ''),
      ...fields('notes', original.notes ?? ''),
      ...fields('lastPurchaseDate', original.lastPurchaseDate?.slice(0, 10)),
      ...poChange,
    };
  }

  // ── Batch Management ───────────────────────────────────────────────────────

  protected openAddBatch(product: StockItemRecord): void {
    this.batchModalProduct.set(product);
    this.editingBatch.set(null);
    this.batchMode.set('create');
    this.batchSku.set('');
    this.batchExpiryDate.set('');
    this.batchPurchasePrice.set(product.unitCost || 0);
    this.batchQuantity.set(0);
    this.batchPackSize.set('');
    this.batchSupplier.set(product.supplierName || '');
    this.batchPurchaseOrderId.set(product.purchaseOrderId || '');
    this.batchNotes.set('');
    this.modalError.set('');
  }

  protected openEditBatch(product: StockItemRecord, batch: StockBatchRecord, mode: 'edit' | 'add_qty' = 'edit'): void {
    this.batchModalProduct.set(product);
    this.editingBatch.set(batch);
    this.batchMode.set(mode);
    this.batchSku.set(batch.sku);
    this.batchExpiryDate.set(batch.expiryDate ? batch.expiryDate.slice(0, 10) : '');
    this.batchPurchasePrice.set(batch.purchasePrice);
    this.batchQuantity.set(mode === 'add_qty' ? 0 : batch.quantity);
    this.batchPackSize.set(batch.packSize || '');
    this.batchSupplier.set(batch.supplierName || '');
    this.batchPurchaseOrderId.set(batch.purchaseOrderId || '');
    this.batchNotes.set(batch.notes || '');
    this.modalError.set('');
  }

  protected saveBatch(): void {
    const product = this.batchModalProduct();
    if (!product) return;
    const mode = this.batchMode();
    const sku = this.batchSku().trim().toUpperCase();
    const qty = Number(this.batchQuantity());

    if (mode === 'create' || mode === 'edit') {
      if (sku.length < 2) {
        this.modalError.set('Enter a batch-specific SKU (at least 2 characters).');
        return;
      }
      if (Number.isNaN(qty) || qty < 0) {
        this.modalError.set('Enter a non-negative batch quantity.');
        return;
      }
    } else if (Number.isNaN(qty) || qty <= 0) {
      this.modalError.set('Enter a positive quantity to add to this batch.');
      return;
    }

    this.saving.set(true);
    this.modalError.set('');

    const existingBatch = this.editingBatch();
    const selectedBatchPoId = this.batchPurchaseOrderId().trim();
    const selectedBatchPoNumber =
      this.purchaseOrders().find((po) => po._id === selectedBatchPoId)?.orderNumber ??
      (existingBatch?.purchaseOrderId === selectedBatchPoId ? existingBatch.purchaseOrderNumber || '' : '');
    const req$ =
      mode === 'create'
        ? this.api.addStockBatch(product._id, {
            sku,
            expiryDate: this.batchExpiryDate() || undefined,
            purchasePrice: Math.max(0, Number(this.batchPurchasePrice()) || 0),
            quantity: qty,
            packSize: this.batchPackSize().trim(),
            supplierName: this.batchSupplier().trim(),
            sourceType: selectedBatchPoId ? 'purchase_order' : 'manual',
            sourceId: selectedBatchPoId || '',
            sourceNumber: selectedBatchPoNumber,
            purchaseOrderId: selectedBatchPoId || undefined,
            purchaseOrderNumber: selectedBatchPoNumber,
            notes: this.batchNotes().trim(),
          })
        : mode === 'add_qty' && existingBatch
          ? this.api.updateStockBatch(product._id, existingBatch._id, {
              deltaQty: qty,
              purchasePrice: Math.max(0, Number(this.batchPurchasePrice()) || 0),
              expiryDate: this.batchExpiryDate() || undefined,
              notes: this.batchNotes().trim() || undefined,
            })
          : existingBatch
            ? this.api.updateStockBatch(product._id, existingBatch._id, {
                sku,
                ...(this.batchExpiryDate() ? { expiryDate: this.batchExpiryDate() } : { clearExpiryDate: true }),
                purchasePrice: Math.max(0, Number(this.batchPurchasePrice()) || 0),
                quantity: qty,
                packSize: this.batchPackSize().trim(),
                supplierName: this.batchSupplier().trim(),
                ...(selectedBatchPoId
                  ? { purchaseOrderId: selectedBatchPoId, purchaseOrderNumber: selectedBatchPoNumber }
                  : { clearPurchaseOrder: true }),
                notes: this.batchNotes().trim(),
              })
            : null;

    if (!req$) {
      this.saving.set(false);
      return;
    }

    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.batchModalProduct.set(null);
          this.expandedIds.update((curr) => ({ ...curr, [updated._id]: true }));
          this.notice.set(
            mode === 'create'
              ? `Batch ${sku} added to ${updated.itemName}. Total available: ${updated.currentQty} ${updated.unit}.`
              : mode === 'add_qty'
                ? `Added ${qty} ${updated.unit} to batch ${existingBatch?.sku}. Total available: ${updated.currentQty} ${updated.unit}.`
                : `Batch ${sku} updated under ${updated.itemName}.`,
          );
          this.loadStocks();
        },
        error: (err: unknown) => this.modalError.set(salesError(err)),
      });
  }

  protected confirmDeleteBatch(): void {
    const target = this.deleteBatchTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteStockBatch(target.product._id, target.batch._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteBatchTarget.set(null);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `Removed batch ${target.batch.sku} from ${updated.itemName}. Total available: ${updated.currentQty} ${updated.unit}.`,
          );
          this.loadStocks();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  // ── Independent Product Configuration ──────────────────────────────────────

  protected openConfig(product: StockItemRecord): void {
    this.configTarget.set(product);
    this.configMinQty.set(product.reorderLevel ?? 0);
    this.modalError.set('');
  }

  protected saveConfig(): void {
    const target = this.configTarget();
    if (!target) return;
    const minQty = Number(this.configMinQty());
    if (Number.isNaN(minQty) || minQty < 0) {
      this.modalError.set('Minimum quantity threshold must be 0 or greater.');
      return;
    }

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .updateProductConfig(target._id, { reorderLevel: minQty })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.configTarget.set(null);
          this.notice.set(
            `Updated low-stock configuration for ${updated.itemName}: Min qty ${updated.reorderLevel} ${updated.unit}.`,
          );
          this.loadStocks();
        },
        error: (err: unknown) => this.modalError.set(salesError(err)),
      });
  }

  // ── Quick Stock Adjustment (Legacy / Physical Count) ───────────────────────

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
    this.saving.set(true);
    this.modalError.set('');
    const mode = this.adjustMode();
    const batchNumber = this.adjustBatch().trim();
    const supplierName = this.adjustSupplier().trim();
    const notes = this.adjustNotes().trim();
    this.api
      .adjustStock(target._id, {
        ...(mode === 'set' ? { mode, expectedCurrentQty: target.currentQty } : { mode }),
        quantity,
        ...(batchNumber !== (target.batchNumber ?? '') ? { batchNumber } : {}),
        ...(supplierName !== (target.supplierName ?? '') ? { supplierName } : {}),
        ...(notes !== (target.notes ?? '') ? { notes } : {}),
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
        error: (err: unknown) => {
          this.modalError.set(salesError(err));
          this.loadStocks();
        },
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
          this.notice.set(`Product ${target.itemName} removed.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadStocks();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openBatchQr(product: StockItemRecord, batch: StockBatchRecord): void {
    this.qrError.set('');
    this.qrTarget.set({ product, batch });
  }

  protected openStockQr(product: StockItemRecord): void {
    this.qrError.set('');
    this.qrTarget.set({ product, batch: null });
  }

  protected onBatchQrItemsChanged(message: string): void {
    if (message) this.notice.set(message);
    this.loadStocks();
    const viewTarget = this.viewItemsTarget();
    if (viewTarget) {
      this.loadViewItems(viewTarget.product._id, viewTarget.batch._id);
    }
  }

  protected openViewItems(product: StockItemRecord, batch: StockBatchRecord): void {
    this.viewItemsTarget.set({ product, batch });
    this.viewItemsFilter.set('all');
    this.viewItemsSearch.set('');
    this.viewItemsError.set('');
    this.viewItemsList.set([]);
    this.viewItemsSummary.set({ total: 0, stored: 0, taken: 0, expiringSoon: 0, expired: 0 });
    this.loadViewItems(product._id, batch._id);
  }

  private loadViewItems(productId: string, batchId: string): void {
    this.viewItemsLoading.set(true);
    this.viewItemsError.set('');
    this.api
      .listBatchQrItems(productId, batchId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.viewItemsLoading.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.viewItemsList.set(res.items);
          this.viewItemsSummary.set(res.summary);
        },
        error: (err: unknown) => this.viewItemsError.set(salesError(err)),
      });
  }

  protected seedDemo185InViewItems(): void {
    const target = this.viewItemsTarget();
    if (!target || this.viewItemsSeeding()) return;
    this.viewItemsSeeding.set(true);
    this.viewItemsError.set('');
    this.api
      .seedDemo185QrItems(target.product._id, target.batch._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.viewItemsSeeding.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.viewItemsList.set(res.items);
          this.viewItemsSummary.set(res.summary);
          this.notice.set(`Generated ${res.items.length} demo drum QR items for batch ${target.batch.sku}.`);
          this.loadStocks();
        },
        error: (err: unknown) => this.viewItemsError.set(salesError(err)),
      });
  }

  protected openQrModalFromViewItems(): void {
    const target = this.viewItemsTarget();
    if (!target) return;
    this.openBatchQr(target.product, target.batch);
  }

  protected onBatchQrPrint(copies: number): void {
    const target = this.qrTarget();
    if (!target || this.printingQr()) return;
    this.printingQr.set(true);
    this.qrError.set('');
    const request$ = target.batch
      ? this.api.recordBatchQrPrint(target.product._id, target.batch._id, copies)
      : this.api.recordStockQrPrint(target.product._id, copies);
    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.printingQr.set(false)),
      )
      .subscribe({
        next: (updatedProduct) => {
          this.stocks.update((rows) => rows.map((row) => (row._id === updatedProduct._id ? updatedProduct : row)));
          if (this.selected()?._id === updatedProduct._id) {
            this.selected.set(updatedProduct);
          }
          if (target.batch) {
            const updatedBatch = updatedProduct.batches.find((b) => b._id === target.batch!._id);
            if (updatedBatch) {
              this.qrTarget.set({ product: updatedProduct, batch: updatedBatch });
            }
            this.notice.set(
              `Recorded ${copies} QR label print${copies === 1 ? '' : 's'} for batch ${target.batch.sku} (total: ${updatedBatch?.qrPrintCount ?? copies}).`,
            );
          } else {
            this.qrTarget.set({ product: updatedProduct, batch: null });
            this.notice.set(
              `Recorded ${copies} QR label print${copies === 1 ? '' : 's'} for product ${updatedProduct.sku} (total: ${updatedProduct.qrPrintCount ?? copies}).`,
            );
          }
          setTimeout(() => this.batchQrModal?.triggerBrowserPrint(), 30);
        },
        error: (err: unknown) => this.qrError.set(salesError(err)),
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

  protected expiryPillClass(status: BatchExpiryStatus): string {
    if (status === 'expired') return 'pill red';
    if (status === 'expiring_soon') return 'pill amber';
    if (status === 'ok') return 'pill green';
    return 'pill neutral';
  }

  protected expiryLabel(batch: StockBatchRecord): string {
    return this.formatExpiryStatus(batch.expiryStatus, batch.daysToExpiry, batch.expiryDate);
  }

  protected itemExpiryLabel(item: StockBatchItemRecord): string {
    return this.formatExpiryStatus(item.expiryStatus, item.daysToExpiry, item.expiryDate);
  }

  private formatExpiryStatus(
    status: BatchExpiryStatus,
    daysToExpiry: number | null,
    expiryDate?: string | null,
  ): string {
    if (status === 'no_expiry' || !expiryDate) return 'No expiry';
    if (status === 'expired') {
      return `Expired (${Math.abs(daysToExpiry ?? 0)}d ago)`;
    }
    if (status === 'expiring_soon') {
      return daysToExpiry === 0 ? 'Expires today' : `Expires in ${daysToExpiry}d`;
    }
    return `Valid (${daysToExpiry}d left)`;
  }

  protected exportCsv(): void {
    const headers = [
      'Product Name',
      'Product Code',
      'Type',
      'Category',
      'Batch SKU',
      'PO Number',
      'QR Print Count',
      'Pack Size',
      'Expiry Date',
      'Purchase Price',
      'Batch Qty',
      'Unit',
      'Product Total Qty',
      'Min Threshold',
      'Status',
    ];
    const rows: (string | number)[][] = [];
    for (const product of this.filtered()) {
      if (product.batches && product.batches.length > 0) {
        for (const batch of product.batches) {
          rows.push([
            product.itemName,
            product.sku,
            this.typeLabel(product.itemType),
            product.category,
            batch.sku,
            batch.purchaseOrderNumber || product.purchaseOrderNumber || '',
            batch.qrPrintCount ?? 0,
            batch.packSize || '',
            batch.expiryDate ? batch.expiryDate.slice(0, 10) : '',
            batch.purchasePrice,
            batch.quantity,
            product.unit,
            product.currentQty,
            product.reorderLevel,
            product.status,
          ]);
        }
      } else {
        rows.push([
          product.itemName,
          product.sku,
          this.typeLabel(product.itemType),
          product.category,
          product.batchNumber || '',
          product.purchaseOrderNumber || '',
          0,
          '',
          '',
          product.unitCost,
          product.currentQty,
          product.unit,
          product.currentQty,
          product.reorderLevel,
          product.status,
        ]);
      }
    }
    downloadCsv(`stocks-${todayIsoDate()}.csv`, headers, rows);
  }
}
