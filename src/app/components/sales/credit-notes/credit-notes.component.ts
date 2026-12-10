import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { isInspectedForCredit } from '../../../shared/return-credit';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  INDIAN_GST_STATES,
  type CatalogItemRecord,
  type CreditNoteHistoryResponse,
  type CreditNoteReason,
  type CreditNoteRecord,
  type CreditNoteStatus,
  type CustomerRecord,
  type SalesInvoiceRecord,
  type SalesReturnRecord,
  type TaxLineItemInput,
} from '../../../interface/sales';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import { SessionService } from '../../../services/session.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-credit-notes',
  standalone: false,
  templateUrl: './credit-notes.component.html',
  styleUrl: './credit-notes.component.scss',
})
export class CreditNotesComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly states = INDIAN_GST_STATES;
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;
  protected readonly reasonOptions: readonly SelectOption[] = [
    { value: 'sales_return', label: 'Sales Return' },
    { value: 'rate_difference', label: 'Rate Difference' },
    { value: 'quantity_shortage', label: 'Quantity Shortage' },
    { value: 'quality_claim', label: 'Quality Claim' },
    { value: 'post_sale_discount', label: 'Post-Sale Rebate / Discount' },
    { value: 'tax_correction', label: 'GST Tax Correction' },
    { value: 'other', label: 'Other' },
  ];
  protected readonly saveActionOptions: readonly SelectOption[] = [
    {
      value: 'issued',
      label: 'Issue & Apply Immediately',
      badge: 'Auto-apply',
      badgeTone: 'green',
    },
    { value: 'draft', label: 'Save as Draft' },
  ];
  protected readonly returnOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None' },
    ...this.availableReturns().map((sr) => ({
      value: sr._id,
      label: `${sr.returnNumber} — ${sr.customerSnapshot.name}`,
    })),
  ]);
  protected readonly invoiceOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'None / Unlinked' },
    ...this.invoices().map((inv) => ({
      value: inv._id,
      label: `${inv.invoiceNumber} — ${inv.customerSnapshot.name}`,
    })),
  ]);
  protected readonly customerOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select customer…' },
    ...this.customers().map((c) => ({ value: c._id, label: `${c.name} (${c.customerCode})` })),
  ]);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly creditNotes = signal<CreditNoteRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly invoices = signal<SalesInvoiceRecord[]>([]);
  protected readonly returns = signal<SalesReturnRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<CreditNoteRecord>(
    (row) => row.creditNoteDate,
    highestFirst<CreditNoteRecord>('Highest total', (row) => row.totals.grandTotal),
    alphabetical<CreditNoteRecord>('Customer A–Z', (row) => row.customerSnapshot.name),
  );
  protected readonly selected = signal<CreditNoteRecord | null>(null);
  protected readonly cnHistory = signal<CreditNoteHistoryResponse | null>(null);
  protected readonly cnHistoryLoading = signal(false);
  protected readonly remarkText = signal('');
  protected readonly remarkFollowUpDate = signal('');
  protected readonly remarkSaving = signal(false);
  protected readonly deleteTarget = signal<CreditNoteRecord | null>(null);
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

  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formReturnId = signal('');
  protected readonly formInvoiceId = signal('');
  protected readonly formCustomerId = signal('');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formPlaceCode = signal('33');
  protected readonly formReason = signal<CreditNoteReason>('sales_return');
  protected readonly formReasonDetails = signal('');
  protected readonly formIrn = signal('');
  protected readonly formNotes = signal('');
  protected readonly formStatus = signal<'draft' | 'issued'>('draft');
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.creditNotes();
    const count = (s: CreditNoteStatus) => rows.filter((r) => r.status === s).length;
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
    return this.creditNotes().filter((cn) => {
      if (st !== 'all' && cn.status !== st) return false;
      if (!q) return true;
      return (
        cn.creditNoteNumber.toLowerCase().includes(q) ||
        cn.salesInvoiceNumber.toLowerCase().includes(q) ||
        cn.salesReturnNumber.toLowerCase().includes(q) ||
        cn.customerSnapshot.name.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const active = this.creditNotes().filter((c) => c.status !== 'cancelled');
    return {
      totalCredit: active.reduce((s, c) => s + c.totals.grandTotal, 0),
      appliedValue: active.reduce((s, c) => s + c.appliedAmount, 0),
      draftCount: active.filter((c) => c.status === 'draft').length,
      count: active.length,
    };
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
      creditNotes: this.api.listCreditNotes(),
      customers: this.api.listCustomers(),
      invoices: this.api.listInvoices(),
      returns: this.api.listReturns(),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ creditNotes, customers, invoices, returns, catalog }) => {
          this.creditNotes.set(creditNotes);
          this.customers.set(customers);
          this.invoices.set(invoices);
          this.returns.set(returns);
          this.catalog.set(catalog);

          const fromInvoiceId = this.route.snapshot.queryParamMap.get('fromInvoiceId');
          const fromReturnId = this.route.snapshot.queryParamMap.get('fromReturnId');
          if ((fromInvoiceId || fromReturnId) && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromInvoiceId ?? '', fromReturnId ?? '');
          } else if (this.selected()) {
            this.selected.set(creditNotes.find((c) => c._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(prefillInvoiceId = '', prefillReturnId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.formInvoiceId.set(prefillInvoiceId);
    this.formReturnId.set(prefillReturnId);
    this.formDate.set(todayIsoDate());
    this.formReasonDetails.set('');
    this.formIrn.set('');
    this.formNotes.set('');
    this.formStatus.set('draft');

    if (prefillReturnId) {
      this.onReturnPicked(prefillReturnId);
      const sr = this.returns().find((r) => r._id === prefillReturnId);
      this.conversionSource.set({
        sourceLabel: sr ? `Sales Return · ${sr.returnNumber}` : 'Sales Return',
        backLabel: 'Back to Sales Returns',
        backRoute: '/sales/returns',
      });
    } else if (prefillInvoiceId) {
      this.onInvoicePicked(prefillInvoiceId);
      const inv = this.invoices().find((i) => i._id === prefillInvoiceId);
      this.conversionSource.set({
        sourceLabel: inv ? `Sales Invoice · ${inv.invoiceNumber}` : 'Sales Invoice',
        backLabel: 'Back to Sales Invoices',
        backRoute: '/sales/invoices',
      });
    } else {
      this.conversionSource.set(null);
      this.clearCreditSource();
    }
    this.editorOpen.set(true);
  }

  protected openEdit(cn: CreditNoteRecord, event?: Event): void {
    event?.stopPropagation();
    this.editingId.set(cn._id);
    this.editingNumber.set(cn.creditNoteNumber);
    this.formReturnId.set(cn.salesReturnId || '');
    this.formInvoiceId.set(cn.salesInvoiceId || '');
    this.formCustomerId.set(cn.customerId);
    this.formDate.set(cn.creditNoteDate.slice(0, 10));
    this.formPlaceCode.set(cn.placeOfSupplyCode || '33');
    this.formReason.set(cn.reason);
    this.formReasonDetails.set(cn.reasonDetails);
    this.formIrn.set(cn.irn);
    this.formNotes.set(cn.notes);
    this.formItems.set(
      cn.items.map((i) => ({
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

  protected onReturnPicked(returnId: string): void {
    this.clearCreditSource();
    const sr = this.returns().find((r) => r._id === returnId);
    if (!sr) return;
    this.formStatus.set('draft');
    this.formReturnId.set(sr._id);
    this.formInvoiceId.set(sr.salesInvoiceId || '');
    this.formCustomerId.set(sr.customerId);
    this.formPlaceCode.set(sr.placeOfSupplyCode || '33');
    this.formReason.set('sales_return');
    this.formReasonDetails.set(sr.reasonDetails || `Against Sales Return ${sr.returnNumber}`);
    this.formItems.set(
      sr.items.map((i) => ({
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
  }

  protected onInvoicePicked(invId: string): void {
    this.clearCreditSource();
    const inv = this.invoices().find((i) => i._id === invId);
    if (!inv) return;
    this.formInvoiceId.set(inv._id);
    this.formCustomerId.set(inv.customerId);
    this.formPlaceCode.set(inv.placeOfSupplyCode || '33');
    this.formReason.set('rate_difference');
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
  }

  protected saveCreditNote(): void {
    if (this.saving()) return;
    if (!this.canSaveCreditNote()) {
      this.error.set('Select a customer and include at least one credit line item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const req$ = editId
      ? this.api.updateCreditNote(editId, {
          creditNoteDate: this.formDate(),
          placeOfSupplyCode: this.formPlaceCode(),
          reason: this.formReason(),
          reasonDetails: this.formReasonDetails().trim(),
          items: this.formItems(),
          freightCharges: 0,
          packingCharges: 0,
          irn: this.formIrn().trim(),
          notes: this.formNotes().trim(),
        })
      : this.api.createCreditNote({
          salesInvoiceId: this.formInvoiceId() || undefined,
          salesReturnId: this.formReturnId() || undefined,
          customerId: this.formCustomerId(),
          creditNoteDate: this.formDate(),
          placeOfSupplyCode: this.formPlaceCode(),
          reason: this.formReason(),
          reasonDetails: this.formReasonDetails().trim(),
          items: this.formItems(),
          freightCharges: 0,
          packingCharges: 0,
          irn: this.formIrn().trim(),
          notes: this.formNotes().trim(),
          status: this.formStatus(),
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
              message: `You are now in Credit Notes — Created ${saved.creditNoteNumber} from ${src.sourceLabel}.`,
              backLabel: src.backLabel,
              backRoute: src.backRoute,
            });
            this.notice.set('');
          } else {
            this.notice.set(
              editId
                ? `Updated Credit Note ${saved.creditNoteNumber}.`
                : `Created Credit Note ${saved.creditNoteNumber} (${saved.status}).`,
            );
          }
          this.selected.set(saved);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected applyNote(cn: CreditNoteRecord): void {
    if (!this.canIssueForReturn(cn.salesReturnId)) return;
    this.saving.set(true);
    this.api
      .applyCreditNote(cn._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Credit Note ${updated.creditNoteNumber} applied.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected cancelNote(cn: CreditNoteRecord): void {
    this.saving.set(true);
    this.api
      .updateCreditNoteStatus(cn._id, 'cancelled')
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Credit Note ${updated.creditNoteNumber} cancelled.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected requestDelete(cn: CreditNoteRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(cn);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteCreditNote(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.notice.set(`Deleted Credit Note ${target.creditNoteNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected openDetail(cn: CreditNoteRecord, event?: Event): void {
    event?.stopPropagation();
    this.selected.set(cn);
    this.remarkText.set('');
    this.remarkFollowUpDate.set('');
    this.loadCreditNoteHistory(cn._id);
  }

  protected loadCreditNoteHistory(id: string): void {
    this.cnHistory.set(null);
    this.cnHistoryLoading.set(true);
    this.api
      .getCreditNoteHistory(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.cnHistoryLoading.set(false)),
      )
      .subscribe({
        next: (history) => this.cnHistory.set(history),
        error: () => this.cnHistory.set(null),
      });
  }

  protected submitCreditNoteRemark(cn: CreditNoteRecord): void {
    if (this.remarkSaving()) return;
    const remark = this.remarkText().trim();
    if (remark.length < 2) {
      this.error.set('Enter a payment follow-up remark of at least 2 characters.');
      return;
    }
    this.remarkSaving.set(true);
    this.error.set('');
    this.api
      .addCreditNoteRemark(cn._id, {
        remark,
        followUpDate: this.remarkFollowUpDate() || undefined,
        category: 'payment_followup',
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.remarkSaving.set(false)),
      )
      .subscribe({
        next: () => {
          this.remarkText.set('');
          this.remarkFollowUpDate.set('');
          this.notice.set(`Saved Management follow-up remark on ${cn.creditNoteNumber}.`);
          this.loadCreditNoteHistory(cn._id);
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected exportCsv(): void {
    downloadCsv(
      `credit-notes-${todayIsoDate()}.csv`,
      [
        'Credit Note #',
        'Customer',
        'Invoice #',
        'Return #',
        'Date',
        'Reason',
        'Grand Total',
        'Applied',
        'Status',
      ],
      this.filtered().map((c) => [
        c.creditNoteNumber,
        c.customerSnapshot.name,
        c.salesInvoiceNumber || '—',
        c.salesReturnNumber || '—',
        this.dateFmt(c.creditNoteDate),
        c.reason,
        c.totals.grandTotal,
        c.appliedAmount,
        c.status,
      ]),
    );
  }

  protected pillClass(status: CreditNoteStatus): string {
    switch (status) {
      case 'applied':
        return 'pill green';
      case 'issued':
        return 'pill blue';
      case 'cancelled':
        return 'pill red';
      default:
        return 'pill';
    }
  }

  private clearCreditSource(): void {
    this.formInvoiceId.set('');
    this.formReturnId.set('');
    this.formCustomerId.set('');
    this.formPlaceCode.set('33');
    this.formReason.set('rate_difference');
    this.formReasonDetails.set('');
    this.formItems.set([]);
  }

  protected onCustomerChange(customerId: string): void {
    this.formCustomerId.set(customerId);
    this.formPlaceCode.set(this.customers().find((customer) => customer._id === customerId)
      ?.billingAddress?.stateCode || '33');
  }

  protected canIssueForReturn(returnId?: string): boolean {
    return !returnId || isInspectedForCredit(this.returns().find((r) => r._id === returnId));
  }

  protected readonly canSaveCreditNote = computed(() =>
    !!this.formCustomerId() && hasCompleteBillingLines(this.formItems()) &&
    (this.formStatus() === 'draft' || this.canIssueForReturn(this.formReturnId())),
  );

  protected readonly availableReturns = computed(() =>
    this.returns().filter((r) => !r.creditNoteId && (r.status === 'received' || r.status === 'inspected')),

  );
}
