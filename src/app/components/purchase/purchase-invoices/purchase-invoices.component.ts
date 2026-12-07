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
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import type { StockOptionProduct } from '../../../interface/others';
import type {
  PurchaseInvoicePayload,
  PurchaseInvoiceRecord,
  PurchaseInvoiceStatus,
  PurchaseOrderRecord,
  PurchaseStockEntryPayload,
  VendorRecord,
} from '../../../interface/purchase';
import {
  INDIAN_GST_STATES,
  PAYMENT_MODE_SELECT_OPTIONS,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type PaymentMode,
  type TaxLineItemInput,
} from '../../../interface/sales';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import type { StockTransferSourceLine } from '../../../shared/stock-transfer-modal/stock-transfer-modal.component';
import { PurchaseApiService, purchaseError } from '../../../services/purchase-api.service';
import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

interface PendingInvoiceAction {
  kind: 'create_return' | 'create_debit_note';
  invoice: PurchaseInvoiceRecord;
  title: string;
  message: string;
  confirmLabel: string;
  flowFrom: string;
  flowTo: string;
}

interface ConversionSource {
  sourceLabel: string;
  backLabel: string;
  backRoute: string;
}

interface TransitionBanner {
  message: string;
  backLabel: string;
  backRoute: string;
}
import { dateSorts, earliestUpcoming, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-purchase-invoices',
  standalone: false,
  templateUrl: './purchase-invoices.component.html',
  styleUrl: './purchase-invoices.component.scss',
})
export class PurchaseInvoicesComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly paymentModeOptions = PAYMENT_MODE_SELECT_OPTIONS;
  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Direct Bill' },
    ...this.orders().map((po) => ({
      value: po._id,
      label: `${po.orderNumber} — ${po.vendorSnapshot.name}`,
    })),
  ]);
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
  protected readonly conversionSource = signal<ConversionSource | null>(null);
  protected readonly transitionBanner = signal<TransitionBanner | null>(null);

  protected readonly invoices = signal<PurchaseInvoiceRecord[]>([]);
  protected readonly vendors = signal<VendorRecord[]>([]);
  protected readonly orders = signal<PurchaseOrderRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<PurchaseInvoiceRecord>(
    (row) => row.invoiceDate,
    highestFirst<PurchaseInvoiceRecord>('Highest total', (row) => row.totals.grandTotal),
    earliestUpcoming<PurchaseInvoiceRecord>('Due soon', (row) => row.dueDate),
  );

  protected readonly selected = signal<PurchaseInvoiceRecord | null>(null);
  protected readonly deleteTarget = signal<PurchaseInvoiceRecord | null>(null);
  protected readonly pendingAction = signal<PendingInvoiceAction | null>(null);

  // Stock integration modal
  protected readonly stockTarget = signal<PurchaseInvoiceRecord | null>(null);
  protected readonly stockOptions = signal<StockOptionProduct[]>([]);
  protected readonly stockModalError = signal('');
  protected readonly stockTransferLines = computed<StockTransferSourceLine[]>(() => {
    const inv = this.stockTarget();
    if (!inv) return [];
    return inv.items.map((item, idx) => ({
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

  // Payment inline form
  protected readonly payOpen = signal(false);
  protected readonly payAmount = signal(0);
  protected readonly payDate = signal(todayIsoDate());
  protected readonly payMode = signal<PaymentMode>('neft');
  protected readonly payRef = signal('');
  protected readonly payNotes = signal('');

  // Supporting Documents (pCloud attachments)
  protected readonly pendingFiles = signal<File[]>([]);
  protected readonly docUploading = signal(false);
  protected readonly docError = signal('');

  // Create / Edit Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly editingLockedAmounts = signal(false);
  protected readonly formOrderId = signal('');
  protected readonly formVendorId = signal('');
  protected readonly formVendorInvoiceNo = signal('');
  protected readonly formInvoiceDate = signal(todayIsoDate());
  protected readonly formDueDate = signal(todayIsoDate(30));
  protected readonly formPaymentTerms = signal(30);
  protected readonly formPlaceCode = signal('33');
  protected readonly formEwayBill = signal('');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formNotes = signal('');
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.invoices();
    const count = (s: PurchaseInvoiceStatus) => rows.filter((r) => r.status === s).length;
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
        inv.vendorInvoiceNumber.toLowerCase().includes(q) ||
        inv.vendorSnapshot.name.toLowerCase().includes(q) ||
        inv.purchaseOrderNumber.toLowerCase().includes(q) ||
        inv.ewayBillNumber.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const active = this.invoices().filter((i) => i.status !== 'cancelled');
    const totalBilled = active.reduce((s, i) => s + i.totals.grandTotal, 0);
    const paidOut = active.reduce((s, i) => s + i.amountPaid, 0);
    const outstanding = active.reduce((s, i) => s + i.balanceDue, 0);
    const overdue = active
      .filter((i) => i.status === 'overdue')
      .reduce((s, i) => s + i.balanceDue, 0);
    return { totalBilled, paidOut, outstanding, overdue };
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
      invoices: this.api.listPurchaseInvoices(),
      vendors: this.api.listVendors({ status: 'active' }),
      orders: this.api.listPurchaseOrders(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ invoices, vendors, orders }) => {
          this.invoices.set(invoices);
          this.vendors.set(vendors);
          this.orders.set(orders);

          const fromOrderId = this.route.snapshot.queryParamMap.get('fromOrderId');
          if (fromOrderId && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromOrderId);
          } else if (this.selected()) {
            this.selected.set(invoices.find((i) => i._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openCreate(fromOrderId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.editingLockedAmounts.set(false);
    this.modalError.set('');
    this.docError.set('');
    this.pendingFiles.set([]);
    this.conversionSource.set(null);

    if (fromOrderId) {
      const po = this.orders().find((o) => o._id === fromOrderId);
      if (po) {
        this.formOrderId.set(po._id);
        this.formVendorId.set(po.vendorId);
        this.formVendorInvoiceNo.set('');
        this.formPlaceCode.set(po.placeOfSupplyCode);
        this.formPaymentTerms.set(po.paymentTermsDays);
        this.formInvoiceDate.set(todayIsoDate());
        this.formDueDate.set(todayIsoDate(po.paymentTermsDays));
        this.formEwayBill.set('');
        this.formFreight.set(po.totals.freightCharges);
        this.formPacking.set(po.totals.packingCharges);
        this.formNotes.set(po.notes || `Supplier bill against ${po.orderNumber}`);
        this.formItems.set(
          po.items.filter((item) => item.quantity > (item.invoicedQty ?? 0)).map((item) => ({
            catalogItemId: item.catalogItemId,
            sku: item.sku,
            itemName: item.itemName,
            description: item.description,
            hsnCode: item.hsnCode,
            unit: item.unit,
            quantity: item.quantity - (item.invoicedQty ?? 0),
            unitPrice: item.unitPrice,
            discountPercent: item.discountPercent,
            gstRate: item.gstRate,
          })),
        );
        this.conversionSource.set({
          sourceLabel: `PO ${po.orderNumber}`,
          backLabel: 'Back to Purchase Orders',
          backRoute: '/purchase/orders',
        });
        this.editorOpen.set(true);
        return;
      }
    }

    const v = this.vendors()[0];
    this.formOrderId.set('');
    this.formVendorId.set(v?._id ?? '');
    this.formVendorInvoiceNo.set('');
    this.formPlaceCode.set(v?.billingAddress.stateCode || '33');
    this.formPaymentTerms.set(v?.paymentTermsDays ?? 30);
    this.formInvoiceDate.set(todayIsoDate());
    this.formDueDate.set(todayIsoDate(v?.paymentTermsDays ?? 30));
    this.formEwayBill.set('');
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

  protected openEdit(inv: PurchaseInvoiceRecord): void {
    this.editingId.set(inv._id);
    this.editingNumber.set(inv.invoiceNumber);
    this.editingLockedAmounts.set(!!inv.purchaseOrderId || inv.amountPaid > 0 || inv.debitedAmount > 0);
    this.modalError.set('');
    this.docError.set('');
    this.pendingFiles.set([]);
    this.conversionSource.set(null);
    this.formOrderId.set(inv.purchaseOrderId || '');
    this.formVendorId.set(inv.vendorId);
    this.formVendorInvoiceNo.set(inv.vendorInvoiceNumber || '');
    this.formInvoiceDate.set(inv.invoiceDate.slice(0, 10));
    this.formDueDate.set(inv.dueDate.slice(0, 10));
    this.formPaymentTerms.set(inv.paymentTermsDays);
    this.formPlaceCode.set(inv.placeOfSupplyCode);
    this.formEwayBill.set(inv.ewayBillNumber || '');
    this.formFreight.set(inv.totals.freightCharges);
    this.formPacking.set(inv.totals.packingCharges);
    this.formNotes.set(inv.notes || '');
    this.formItems.set(
      inv.items.map((item) => ({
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

  protected onOrderPicked(orderId: string): void {
    this.formOrderId.set(orderId);
    if (!orderId) return;
    const po = this.orders().find((o) => o._id === orderId);
    if (!po) return;
    this.formVendorId.set(po.vendorId);
    this.formPlaceCode.set(po.placeOfSupplyCode);
    this.formPaymentTerms.set(po.paymentTermsDays);
    this.formFreight.set(po.totals.freightCharges);
    this.formPacking.set(po.totals.packingCharges);
    this.formItems.set(
      po.items.filter((item) => item.quantity > (item.invoicedQty ?? 0)).map((item) => ({
        catalogItemId: item.catalogItemId,
        sku: item.sku,
        itemName: item.itemName,
        description: item.description,
        hsnCode: item.hsnCode,
        unit: item.unit,
        quantity: item.quantity - (item.invoicedQty ?? 0),
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        gstRate: item.gstRate,
      })),
    );
  }

  protected onVendorChange(vendorId: string): void {
    this.formVendorId.set(vendorId);
    const v = this.vendors().find((row) => row._id === vendorId);
    if (v) {
      this.formPlaceCode.set(v.billingAddress.stateCode || '33');
      this.formPaymentTerms.set(v.paymentTermsDays);
      this.formDueDate.set(todayIsoDate(v.paymentTermsDays));
    }
  }

  protected saveInvoice(): void {
    const id = this.editingId();
    const vendorId = this.formVendorId();
    if (!id && !vendorId) {
      this.modalError.set('Select a vendor before saving the purchase invoice.');
      return;
    }
    if (!this.editingLockedAmounts() && !hasCompleteBillingLines(this.formItems())) {
      this.modalError.set(
        'Every line item requires an item name, positive quantity, and positive rate.',
      );
      return;
    }

    const state = this.states.find((s) => s.code === this.formPlaceCode())?.name || 'Tamil Nadu';
    const basePayload: PurchaseInvoicePayload = {
      purchaseOrderId: this.formOrderId() || undefined,
      vendorInvoiceNumber: this.formVendorInvoiceNo().trim(),
      vendorId,
      invoiceDate: this.formInvoiceDate(),
      dueDate: this.formDueDate() || undefined,
      paymentTermsDays: Number(this.formPaymentTerms()) || 0,
      placeOfSupplyCode: this.formPlaceCode(),
      placeOfSupply: state,
      items: this.formItems(),
      freightCharges: Number(this.formFreight()) || 0,
      packingCharges: Number(this.formPacking()) || 0,
      ewayBillNumber: this.formEwayBill().trim(),
      notes: this.formNotes().trim(),
    };

    const reqPayload = id
      ? this.editingLockedAmounts()
        ? {
            vendorInvoiceNumber: basePayload.vendorInvoiceNumber,
            dueDate: basePayload.dueDate,
            ewayBillNumber: basePayload.ewayBillNumber,
            notes: basePayload.notes,
          }
        : {
            vendorInvoiceNumber: basePayload.vendorInvoiceNumber,
            invoiceDate: basePayload.invoiceDate,
            dueDate: basePayload.dueDate,
            paymentTermsDays: basePayload.paymentTermsDays,
            placeOfSupplyCode: basePayload.placeOfSupplyCode,
            placeOfSupply: basePayload.placeOfSupply,
            items: basePayload.items,
            freightCharges: basePayload.freightCharges,
            packingCharges: basePayload.packingCharges,
            ewayBillNumber: basePayload.ewayBillNumber,
            notes: basePayload.notes,
          }
      : basePayload;

    this.saving.set(true);
    this.modalError.set('');
    const source = this.conversionSource();
    const queuedFiles = this.pendingFiles();
    const req$ = (
      id ? this.api.updatePurchaseInvoice(id, reqPayload) : this.api.createPurchaseInvoice(basePayload)
    ).pipe(
      switchMap((saved) => {
        if (queuedFiles.length === 0) {
          return of({ saved, uploadFailed: '' });
        }
        return forkJoin(queuedFiles.map((file) => this.api.uploadPurchaseInvoiceAttachment(saved._id, file))).pipe(
          switchMap((results) => of({ saved: results[results.length - 1] ?? saved, uploadFailed: '' })),
        );
      }),
    );
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ saved }) => {
          this.editorOpen.set(false);
          this.pendingFiles.set([]);
          this.conversionSource.set(null);
          const docsNote =
            queuedFiles.length > 0
              ? ` Uploaded ${queuedFiles.length} supporting document${queuedFiles.length === 1 ? '' : 's'}.`
              : '';
          if (!id && source) {
            this.transitionBanner.set({
              message: `Created Purchase Invoice ${saved.invoiceNumber} from ${source.sourceLabel}.${docsNote} You are now viewing Purchase Invoices.`,
              backLabel: source.backLabel,
              backRoute: source.backRoute,
            });
          } else {
            this.notice.set(`Purchase Invoice ${saved.invoiceNumber} saved.${docsNote}`);
          }
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(purchaseError(err)),
      });
  }

  protected onPendingFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = Array.from(input?.files ?? []);
    if (input) input.value = '';
    if (files.length === 0) return;

    const valid: File[] = [];
    for (const file of files) {
      if (!/\.(pdf|docx?)$/i.test(file.name)) {
        this.modalError.set(`Unsupported file "${file.name}". Only PDF and Word (.doc, .docx) documents are allowed.`);
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        this.modalError.set(`"${file.name}" exceeds the 10 MB upload limit.`);
        return;
      }
      valid.push(file);
    }
    this.modalError.set('');
    this.pendingFiles.update((curr) => [...curr, ...valid]);
  }

  protected removePendingFile(index: number): void {
    this.pendingFiles.update((curr) => curr.filter((_, idx) => idx !== index));
  }

  protected onDrawerFileSelected(event: Event, inv: PurchaseInvoiceRecord): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;

    if (!/\.(pdf|docx?)$/i.test(file.name)) {
      this.docError.set('Only PDF (.pdf) and Word (.doc, .docx) documents are allowed.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.docError.set('Document size must not exceed 10 MB.');
      return;
    }

    this.docUploading.set(true);
    this.docError.set('');
    this.api
      .uploadPurchaseInvoiceAttachment(inv._id, file)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.docUploading.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.selected.set(updated);
          this.invoices.update((rows) => rows.map((r) => (r._id === updated._id ? updated : r)));
          this.notice.set(`Uploaded "${file.name}" to ${updated.invoiceNumber}.`);
        },
        error: (err: unknown) => this.docError.set(purchaseError(err)),
      });
  }

  protected deleteAttachment(inv: PurchaseInvoiceRecord, attachmentId: string, name: string): void {
    this.docUploading.set(true);
    this.docError.set('');
    this.api
      .deletePurchaseInvoiceAttachment(inv._id, attachmentId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.docUploading.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.selected.set(updated);
          this.invoices.update((rows) => rows.map((r) => (r._id === updated._id ? updated : r)));
          this.notice.set(`Removed attachment "${name}".`);
        },
        error: (err: unknown) => this.docError.set(purchaseError(err)),
      });
  }

  protected attachmentUrl(invoiceId: string, attachmentId: string, inline = false): string {
    return this.api.attachmentDownloadUrl(invoiceId, attachmentId, inline);
  }

  protected formatBytes(bytes: number): string {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  protected openDrawer(inv: PurchaseInvoiceRecord): void {
    this.selected.set(inv);
    this.docError.set('');
    this.payOpen.set(false);
    this.payAmount.set(inv.balanceDue);
    this.payDate.set(todayIsoDate());
    this.payMode.set('neft');
    this.payRef.set('');
    this.payNotes.set('');
  }

  protected submitPayment(): void {
    const inv = this.selected();
    if (!inv) return;
    const amount = Number(this.payAmount());
    if (!amount || amount <= 0 || amount > inv.balanceDue) {
      this.error.set(`Enter a payment amount between ₹1 and ${this.money(inv.balanceDue)}.`);
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .recordPurchasePayment(inv._id, {
        paymentDate: this.payDate(),
        amount,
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
          this.selected.set(updated);
          this.notice.set(`Recorded payment of ${this.money(amount)} on ${updated.invoiceNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected hasUnstockedQty(inv: PurchaseInvoiceRecord): boolean {
    return inv.status !== 'cancelled' && inv.items.some((item) => item.quantity > (item.stockedQty ?? 0));
  }

  protected openAddToStock(inv: PurchaseInvoiceRecord): void {
    this.stockModalError.set('');
    this.stockTarget.set(inv);
    this.api
      .listStockOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.stockOptions.set(options),
        error: (err: unknown) => this.stockModalError.set(purchaseError(err)),
      });
  }

  protected submitAddToStock(entries: PurchaseStockEntryPayload[]): void {
    const inv = this.stockTarget();
    if (!inv) return;
    this.saving.set(true);
    this.stockModalError.set('');
    this.api
      .addPurchaseInvoiceToStock(inv._id, { entries })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ invoice, transfers }) => {
          this.stockTarget.set(null);
          if (this.selected()?._id === invoice._id) {
            this.selected.set(invoice);
          }
          const summary = transfers.map((t) => `${t.quantityAdded} to ${t.productName} (${t.batchSku})`).join(', ');
          this.notice.set(`Added Purchase Invoice ${invoice.invoiceNumber} to Stock: ${summary}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.stockModalError.set(purchaseError(err)),
      });
  }

  protected requestReturn(inv: PurchaseInvoiceRecord): void {
    this.pendingAction.set({
      kind: 'create_return',
      invoice: inv,
      title: `Create Purchase Return from ${inv.invoiceNumber}?`,
      message: `Are you sure you want to log a Purchase Return against bill ${inv.invoiceNumber} (${inv.vendorSnapshot.name})?`,
      confirmLabel: 'Proceed to Purchase Return',
      flowFrom: `Bill ${inv.invoiceNumber}`,
      flowTo: 'Purchase Returns',
    });
  }

  protected requestDebitNote(inv: PurchaseInvoiceRecord): void {
    this.pendingAction.set({
      kind: 'create_debit_note',
      invoice: inv,
      title: `Issue Debit Note against ${inv.invoiceNumber}?`,
      message: `Are you sure you want to issue a Debit Note referencing bill ${inv.invoiceNumber} (${this.money(inv.totals.grandTotal)})?`,
      confirmLabel: 'Proceed to Debit Note',
      flowFrom: `Bill ${inv.invoiceNumber}`,
      flowTo: 'Debit Notes',
    });
  }

  protected confirmPendingAction(): void {
    const action = this.pendingAction();
    if (!action) return;
    const id = action.invoice._id;
    this.pendingAction.set(null);
    this.selected.set(null);
    if (action.kind === 'create_return') {
      void this.router.navigate(['/purchase/returns'], { queryParams: { fromInvoiceId: id } });
    } else {
      void this.router.navigate(['/purchase/debit-notes'], { queryParams: { fromInvoiceId: id } });
    }
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deletePurchaseInvoice(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Purchase Invoice ${target.invoiceNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected pillClass(status: string): string {
    if (status === 'paid') return 'pill green';
    if (status === 'partially_paid' || status === 'unpaid') return 'pill amber';
    if (status === 'overdue' || status === 'cancelled') return 'pill red';
    return 'pill neutral';
  }

  protected exportCsv(): void {
    const headers = [
      'Internal Bill #',
      'Vendor Bill #',
      'Vendor',
      'PO #',
      'Invoice Date',
      'Due Date',
      'Grand Total',
      'Paid',
      'Debited',
      'Balance Due',
      'Status',
    ];
    const rows = this.filtered().map((i) => [
      i.invoiceNumber,
      i.vendorInvoiceNumber,
      i.vendorSnapshot.name,
      i.purchaseOrderNumber || 'Direct',
      this.dateFmt(i.invoiceDate),
      this.dateFmt(i.dueDate),
      i.totals.grandTotal,
      i.amountPaid,
      i.debitedAmount,
      i.balanceDue,
      i.status,
    ]);
    downloadCsv(`purchase-invoices-${todayIsoDate()}.csv`, headers, rows);
  }
}
