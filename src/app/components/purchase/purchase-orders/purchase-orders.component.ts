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
import { Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import type { StockOptionProduct } from '../../../interface/others';
import type {
  PurchaseOrderPayload,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  PurchaseStockEntryPayload,
  VendorRecord,
} from '../../../interface/purchase';
import {
  INDIAN_GST_STATES,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type OrderPriority,
  type TaxLineItemInput,
} from '../../../interface/sales';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import type { StockTransferSourceLine } from '../../../shared/stock-transfer-modal/stock-transfer-modal.component';
import { PurchaseApiService, purchaseError } from '../../../services/purchase-api.service';
import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

interface PendingOrderAction {
  kind: 'convert_invoice' | 'close_order' | 'cancel_order' | 'mark_received';
  order: PurchaseOrderRecord;
  title: string;
  message: string;
  confirmLabel: string;
  flowFrom?: string;
  flowTo?: string;
  tone: 'primary' | 'danger';
}
import { dateSorts, earliestUpcoming, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-purchase-orders',
  standalone: false,
  templateUrl: './purchase-orders.component.html',
  styleUrl: './purchase-orders.component.scss',
})
export class PurchaseOrdersComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly priorityOptions: readonly SelectOption[] = [
    { value: 'normal', label: 'Normal' },
    { value: 'high', label: 'High', badge: 'High', badgeTone: 'amber' },
    { value: 'urgent', label: 'Urgent', badge: 'Urgent', badgeTone: 'amber' },
  ];
  protected readonly vendorOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select vendor…' },
    ...this.vendors().map((v) => ({ value: v._id, label: `${v.name} (${v.vendorCode})` })),
  ]);
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly orders = signal<PurchaseOrderRecord[]>([]);
  protected readonly vendors = signal<VendorRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<PurchaseOrderRecord>(
    (row) => row.orderDate,
    highestFirst<PurchaseOrderRecord>('Highest total', (row) => row.totals.grandTotal),
    earliestUpcoming<PurchaseOrderRecord>('Delivery soon', (row) => row.expectedDeliveryDate),
  );

  protected readonly selected = signal<PurchaseOrderRecord | null>(null);
  protected readonly deleteTarget = signal<PurchaseOrderRecord | null>(null);
  protected readonly pendingAction = signal<PendingOrderAction | null>(null);

  // Stock integration modal (only eligible when BOTH Invoiced and Received)
  protected readonly stockTarget = signal<PurchaseOrderRecord | null>(null);
  protected readonly stockOptions = signal<StockOptionProduct[]>([]);
  protected readonly stockModalError = signal('');
  protected readonly stockTransferLines = computed<StockTransferSourceLine[]>(() => {
    const po = this.stockTarget();
    if (!po) return [];
    return po.items.map((item, idx) => ({
      lineIndex: idx,
      itemName: item.itemName,
      sku: item.sku,
      hsnCode: item.hsnCode,
      unit: item.unit,
      totalQty: item.quantity,
      stockedQty: item.stockedQty ?? 0,
      unitPrice: item.unitPrice,
    }));
  });

  // Create / Edit Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formVendorId = signal('');
  protected readonly formVendorQuoteRef = signal('');
  protected readonly formOrderDate = signal(todayIsoDate());
  protected readonly formExpectedDate = signal(todayIsoDate(7));
  protected readonly formPriority = signal<OrderPriority>('normal');
  protected readonly formPlaceCode = signal('33');
  protected readonly formPaymentTerms = signal(30);
  protected readonly formDeliveryTerms = signal('');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formNotes = signal('');
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.orders();
    const count = (s: PurchaseOrderStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'ordered', label: 'Ordered', count: count('ordered') },
      { key: 'partially_received', label: 'Partial Received', count: count('partially_received') },
      { key: 'received', label: 'Received', count: count('received') },
      { key: 'invoiced', label: 'Invoiced', count: count('invoiced') },
      { key: 'closed', label: 'Closed', count: count('closed') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.orders().filter((po) => {
      if (st !== 'all' && po.status !== st) return false;
      if (!q) return true;
      return (
        po.orderNumber.toLowerCase().includes(q) ||
        po.vendorSnapshot.name.toLowerCase().includes(q) ||
        (po.vendorQuoteRef || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const active = this.orders().filter((o) => o.status !== 'cancelled');
    const totalValue = active.reduce((s, o) => s + o.totals.grandTotal, 0);
    const openCount = active.filter(
      (o) => o.status === 'ordered' || o.status === 'partially_received',
    ).length;
    const receivedCount = active.filter((o) => o.status === 'received').length;
    const invoicedCount = active.filter(
      (o) => o.status === 'invoiced' || o.status === 'closed',
    ).length;
    return { totalValue, openCount, receivedCount, invoicedCount };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.pendingAction()) return;
    if (this.stockTarget() && !this.saving()) {
      this.stockTarget.set(null);
    } else if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadAll();
    this.api.listOptionalCatalog()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((catalog) => this.catalog.set(catalog));
  }

  protected loadAll(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      orders: this.api.listPurchaseOrders(),
      vendors: this.api.listVendors({ status: 'active' }),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ orders, vendors }) => {
          this.orders.set(orders);
          this.vendors.set(vendors);
          if (this.selected()) {
            this.selected.set(orders.find((o) => o._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.modalError.set('');
    this.formVendorId.set(this.vendors()[0]?._id ?? '');
    const v = this.vendors()[0];
    this.formPlaceCode.set(v?.billingAddress.stateCode || '33');
    this.formPaymentTerms.set(v?.paymentTermsDays ?? 30);
    this.formVendorQuoteRef.set('');
    this.formOrderDate.set(todayIsoDate());
    this.formExpectedDate.set(todayIsoDate(7));
    this.formPriority.set('normal');
    this.formDeliveryTerms.set('Ex-works / Vendor freight prepaid to SIPCOT Cuddalore');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formNotes.set('');
    this.formItems.set([
      {
        sku: '',
        itemName: '',
        description: '',
        hsnCode: '29103000',
        unit: 'kg',
        quantity: 100,
        unitPrice: 0,
        discountPercent: 0,
        gstRate: 18,
      },
    ]);
    this.editorOpen.set(true);
  }

  protected canEdit(po: PurchaseOrderRecord): boolean {
    return ['ordered', 'partially_received', 'received'].includes(po.status) &&
      !po.items.some((line) => line.receivedQty > 0 || line.invoicedQty > 0);
  }

  protected openEdit(po: PurchaseOrderRecord): void {
    this.editingId.set(po._id);
    this.editingNumber.set(po.orderNumber);
    this.modalError.set('');
    this.formVendorId.set(po.vendorId);
    this.formVendorQuoteRef.set(po.vendorQuoteRef || '');
    this.formOrderDate.set(po.orderDate.slice(0, 10));
    this.formExpectedDate.set(po.expectedDeliveryDate ? po.expectedDeliveryDate.slice(0, 10) : '');
    this.formPriority.set(po.priority);
    this.formPlaceCode.set(po.placeOfSupplyCode || '33');
    this.formPaymentTerms.set(po.paymentTermsDays);
    this.formDeliveryTerms.set(po.deliveryTerms || '');
    this.formFreight.set(po.totals.freightCharges);
    this.formPacking.set(po.totals.packingCharges);
    this.formNotes.set(po.notes || '');
    this.formItems.set(
      po.items.map((item) => ({
        catalogItemId: item.catalogItemId,
        sku: item.sku,
        itemName: item.itemName,
        description: item.description,
        hsnCode: item.hsnCode,
        unit: item.unit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        gstRate: item.gstRate,
      })),
    );
    this.editorOpen.set(true);
  }

  protected onVendorChange(vendorId: string): void {
    this.formVendorId.set(vendorId);
    const v = this.vendors().find((row) => row._id === vendorId);
    if (v) {
      this.formPlaceCode.set(v.billingAddress.stateCode || '33');
      this.formPaymentTerms.set(v.paymentTermsDays);
    }
  }

  protected saveOrder(): void {
    const vendorId = this.formVendorId();
    if (!vendorId) {
      this.modalError.set('Select a vendor before saving the purchase order.');
      return;
    }
    if (!hasCompleteBillingLines(this.formItems())) {
      this.modalError.set(
        'Every line item requires an item name, positive quantity, and positive rate.',
      );
      return;
    }
    const state = this.states.find((s) => s.code === this.formPlaceCode())?.name || 'Tamil Nadu';
    const payload: PurchaseOrderPayload = {
      vendorId,
      vendorQuoteRef: this.formVendorQuoteRef().trim(),
      orderDate: this.formOrderDate(),
      expectedDeliveryDate: this.formExpectedDate() || undefined,
      placeOfSupplyCode: this.formPlaceCode(),
      placeOfSupply: state,
      priority: this.formPriority(),
      items: this.formItems(),
      freightCharges: Number(this.formFreight()) || 0,
      packingCharges: Number(this.formPacking()) || 0,
      paymentTermsDays: Number(this.formPaymentTerms()) || 0,
      deliveryTerms: this.formDeliveryTerms().trim(),
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id
      ? this.api.updatePurchaseOrder(id, payload)
      : this.api.createPurchaseOrder(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Purchase Order ${saved.orderNumber} saved.`);
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(purchaseError(err)),
      });
  }

  protected requestMarkReceived(po: PurchaseOrderRecord): void {
    this.pendingAction.set({
      kind: 'mark_received',
      order: po,
      title: `Mark ${po.orderNumber} Received?`,
      message: `Confirm goods receipt for ${po.orderNumber} from ${po.vendorSnapshot.name}? Received quantities will update to full ordered quantities.`,
      confirmLabel: 'Mark Received',
      tone: 'primary',
    });
  }

  protected requestConvertInvoice(po: PurchaseOrderRecord): void {
    this.pendingAction.set({
      kind: 'convert_invoice',
      order: po,
      title: `Convert ${po.orderNumber} to Purchase Invoice?`,
      message: `Are you sure you want to record a vendor Purchase Invoice from ${po.orderNumber} (${this.money(po.totals.grandTotal)})? You will move to Purchase Invoices with all line items prefilled.`,
      confirmLabel: 'Proceed to Purchase Invoice',
      flowFrom: `PO ${po.orderNumber}`,
      flowTo: 'Purchase Invoices',
      tone: 'primary',
    });
  }

  protected requestCloseOrder(po: PurchaseOrderRecord): void {
    this.pendingAction.set({
      kind: 'close_order',
      order: po,
      title: `Close ${po.orderNumber}?`,
      message: `Close purchase order ${po.orderNumber}? No further receipts or billing will be expected against it.`,
      confirmLabel: 'Close Order',
      tone: 'primary',
    });
  }

  protected requestCancelOrder(po: PurchaseOrderRecord): void {
    this.pendingAction.set({
      kind: 'cancel_order',
      order: po,
      title: `Cancel ${po.orderNumber}?`,
      message: `Are you sure you want to cancel purchase order ${po.orderNumber}?`,
      confirmLabel: 'Cancel Order',
      tone: 'danger',
    });
  }

  protected confirmPendingAction(): void {
    const action = this.pendingAction();
    if (!action) return;
    if (action.kind === 'convert_invoice') {
      const id = action.order._id;
      this.pendingAction.set(null);
      this.selected.set(null);
      void this.router.navigate(['/purchase/invoices'], { queryParams: { fromOrderId: id } });
      return;
    }

    const statusMap: Record<'mark_received' | 'close_order' | 'cancel_order', PurchaseOrderStatus> =
      {
        mark_received: 'received',
        close_order: 'closed',
        cancel_order: 'cancelled',
      };
    const nextStatus = statusMap[action.kind];
    this.saving.set(true);
    this.api
      .updatePurchaseOrderStatus(action.order._id, nextStatus)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.pendingAction.set(null);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Purchase Order ${updated.orderNumber} updated to ${updated.status}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected isBothInvoicedAndReceived(po: PurchaseOrderRecord): boolean {
    if (po.status === 'cancelled' || !po.items?.length) return false;
    return po.items.every((line) => (line.receivedQty ?? 0) >= line.quantity && (line.invoicedQty ?? 0) >= line.quantity);
  }

  protected needsReceipt(po: PurchaseOrderRecord): boolean {
    if (po.status === 'cancelled' || po.status === 'closed') return false;
    return po.items.some((line) => (line.receivedQty ?? 0) < line.quantity);
  }

  protected canAddToStock(po: PurchaseOrderRecord): boolean {
    return this.isBothInvoicedAndReceived(po) && po.items.some((line) => line.quantity > (line.stockedQty ?? 0));
  }

  protected openAddToStock(po: PurchaseOrderRecord): void {
    if (!this.isBothInvoicedAndReceived(po)) return;
    this.stockModalError.set('');
    this.stockTarget.set(po);
    this.api
      .listStockOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.stockOptions.set(options),
        error: (err: unknown) => this.stockModalError.set(purchaseError(err)),
      });
  }

  protected submitAddToStock(entries: PurchaseStockEntryPayload[]): void {
    const po = this.stockTarget();
    if (!po) return;
    this.saving.set(true);
    this.stockModalError.set('');
    this.api
      .addPurchaseOrderToStock(po._id, { entries })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ order, transfers }) => {
          this.stockTarget.set(null);
          if (this.selected()?._id === order._id) {
            this.selected.set(order);
          }
          const summary = transfers.map((t) => `${t.quantityAdded} to ${t.productName} (${t.batchSku})`).join(', ');
          this.notice.set(`Added Purchase Order ${order.orderNumber} to Stock: ${summary}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.stockModalError.set(purchaseError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deletePurchaseOrder(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Purchase Order ${target.orderNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected pillClass(status: string): string {
    if (status === 'received' || status === 'closed') return 'pill green';
    if (status === 'partially_received' || status === 'ordered') return 'pill amber';
    if (status === 'invoiced') return 'pill blue';
    if (status === 'cancelled') return 'pill red';
    return 'pill neutral';
  }

  protected exportCsv(): void {
    const headers = [
      'PO Number',
      'Vendor',
      'Quote Ref',
      'Order Date',
      'Expected Date',
      'Priority',
      'Grand Total',
      'Status',
    ];
    const rows = this.filtered().map((po) => [
      po.orderNumber,
      po.vendorSnapshot.name,
      po.vendorQuoteRef,
      this.dateFmt(po.orderDate),
      po.expectedDeliveryDate ? this.dateFmt(po.expectedDeliveryDate) : '',
      po.priority,
      po.totals.grandTotal,
      po.status,
    ]);
    downloadCsv(`purchase-orders-${todayIsoDate()}.csv`, headers, rows);
  }
}
