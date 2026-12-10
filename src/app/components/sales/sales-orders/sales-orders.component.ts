import { hasCompleteBillingLines } from '../../../shared/billing-lines';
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
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  INDIAN_GST_STATES,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type CustomerRecord,
  type OrderPriority,
  type SalesOrderRecord,
  type SalesOrderStatus,
  type TaxLineItemInput,
} from '../../../interface/sales';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import { SessionService } from '../../../services/session.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';
import { dateSorts, earliestUpcoming, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-sales-orders',
  standalone: false,
  templateUrl: './sales-orders.component.html',
  styleUrl: './sales-orders.component.scss',
})
export class SalesOrdersComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly priorityOptions: readonly SelectOption[] = [
    { value: 'normal', label: 'Normal' },
    { value: 'high', label: 'High', badge: 'High', badgeTone: 'amber' },
    { value: 'urgent', label: 'Urgent', badge: 'Urgent', badgeTone: 'amber' },
  ];
  protected readonly customerOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select customer…' },
    ...this.customers().map((c) => ({ value: c._id, label: `${c.name} (${c.customerCode})` })),
  ]);
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly statusError = signal<{ orderId: string; message: string } | null>(null);

  protected readonly orders = signal<SalesOrderRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<SalesOrderRecord>(
    (row) => row.orderDate,
    highestFirst<SalesOrderRecord>('Highest total', (row) => row.totals.grandTotal),
    earliestUpcoming<SalesOrderRecord>('Delivery soon', (row) => row.expectedDeliveryDate),
  );
  protected readonly selected = signal<SalesOrderRecord | null>(null);
  protected readonly deleteTarget = signal<SalesOrderRecord | null>(null);
  protected readonly pendingAction = signal<{
    order: SalesOrderRecord;
    target: 'invoice' | 'work-order' | 'delivery-challan';
    flowFrom: string;
    flowTo: string;
    title: string;
    message: string;
    confirmLabel: string;
  } | null>(null);
  protected readonly transitionBanner = signal<{
    message: string;
    backLabel: string;
    backRoute: string;
  } | null>(null);

  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly editingFulfilledOrder = signal(false);
  protected readonly formCustomerId = signal('');
  protected readonly formCustomerPo = signal('');
  protected readonly formOrderDate = signal(todayIsoDate());
  protected readonly formExpectedDate = signal('');
  protected readonly formPlaceCode = signal('33');
  protected readonly formPriority = signal<OrderPriority>('normal');
  protected readonly formDeliveryTerms = signal('');
  protected readonly formNotes = signal('');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.orders();
    const count = (s: SalesOrderStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'in_production', label: 'In Production', count: count('in_production') },
      { key: 'dispatched', label: 'Dispatched', count: count('dispatched') },
      { key: 'invoiced', label: 'Invoiced', count: count('invoiced') },
      { key: 'closed', label: 'Closed', count: count('closed') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.orders().filter((o) => {
      if (st !== 'all' && o.status !== st) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerSnapshot.name.toLowerCase().includes(q) ||
        o.customerPoNumber.toLowerCase().includes(q) ||
        o.quotationNumber.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.orders().filter((r) => r.status !== 'cancelled');
    const open = rows.filter((r) => !['invoiced', 'closed'].includes(r.status));
    const openValue = open.reduce((s, r) => s + r.totals.grandTotal, 0);
    const inProd = rows.filter((r) => r.status === 'in_production').length;
    const pendingDispatch = rows.filter((r) => r.status === 'in_production').length;
    return { openValue, openCount: open.length, inProd, pendingDispatch };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadAll();
  }

  protected loadAll(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      orders: this.api.listOrders(),
      customers: this.api.listCustomers({ status: 'active' }),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ orders, customers, catalog }) => {
          this.orders.set(orders);
          this.customers.set(customers);
          this.catalog.set(catalog);
          const highlightId = this.route.snapshot.queryParamMap.get('highlightId');
          if (highlightId && !this.selected()) {
            const match = orders.find((o) => o._id === highlightId);
            if (match) {
              this.selected.set(match);
              if (match.quotationNumber) {
                this.transitionBanner.set({
                  message: `Switched to Sales Orders — Created ${match.orderNumber} from Quotation ${match.quotationNumber}.`,
                  backLabel: 'Back to Quotations',
                  backRoute: '/sales/quotations',
                });
              }
            }
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
          } else if (this.selected()) {
            this.selected.set(orders.find((o) => o._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(): void {
    this.error.set('');
    this.editingFulfilledOrder.set(false);
    this.editingId.set(null);
    this.editingNumber.set('');
    this.formCustomerId.set('');
    this.formPlaceCode.set('33');
    this.formCustomerPo.set('');
    this.formOrderDate.set(todayIsoDate());
    this.formExpectedDate.set('');
    this.formPriority.set('normal');
    this.formDeliveryTerms.set('');
    this.formNotes.set('');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formItems.set([]);
    this.editorOpen.set(true);
  }

  protected openEdit(o: SalesOrderRecord, event?: Event): void {
    event?.stopPropagation();
    this.error.set('');
    this.editingFulfilledOrder.set(o.items.some(
      ({ producedQty, dispatchedQty, invoicedQty }) => producedQty > 0 || dispatchedQty > 0 || invoicedQty > 0,
    ));
    this.editingId.set(o._id);
    this.editingNumber.set(o.orderNumber);
    this.formCustomerId.set(o.customerId);
    this.formPlaceCode.set(o.placeOfSupplyCode || '33');
    this.formCustomerPo.set(o.customerPoNumber);
    this.formOrderDate.set(o.orderDate.slice(0, 10));
    this.formExpectedDate.set(o.expectedDeliveryDate ? o.expectedDeliveryDate.slice(0, 10) : '');
    this.formPriority.set(o.priority);
    this.formDeliveryTerms.set(o.deliveryTerms);
    this.formNotes.set(o.notes);
    this.formFreight.set(o.totals.freightCharges ?? 0);
    this.formPacking.set(o.totals.packingCharges ?? 0);
    this.formItems.set(
      o.items.map((i) => ({
        catalogItemId: i.catalogItemId,
        sku: i.sku,
        itemName: i.itemName,
        description: i.description,
        hsnCode: i.hsnCode,
        unit: i.unit,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountPercent: i.discountPercent,
        gstRate: i.gstRate,
      })),
    );
    this.selected.set(null);
    this.editorOpen.set(true);
  }

  protected onCustomerChange(customerId: string): void {
    this.formCustomerId.set(customerId);
    const found = this.customers().find((c) => c._id === customerId);
    if (found?.billingAddress?.stateCode) {
      this.formPlaceCode.set(found.billingAddress.stateCode);
    }
  }

  protected readonly selectedFormCustomer = computed(() =>
    this.customers().find((c) => c._id === this.formCustomerId()) ?? null,
  );

  protected quickClearSelectedCustomer(): void {
    const cust = this.selectedFormCustomer();
    if (!cust || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .reviewCustomerCredit(cust._id, {
        status: 'cleared',
        remarks: 'Credit cleared by Management for direct Sales Order creation',
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.customers.update((list) =>
            list.map((c) => (c._id === updated._id ? { ...c, ...updated } : c)),
          );
          this.notice.set(`Customer credit cleared for ${updated.name}.`);
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected canSaveOrder(): boolean {
    return this.editingFulfilledOrder() || (!!this.formCustomerId() && hasCompleteBillingLines(this.formItems()));
  }

  protected saveOrder(): void {
    if (this.saving()) return;
    if (!this.canSaveOrder()) {
      this.error.set('Select a customer and include at least one item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const locked = this.editingFulfilledOrder();
    const payload = {
      customerId: locked ? undefined : this.formCustomerId(),
      customerPoNumber: this.formCustomerPo().trim(),
      orderDate: this.formOrderDate(),
      expectedDeliveryDate: this.formExpectedDate() || undefined,
      placeOfSupplyCode: locked ? undefined : this.formPlaceCode(),
      priority: this.formPriority(),
      items: locked ? undefined : this.formItems(),
      freightCharges: locked ? undefined : this.formFreight(),
      packingCharges: locked ? undefined : this.formPacking(),
      deliveryTerms: this.formDeliveryTerms(),
      notes: this.formNotes(),
    };

    const req$ = editId
      ? this.api.updateOrder(editId, payload)
      : this.api.createOrder({ ...payload, status: 'in_production' });

    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.editingId.set(null);
          this.notice.set(
            editId
              ? `Updated Sales Order ${saved.orderNumber}.`
              : `Created Sales Order ${saved.orderNumber}.`,
          );
          this.selected.set(saved);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected setStatus(order: SalesOrderRecord, status: SalesOrderStatus): void {
    this.saving.set(true);
    this.statusError.set(null);
    this.api
      .updateOrderStatus(order._id, status)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `Order ${updated.orderNumber} updated to ${updated.status.replace('_', ' ')}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) =>
          this.statusError.set({ orderId: order._id, message: salesError(err) }),
      });
  }

  protected requestDelete(o: SalesOrderRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(o);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteOrder(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.notice.set(`Deleted Sales Order ${target.orderNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected canEdit(o: SalesOrderRecord): boolean {
    return o.status === 'in_production';
  }

  protected requestWorkOrder(order: SalesOrderRecord): void {
    this.pendingAction.set({
      order,
      target: 'work-order',
      flowFrom: `Sales Order · ${order.orderNumber}`,
      flowTo: 'Others / Work Orders',
      title: `Create Work Order for ${order.orderNumber}`,
      message: `You will be taken to Others → Work Orders to create a new Work Order prefilled from ${order.orderNumber}. Continue?`,
      confirmLabel: 'Go to Work Orders',
    });
  }

  protected requestDeliveryChallan(order: SalesOrderRecord): void {
    this.pendingAction.set({
      order,
      target: 'delivery-challan',
      flowFrom: `Sales Order · ${order.orderNumber}`,
      flowTo: 'Others / Delivery Challans',
      title: `Create Delivery Challan for ${order.orderNumber}`,
      message: `You will be taken to Others → Delivery Challans to issue a challan prefilled from ${order.orderNumber}. Continue?`,
      confirmLabel: 'Go to Delivery Challans',
    });
  }

  protected requestInvoice(order: SalesOrderRecord): void {
    this.pendingAction.set({
      order,
      target: 'invoice',
      flowFrom: `Sales Order · ${order.orderNumber}`,
      flowTo: 'Sales Invoices',
      title: `Create Sales Invoice for ${order.orderNumber}`,
      message: `You will be taken to Sales Invoices to create a new GST Sales Invoice prefilled from ${order.orderNumber}. Continue?`,
      confirmLabel: 'Go to Sales Invoices',
    });
  }

  protected confirmPendingAction(): void {
    const act = this.pendingAction();
    if (!act) return;
    this.pendingAction.set(null);
    this.selected.set(null);
    if (act.target === 'work-order') {
      void this.router.navigate(['/others/work-orders'], {
        queryParams: { fromOrderId: act.order._id },
      });
    } else if (act.target === 'delivery-challan') {
      void this.router.navigate(['/others/delivery-challans'], {
        queryParams: { fromOrderId: act.order._id },
      });
    } else {
      void this.router.navigate(['/sales/invoices'], {
        queryParams: { fromOrderId: act.order._id },
      });
    }
  }

  protected pct(part: number, total: number): number {
    if (!total) return 0;
    return Math.min(100, Math.round((part / total) * 100));
  }

  protected exportCsv(): void {
    downloadCsv(
      `sales-orders-${todayIsoDate()}.csv`,
      ['Order #', 'Customer', 'PO #', 'Order Date', 'Expected Delivery', 'Grand Total', 'Status'],
      this.filtered().map((o) => [
        o.orderNumber,
        o.customerSnapshot.name,
        o.customerPoNumber,
        this.dateFmt(o.orderDate),
        this.dateFmt(o.expectedDeliveryDate),
        o.totals.grandTotal,
        o.status,
      ]),
    );
  }

  protected pillClass(status: SalesOrderStatus): string {
    switch (status) {
      case 'invoiced':
      case 'closed':
      case 'dispatched':
        return 'pill green';
      case 'in_production':
        return 'pill amber';
      case 'cancelled':
        return 'pill red';
      default:
        return 'pill';
    }
  }
}
