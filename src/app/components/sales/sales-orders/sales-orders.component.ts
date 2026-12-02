import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  INDIAN_GST_STATES,
  type CatalogItemRecord,
  type CustomerRecord,
  type OrderPriority,
  type SalesOrderRecord,
  type SalesOrderStatus,
  type TaxLineItemInput,
} from '../../../interface/sales';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

@Component({
  selector: 'app-sales-orders',
  standalone: false,
  templateUrl: './sales-orders.component.html',
  styleUrl: './sales-orders.component.scss',
})
export class SalesOrdersComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly states = INDIAN_GST_STATES;
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly orders = signal<SalesOrderRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly selected = signal<SalesOrderRecord | null>(null);
  protected readonly deleteTarget = signal<SalesOrderRecord | null>(null);

  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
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
      { key: 'confirmed', label: 'Confirmed', count: count('confirmed') },
      { key: 'in_production', label: 'In Production', count: count('in_production') },
      { key: 'partially_dispatched', label: 'Partial Dispatch', count: count('partially_dispatched') },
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
    const pendingDispatch = rows.filter((r) =>
      ['confirmed', 'in_production', 'partially_dispatched'].includes(r.status),
    ).length;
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
            if (match) this.selected.set(match);
          } else if (this.selected()) {
            this.selected.set(orders.find((o) => o._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    const firstCust = this.customers()[0];
    const firstCat = this.catalog()[0];
    this.formCustomerId.set(firstCust?._id ?? '');
    this.formPlaceCode.set(firstCust?.billingAddress?.stateCode || '33');
    this.formCustomerPo.set('');
    this.formOrderDate.set(todayIsoDate());
    this.formExpectedDate.set('');
    this.formPriority.set('normal');
    this.formDeliveryTerms.set('');
    this.formNotes.set('');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formItems.set([
      {
        catalogItemId: firstCat?._id,
        sku: firstCat?.sku ?? '',
        itemName: firstCat?.name ?? '',
        description: '',
        hsnCode: firstCat?.hsnCode ?? '39073010',
        unit: firstCat?.unit ?? 'kg',
        quantity: 1000,
        unitPrice: firstCat?.defaultPrice ?? 0,
        discountPercent: 0,
        gstRate: firstCat?.gstRate ?? 18,
      },
    ]);
    this.editorOpen.set(true);
  }

  protected openEdit(o: SalesOrderRecord, event?: Event): void {
    event?.stopPropagation();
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

  protected saveOrder(): void {
    if (this.saving()) return;
    if (!this.formCustomerId() || this.formItems().length === 0) {
      this.error.set('Select a customer and include at least one item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const payload = {
      customerId: this.formCustomerId(),
      customerPoNumber: this.formCustomerPo().trim(),
      orderDate: this.formOrderDate(),
      expectedDeliveryDate: this.formExpectedDate() || undefined,
      placeOfSupplyCode: this.formPlaceCode(),
      priority: this.formPriority(),
      items: this.formItems(),
      freightCharges: this.formFreight(),
      packingCharges: this.formPacking(),
      deliveryTerms: this.formDeliveryTerms(),
      notes: this.formNotes(),
    };

    const req$ = editId
      ? this.api.updateOrder(editId, payload)
      : this.api.createOrder({ ...payload, status: 'confirmed' });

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
    this.error.set('');
    this.api
      .updateOrderStatus(order._id, status)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Order ${updated.orderNumber} updated to ${updated.status.replace('_', ' ')}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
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
    return o.status === 'draft' || o.status === 'confirmed';
  }

  protected launchWorkOrder(order: SalesOrderRecord): void {
    void this.router.navigate(['/sales/work-orders'], { queryParams: { fromOrderId: order._id } });
  }

  protected launchDeliveryChallan(order: SalesOrderRecord): void {
    void this.router.navigate(['/sales/delivery-challans'], { queryParams: { fromOrderId: order._id } });
  }

  protected launchInvoice(order: SalesOrderRecord): void {
    void this.router.navigate(['/sales/invoices'], { queryParams: { fromOrderId: order._id } });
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
      case 'partially_dispatched':
        return 'pill amber';
      case 'confirmed':
        return 'pill blue';
      case 'cancelled':
        return 'pill red';
      default:
        return 'pill';
    }
  }
}
