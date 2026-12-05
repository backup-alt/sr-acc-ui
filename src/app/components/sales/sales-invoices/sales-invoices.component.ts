import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  INDIAN_GST_STATES,
  PAYMENT_MODE_SELECT_OPTIONS,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type CustomerRecord,
  type DeliveryChallanRecord,
  type PaymentMode,
  type SalesInvoiceRecord,
  type SalesInvoiceStatus,
  type SalesOrderRecord,
  type TaxLineItemInput,
} from '../../../interface/sales';
import { OthersApiService } from '../../../services/others-api.service';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';
import { dateSorts, earliestUpcoming, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-sales-invoices',
  standalone: false,
  templateUrl: './sales-invoices.component.html',
  styleUrl: './sales-invoices.component.scss',
})
export class SalesInvoicesComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  private readonly othersApi = inject(OthersApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly paymentModeOptions = PAYMENT_MODE_SELECT_OPTIONS;
  protected readonly challanOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Direct' },
    ...this.challans().map((dc) => ({
      value: dc._id,
      label: `${dc.challanNumber} — ${dc.customerSnapshot.name}`,
    })),
  ]);
  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Direct' },
    ...this.orders().map((so) => ({
      value: so._id,
      label: `${so.orderNumber} — ${so.customerSnapshot.name}`,
    })),
  ]);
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

  protected readonly invoices = signal<SalesInvoiceRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly orders = signal<SalesOrderRecord[]>([]);
  protected readonly challans = signal<DeliveryChallanRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<SalesInvoiceRecord>(
    (row) => row.invoiceDate,
    highestFirst<SalesInvoiceRecord>('Highest total', (row) => row.totals.grandTotal),
    earliestUpcoming<SalesInvoiceRecord>('Due soon', (row) => row.dueDate),
  );
  protected readonly selected = signal<SalesInvoiceRecord | null>(null);
  protected readonly printTarget = signal<SalesInvoiceRecord | null>(null);
  protected readonly deleteTarget = signal<SalesInvoiceRecord | null>(null);
  protected readonly pendingAction = signal<{
    invoice: SalesInvoiceRecord;
    target: 'return' | 'credit-note';
    flowFrom: string;
    flowTo: string;
    title: string;
    message: string;
    confirmLabel: string;
  } | null>(null);
  protected readonly conversionSource = signal<{
    sourceLabel: string;
    backLabel: string;
    backRoute: string;
  } | null>(null);
  protected readonly transitionBanner = signal<{
    message: string;
    backLabel: string;
    backRoute: string;
  } | null>(null);

  // Create / Edit modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly editingLockedAmounts = signal(false);
  protected readonly formSalesOrderId = signal('');
  protected readonly formChallanId = signal('');
  protected readonly formCustomerId = signal('');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formDueDate = signal('');
  protected readonly formPlaceCode = signal('33');
  protected readonly formCustomerPo = signal('');
  protected readonly formEwayBill = signal('');
  protected readonly formIrn = signal('');
  protected readonly formAckNo = signal('');
  protected readonly formNotes = signal('');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  // Payment form inside drawer
  protected readonly payOpen = signal(false);
  protected readonly payDate = signal(todayIsoDate());
  protected readonly payAmount = signal(0);
  protected readonly payMode = signal<PaymentMode>('neft');
  protected readonly payRef = signal('');
  protected readonly payNotes = signal('');

  protected readonly statusTabs = computed(() => {
    const rows = this.invoices();
    const count = (s: SalesInvoiceStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'unpaid', label: 'Unpaid', count: count('unpaid') },
      { key: 'partially_paid', label: 'Partial Paid', count: count('partially_paid') },
      { key: 'overdue', label: 'Overdue', count: count('overdue') },
      { key: 'paid', label: 'Paid', count: count('paid') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.invoices().filter((inv) => {
      if (st !== 'all' && inv.status !== st) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerSnapshot.name.toLowerCase().includes(q) ||
        inv.salesOrderNumber.toLowerCase().includes(q) ||
        inv.ewayBillNumber.toLowerCase().includes(q) ||
        inv.irn.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const active = this.invoices().filter((i) => i.status !== 'cancelled');
    const totalBilled = active.reduce((s, i) => s + i.totals.grandTotal, 0);
    const collected = active.reduce((s, i) => s + i.amountPaid, 0);
    const outstanding = active.reduce((s, i) => s + i.balanceDue, 0);
    const overdue = active
      .filter((i) => i.status === 'overdue')
      .reduce((s, i) => s + i.balanceDue, 0);
    return { totalBilled, collected, outstanding, overdue };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.printTarget()) {
      this.printTarget.set(null);
      return;
    }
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
      invoices: this.api.listInvoices(),
      customers: this.api.listCustomers({ status: 'active' }),
      orders: this.api.listOrders(),
      challans: this.othersApi.listDeliveryChallans(),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ invoices, customers, orders, challans, catalog }) => {
          this.invoices.set(invoices);
          this.customers.set(customers);
          this.orders.set(orders);
          this.challans.set(challans.filter((challan) =>
            challan.challanType === 'supply' && !challan.linkedInvoiceId &&
            ['dispatched', 'in_transit', 'delivered'].includes(challan.status),
          ));
          this.catalog.set(catalog);

          const fromOrderId = this.route.snapshot.queryParamMap.get('fromOrderId');
          const fromChallanId = this.route.snapshot.queryParamMap.get('fromChallanId');
          if ((fromOrderId || fromChallanId) && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromOrderId ?? '', fromChallanId ?? '');
          } else if (this.selected()) {
            this.selected.set(invoices.find((i) => i._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(prefillOrderId = '', prefillChallanId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.editingLockedAmounts.set(false);
    this.formSalesOrderId.set(prefillOrderId);
    this.formChallanId.set(prefillChallanId);
    this.formDate.set(todayIsoDate());
    this.formDueDate.set('');
    this.formEwayBill.set('');
    this.formIrn.set('');
    this.formAckNo.set('');
    this.formNotes.set('');
    this.formFreight.set(0);
    this.formPacking.set(0);

    if (prefillChallanId) {
      this.onChallanPicked(prefillChallanId);
      const dc = this.challans().find((c) => c._id === prefillChallanId);
      this.conversionSource.set({
        sourceLabel: dc ? `Delivery Challan · ${dc.challanNumber}` : 'Delivery Challan',
        backLabel: 'Back to Delivery Challans',
        backRoute: '/others/delivery-challans',
      });
    } else if (prefillOrderId) {
      this.onOrderPicked(prefillOrderId);
      const so = this.orders().find((o) => o._id === prefillOrderId);
      this.conversionSource.set({
        sourceLabel: so ? `Sales Order · ${so.orderNumber}` : 'Sales Order',
        backLabel: 'Back to Sales Orders',
        backRoute: '/sales/orders',
      });
    } else {
      this.conversionSource.set(null);
      this.clearInvoiceSource();
    }
    this.editorOpen.set(true);
  }

  protected openEdit(inv: SalesInvoiceRecord, event?: Event): void {
    event?.stopPropagation();
    this.editingId.set(inv._id);
    this.editingNumber.set(inv.invoiceNumber);
    this.editingLockedAmounts.set(true);
    this.formSalesOrderId.set(inv.salesOrderId || '');
    this.formChallanId.set('');
    this.formCustomerId.set(inv.customerId);
    this.formDate.set(inv.invoiceDate.slice(0, 10));
    this.formDueDate.set(inv.dueDate ? inv.dueDate.slice(0, 10) : '');
    this.formPlaceCode.set(inv.placeOfSupplyCode || '33');
    this.formCustomerPo.set(inv.customerPoNumber);
    this.formEwayBill.set(inv.ewayBillNumber);
    this.formIrn.set(inv.irn);
    this.formAckNo.set(inv.ackNumber);
    this.formNotes.set(inv.notes);
    this.formFreight.set(inv.totals.freightCharges ?? 0);
    this.formPacking.set(inv.totals.packingCharges ?? 0);
    this.formItems.set(
      inv.items.map((i) => ({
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

  protected onOrderPicked(orderId: string): void {
    this.clearInvoiceSource();
    const so = this.orders().find((o) => o._id === orderId);
    if (!so) return;
    this.formSalesOrderId.set(so._id);
    this.formCustomerId.set(so.customerId);
    this.formPlaceCode.set(so.placeOfSupplyCode || '33');
    this.formCustomerPo.set(so.customerPoNumber);
    this.formFreight.set(so.totals.freightCharges ?? 0);
    this.formPacking.set(so.totals.packingCharges ?? 0);
    this.formItems.set(
      so.items.filter((i) => i.quantity > (i.invoicedQty ?? 0)).map((i) => ({
        catalogItemId: i.catalogItemId,
        sku: i.sku,
        itemName: i.itemName,
        description: i.description,
        hsnCode: i.hsnCode,
        unit: i.unit,
        quantity: i.quantity - (i.invoicedQty ?? 0),
        unitPrice: i.unitPrice,
        discountPercent: i.discountPercent,
        gstRate: i.gstRate,
      })),
    );
  }

  protected onChallanPicked(challanId: string): void {
    this.clearInvoiceSource();
    const dc = this.challans().find((c) => c._id === challanId);
    if (!dc) return;
    this.formChallanId.set(dc._id);
    this.formSalesOrderId.set(dc.salesOrderId || '');
    this.formCustomerId.set(dc.customerId);
    this.formPlaceCode.set(dc.customerSnapshot.stateCode || '33');
    this.formEwayBill.set(dc.ewayBillNumber);
    this.formItems.set(
      dc.items.map((i) => ({
        catalogItemId: i.catalogItemId,
        sku: i.sku,
        itemName: i.itemName,
        description: i.batchNumber ? `Batch ${i.batchNumber}` : '',
        hsnCode: i.hsnCode,
        unit: i.unit,
        quantity: i.dispatchedQty,
        unitPrice: i.unitPrice,
        discountPercent: i.discountPercent,
        gstRate: i.gstRate,
      })),
    );
  }

  protected onCustomerChange(customerId: string): void {
    this.formCustomerId.set(customerId);
    const cust = this.customers().find((c) => c._id === customerId);
    if (cust?.billingAddress?.stateCode) {
      this.formPlaceCode.set(cust.billingAddress.stateCode);
    }
  }

  protected saveInvoice(): void {
    if (this.saving()) return;
    if (!this.canSaveInvoice()) {
      this.error.set('Select a customer and include at least one invoice line item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();

    const req$ = editId
      ? this.api.updateInvoice(editId, {
          dueDate: this.formDueDate() || undefined,
          customerPoNumber: this.formCustomerPo().trim(),
          items: this.editingLockedAmounts() ? undefined : this.formItems(),
          freightCharges: this.editingLockedAmounts() ? undefined : this.formFreight(),
          packingCharges: this.editingLockedAmounts() ? undefined : this.formPacking(),
          ewayBillNumber: this.formEwayBill().trim(),
          irn: this.formIrn().trim(),
          ackNumber: this.formAckNo().trim(),
          notes: this.formNotes().trim(),
        })
      : this.api.createInvoice({
          salesOrderId: this.formSalesOrderId() || undefined,
          deliveryChallanIds: this.formChallanId() ? [this.formChallanId()] : [],
          customerId: this.formCustomerId(),
          invoiceDate: this.formDate(),
          dueDate: this.formDueDate() || undefined,
          placeOfSupplyCode: this.formPlaceCode(),
          customerPoNumber: this.formCustomerPo().trim(),
          items: this.formItems(),
          freightCharges: this.formFreight(),
          packingCharges: this.formPacking(),
          ewayBillNumber: this.formEwayBill().trim(),
          irn: this.formIrn().trim(),
          ackNumber: this.formAckNo().trim(),
          notes: this.formNotes().trim(),
          status: 'unpaid',
        });

    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          const src = this.conversionSource();
          this.editorOpen.set(false);
          this.editingId.set(null);
          this.conversionSource.set(null);
          if (!editId && src) {
            this.transitionBanner.set({
              message: `You are now in Sales Invoices — Created ${saved.invoiceNumber} from ${src.sourceLabel}.`,
              backLabel: src.backLabel,
              backRoute: src.backRoute,
            });
            this.notice.set('');
          } else {
            this.notice.set(
              editId
                ? `Updated Sales Invoice ${saved.invoiceNumber}.`
                : `Issued GST Sales Invoice ${saved.invoiceNumber}.`,
            );
          }
          this.openDetail(saved);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openDetail(inv: SalesInvoiceRecord, event?: Event): void {
    event?.stopPropagation();
    this.selected.set(inv);
    this.payOpen.set(false);
    this.payAmount.set(inv.balanceDue);
    this.payDate.set(todayIsoDate());
    this.payMode.set('neft');
    this.payRef.set('');
    this.payNotes.set('');
  }

  protected openPrint(inv: SalesInvoiceRecord, event?: Event): void {
    event?.stopPropagation();
    this.printTarget.set(inv);
  }

  protected submitPayment(inv: SalesInvoiceRecord): void {
    if (this.saving()) return;
    if (this.payAmount() <= 0 || !this.payRef().trim()) {
      this.error.set('Enter a positive payment amount.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.api
      .recordInvoicePayment(inv._id, {
        paymentDate: this.payDate(),
        amount: Number(this.payAmount()),
        mode: this.payMode(),
        referenceNumber: this.payRef().trim(),
        notes: this.payNotes().trim(),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.payOpen.set(false);
          this.notice.set(
            `Recorded payment on ${updated.invoiceNumber}. Balance due: ${this.money(updated.balanceDue)}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected requestDelete(inv: SalesInvoiceRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(inv);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteInvoice(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.notice.set(`Deleted Sales Invoice ${target.invoiceNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected requestReturn(inv: SalesInvoiceRecord): void {
    this.pendingAction.set({
      invoice: inv,
      target: 'return',
      flowFrom: `Sales Invoice · ${inv.invoiceNumber}`,
      flowTo: 'Sales Returns',
      title: `Create Sales Return for ${inv.invoiceNumber}`,
      message: `You will be taken to Sales Returns to log a new return prefilled from Invoice ${inv.invoiceNumber}. Continue?`,
      confirmLabel: 'Go to Sales Returns',
    });
  }

  protected requestCreditNote(inv: SalesInvoiceRecord): void {
    this.pendingAction.set({
      invoice: inv,
      target: 'credit-note',
      flowFrom: `Sales Invoice · ${inv.invoiceNumber}`,
      flowTo: 'Credit Notes',
      title: `Issue Credit Note for ${inv.invoiceNumber}`,
      message: `You will be taken to Credit Notes to issue a new credit note prefilled from Invoice ${inv.invoiceNumber}. Continue?`,
      confirmLabel: 'Go to Credit Notes',
    });
  }

  protected confirmPendingAction(): void {
    const act = this.pendingAction();
    if (!act) return;
    this.pendingAction.set(null);
    this.selected.set(null);
    if (act.target === 'return') {
      void this.router.navigate(['/sales/returns'], {
        queryParams: { fromInvoiceId: act.invoice._id },
      });
    } else {
      void this.router.navigate(['/sales/credit-notes'], {
        queryParams: { fromInvoiceId: act.invoice._id },
      });
    }
  }

  protected exportCsv(): void {
    downloadCsv(
      `sales-invoices-${todayIsoDate()}.csv`,
      [
        'Invoice #',
        'Customer',
        'Invoice Date',
        'Due Date',
        'Grand Total',
        'Paid',
        'Credited',
        'Balance Due',
        'Status',
      ],
      this.filtered().map((i) => [
        i.invoiceNumber,
        i.customerSnapshot.name,
        this.dateFmt(i.invoiceDate),
        this.dateFmt(i.dueDate),
        i.totals.grandTotal,
        i.amountPaid,
        i.creditedAmount,
        i.balanceDue,
        i.status,
      ]),
    );
  }

  protected pillClass(status: SalesInvoiceStatus): string {
    switch (status) {
      case 'paid':
        return 'pill green';
      case 'partially_paid':
        return 'pill amber';
      case 'unpaid':
        return 'pill blue';
      case 'overdue':
      case 'cancelled':
        return 'pill red';
      default:
        return 'pill';
    }
  }

  private clearInvoiceSource(): void {
    this.formSalesOrderId.set('');
    this.formChallanId.set('');
    this.formCustomerId.set('');
    this.formPlaceCode.set('33');
    this.formCustomerPo.set('');
    this.formEwayBill.set('');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formItems.set([]);
  }

  protected readonly canSaveInvoice = computed(() =>
    !!this.formCustomerId() && (this.editingLockedAmounts() || hasCompleteBillingLines(this.formItems())),
  );
}
