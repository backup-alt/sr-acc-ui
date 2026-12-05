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
import type {
  DebitNotePayload,
  DebitNoteReason,
  DebitNoteRecord,
  DebitNoteStatus,
  PurchaseInvoiceRecord,
  PurchaseReturnRecord,
  VendorRecord,
} from '../../../interface/purchase';
import {
  INDIAN_GST_STATES,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type TaxLineItemInput,
} from '../../../interface/sales';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { PurchaseApiService, purchaseError } from '../../../services/purchase-api.service';
import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

interface PendingDebitAction {
  kind: 'apply' | 'cancel';
  note: DebitNoteRecord;
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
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
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-debit-notes',
  standalone: false,
  templateUrl: './debit-notes.component.html',
  styleUrl: './debit-notes.component.scss',
})
export class DebitNotesComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly reasonOptions: readonly SelectOption[] = [
    { value: 'purchase_return', label: 'Purchase Return' },
    { value: 'rate_difference', label: 'Rate Difference' },
    { value: 'quantity_shortage', label: 'Quantity Shortage' },
    { value: 'quality_claim', label: 'Quality Claim' },
    { value: 'post_purchase_discount', label: 'Post-Purchase Discount' },
    { value: 'tax_correction', label: 'Tax Correction' },
    { value: 'other', label: 'Other' },
  ];
  protected readonly returnOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None' },
    ...this.returns().map((r) => ({
      value: r._id,
      label: `${r.returnNumber} — ${r.vendorSnapshot.name}`,
    })),
  ]);
  protected readonly invoiceOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Unlinked' },
    ...this.invoices().map((inv) => ({
      value: inv._id,
      label: `${inv.invoiceNumber} — ${inv.vendorSnapshot.name}`,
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

  protected readonly debitNotes = signal<DebitNoteRecord[]>([]);
  protected readonly vendors = signal<VendorRecord[]>([]);
  protected readonly invoices = signal<PurchaseInvoiceRecord[]>([]);
  protected readonly returns = signal<PurchaseReturnRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<DebitNoteRecord>(
    (row) => row.debitNoteDate,
    highestFirst<DebitNoteRecord>('Highest total', (row) => row.totals.grandTotal),
    alphabetical<DebitNoteRecord>('Vendor A–Z', (row) => row.vendorSnapshot.name),
  );

  protected readonly selected = signal<DebitNoteRecord | null>(null);
  protected readonly deleteTarget = signal<DebitNoteRecord | null>(null);
  protected readonly pendingAction = signal<PendingDebitAction | null>(null);

  // Create / Edit Modal
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formInvoiceId = signal('');
  protected readonly formReturnId = signal('');
  protected readonly formVendorId = signal('');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formPlaceCode = signal('33');
  protected readonly formReason = signal<DebitNoteReason>('purchase_return');
  protected readonly formReasonDetails = signal('');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formNotes = signal('');
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.debitNotes();
    const count = (s: DebitNoteStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'draft', label: 'Draft', count: count('draft') },
      { key: 'issued', label: 'Issued', count: count('issued') },
      { key: 'applied', label: 'Applied', count: count('applied') },
      { key: 'cancelled', label: 'Cancelled', count: count('cancelled') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.debitNotes().filter((dn) => {
      if (st !== 'all' && dn.status !== st) return false;
      if (!q) return true;
      return (
        dn.debitNoteNumber.toLowerCase().includes(q) ||
        dn.vendorSnapshot.name.toLowerCase().includes(q) ||
        (dn.purchaseInvoiceNumber || '').toLowerCase().includes(q) ||
        (dn.purchaseReturnNumber || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const active = this.debitNotes().filter((n) => n.status !== 'cancelled');
    const totalValue = active.reduce((s, n) => s + n.totals.grandTotal, 0);
    const appliedAmount = active.reduce((s, n) => s + n.appliedAmount, 0);
    const openIssued = active.filter((n) => n.status === 'issued').length;
    const draftCount = active.filter((n) => n.status === 'draft').length;
    return { totalValue, appliedAmount, openIssued, draftCount };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.pendingAction()) return;
    if (this.editorOpen() && !this.saving()) {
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
      debitNotes: this.api.listDebitNotes(),
      vendors: this.api.listVendors({ status: 'active' }),
      invoices: this.api.listPurchaseInvoices(),
      returns: this.api.listPurchaseReturns(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ debitNotes, vendors, invoices, returns }) => {
          this.debitNotes.set(debitNotes);
          this.vendors.set(vendors);
          this.invoices.set(invoices);
          this.returns.set(returns);

          const fromReturnId = this.route.snapshot.queryParamMap.get('fromReturnId');
          const fromInvoiceId = this.route.snapshot.queryParamMap.get('fromInvoiceId');
          if ((fromReturnId || fromInvoiceId) && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromReturnId ?? '', fromInvoiceId ?? '');
          } else if (this.selected()) {
            this.selected.set(debitNotes.find((n) => n._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected openCreate(fromReturnId = '', fromInvoiceId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.modalError.set('');
    this.conversionSource.set(null);
    this.formDate.set(todayIsoDate());
    this.formReasonDetails.set('');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formNotes.set('');

    if (fromReturnId) {
      const ret = this.returns().find((r) => r._id === fromReturnId);
      if (ret) {
        this.formReturnId.set(ret._id);
        this.formInvoiceId.set(ret.purchaseInvoiceId || '');
        this.formVendorId.set(ret.vendorId);
        this.formPlaceCode.set(ret.placeOfSupplyCode);
        this.formReason.set('purchase_return');
        this.formReasonDetails.set(ret.reasonDetails || `Debit Note for ${ret.returnNumber}`);
        this.formFreight.set(ret.totals.freightCharges);
        this.formPacking.set(ret.totals.packingCharges);
        this.formItems.set(
          ret.items.map((item) => ({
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
        this.conversionSource.set({
          sourceLabel: `Return ${ret.returnNumber}`,
          backLabel: 'Back to Purchase Returns',
          backRoute: '/purchase/returns',
        });
        this.editorOpen.set(true);
        return;
      }
    }

    if (fromInvoiceId) {
      const inv = this.invoices().find((i) => i._id === fromInvoiceId);
      if (inv) {
        this.formReturnId.set('');
        this.formInvoiceId.set(inv._id);
        this.formVendorId.set(inv.vendorId);
        this.formPlaceCode.set(inv.placeOfSupplyCode);
        this.formReason.set('rate_difference');
        this.formReasonDetails.set(`Adjustment against ${inv.invoiceNumber}`);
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
        this.conversionSource.set({
          sourceLabel: `Bill ${inv.invoiceNumber}`,
          backLabel: 'Back to Purchase Invoices',
          backRoute: '/purchase/invoices',
        });
        this.editorOpen.set(true);
        return;
      }
    }

    const v = this.vendors()[0];
    this.formReturnId.set('');
    this.formInvoiceId.set('');
    this.formVendorId.set(v?._id ?? '');
    this.formPlaceCode.set(v?.billingAddress.stateCode || '33');
    this.formReason.set('rate_difference');
    this.formItems.set([
      {
        sku: '',
        itemName: '',
        description: '',
        hsnCode: '29103000',
        unit: 'kg',
        quantity: 10,
        unitPrice: Number.NaN,
        discountPercent: 0,
        gstRate: 18,
      },
    ]);
    this.editorOpen.set(true);
  }

  protected openEdit(dn: DebitNoteRecord): void {
    this.editingId.set(dn._id);
    this.editingNumber.set(dn.debitNoteNumber);
    this.modalError.set('');
    this.conversionSource.set(null);
    this.formReturnId.set(dn.purchaseReturnId || '');
    this.formInvoiceId.set(dn.purchaseInvoiceId || '');
    this.formVendorId.set(dn.vendorId);
    this.formDate.set(dn.debitNoteDate.slice(0, 10));
    this.formPlaceCode.set(dn.placeOfSupplyCode);
    this.formReason.set(dn.reason);
    this.formReasonDetails.set(dn.reasonDetails || '');
    this.formFreight.set(dn.totals.freightCharges);
    this.formPacking.set(dn.totals.packingCharges);
    this.formNotes.set(dn.notes || '');
    this.formItems.set(
      dn.items.map((item) => ({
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

  protected onReturnPicked(returnId: string): void {
    this.formReturnId.set(returnId);
    if (!returnId) return;
    const ret = this.returns().find((r) => r._id === returnId);
    if (!ret) return;
    this.formInvoiceId.set(ret.purchaseInvoiceId || '');
    this.formVendorId.set(ret.vendorId);
    this.formPlaceCode.set(ret.placeOfSupplyCode);
    this.formReason.set('purchase_return');
    this.formItems.set(
      ret.items.map((item) => ({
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
  }

  protected onInvoicePicked(invoiceId: string): void {
    this.formInvoiceId.set(invoiceId);
    if (!invoiceId) return;
    const inv = this.invoices().find((i) => i._id === invoiceId);
    if (!inv) return;
    this.formVendorId.set(inv.vendorId);
    this.formPlaceCode.set(inv.placeOfSupplyCode);
    if (this.formItems().length <= 1 && !this.formItems()[0]?.itemName) {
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
    }
  }

  protected onVendorChange(vendorId: string): void {
    this.formVendorId.set(vendorId);
    const v = this.vendors().find((row) => row._id === vendorId);
    if (v) {
      this.formPlaceCode.set(v.billingAddress.stateCode || '33');
    }
  }

  protected saveDebitNote(targetStatus: 'draft' | 'issued'): void {
    const id = this.editingId();
    const vendorId = this.formVendorId();
    if (!id && !vendorId) {
      this.modalError.set('Select a vendor before saving the debit note.');
      return;
    }
    if (!hasCompleteBillingLines(this.formItems())) {
      this.modalError.set(
        'Every line item requires an item name, positive quantity, and positive rate.',
      );
      return;
    }

    const state = this.states.find((s) => s.code === this.formPlaceCode())?.name || 'Tamil Nadu';
    const payload: DebitNotePayload = {
      purchaseReturnId: this.formReturnId() || undefined,
      purchaseInvoiceId: this.formInvoiceId() || undefined,
      vendorId,
      debitNoteDate: this.formDate(),
      placeOfSupplyCode: this.formPlaceCode(),
      placeOfSupply: state,
      reason: this.formReason(),
      reasonDetails: this.formReasonDetails().trim(),
      items: this.formItems(),
      freightCharges: Number(this.formFreight()) || 0,
      packingCharges: Number(this.formPacking()) || 0,
      notes: this.formNotes().trim(),
      status: targetStatus,
    };

    this.saving.set(true);
    this.modalError.set('');
    const source = this.conversionSource();
    const req$ = id
      ? this.api.updateDebitNote(id, {
          debitNoteDate: payload.debitNoteDate,
          placeOfSupplyCode: payload.placeOfSupplyCode,
          placeOfSupply: payload.placeOfSupply,
          reason: payload.reason,
          reasonDetails: payload.reasonDetails,
          items: payload.items,
          freightCharges: payload.freightCharges,
          packingCharges: payload.packingCharges,
          notes: payload.notes,
        })
      : this.api.createDebitNote(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.conversionSource.set(null);
          if (!id && source) {
            this.transitionBanner.set({
              message: `Created Debit Note ${saved.debitNoteNumber} from ${source.sourceLabel}. You are now viewing Debit Notes.`,
              backLabel: source.backLabel,
              backRoute: source.backRoute,
            });
          } else {
            this.notice.set(`Debit Note ${saved.debitNoteNumber} saved (${saved.status}).`);
          }
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(purchaseError(err)),
      });
  }

  protected requestApply(dn: DebitNoteRecord): void {
    this.pendingAction.set({
      kind: 'apply',
      note: dn,
      title: `Issue & Apply ${dn.debitNoteNumber}?`,
      message: `Apply Debit Note ${dn.debitNoteNumber} (${this.money(dn.totals.grandTotal)}) against linked vendor bill ${dn.purchaseInvoiceNumber || ''}?`,
      confirmLabel: 'Issue & Apply Debit Note',
      tone: 'primary',
    });
  }

  protected requestCancel(dn: DebitNoteRecord): void {
    this.pendingAction.set({
      kind: 'cancel',
      note: dn,
      title: `Cancel Debit Note ${dn.debitNoteNumber}?`,
      message: `Are you sure you want to cancel Debit Note ${dn.debitNoteNumber}?`,
      confirmLabel: 'Cancel Debit Note',
      tone: 'danger',
    });
  }

  protected confirmPendingAction(): void {
    const action = this.pendingAction();
    if (!action) return;
    this.saving.set(true);
    const req$ =
      action.kind === 'apply'
        ? this.api.issueAndApplyDebitNote(action.note._id)
        : this.api.updateDebitNoteStatus(action.note._id, 'cancelled');
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.pendingAction.set(null);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Debit Note ${updated.debitNoteNumber} updated to ${updated.status}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteDebitNote(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Debit Note ${target.debitNoteNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(purchaseError(err)),
      });
  }

  protected pillClass(status: string): string {
    if (status === 'applied') return 'pill green';
    if (status === 'issued') return 'pill amber';
    if (status === 'cancelled') return 'pill red';
    return 'pill neutral';
  }

  protected exportCsv(): void {
    const headers = [
      'Debit Note #',
      'Vendor',
      'Return #',
      'Bill #',
      'Date',
      'Reason',
      'Grand Total',
      'Applied Amount',
      'Status',
    ];
    const rows = this.filtered().map((n) => [
      n.debitNoteNumber,
      n.vendorSnapshot.name,
      n.purchaseReturnNumber || '',
      n.purchaseInvoiceNumber || '',
      this.dateFmt(n.debitNoteDate),
      n.reason,
      n.totals.grandTotal,
      n.appliedAmount,
      n.status,
    ]);
    downloadCsv(`purchase-debit-notes-${todayIsoDate()}.csv`, headers, rows);
  }
}
