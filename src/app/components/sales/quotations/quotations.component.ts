import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  INDIAN_GST_STATES,
  STATE_SELECT_OPTIONS,
  type CatalogItemRecord,
  type CreditClearanceStatus,
  type CustomerRecord,
  type QuotationCreditReviewResponse,
  type QuotationRecord,
  type QuotationStatus,
  type QuotationVersionRecord,
  type TaxLineItemInput,
} from '../../../interface/sales';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import { SessionService } from '../../../services/session.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import {
  downloadCsv,
  formatDate,
  formatDateTime,
  formatMoney,
  todayIsoDate,
} from '../../../utils/format';

import { dateSorts, earliestUpcoming, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-quotations',
  standalone: false,
  templateUrl: './quotations.component.html',
  styleUrl: './quotations.component.scss',
})
export class QuotationsComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly states = INDIAN_GST_STATES;
  protected readonly stateOptions = STATE_SELECT_OPTIONS;
  protected readonly statusOptions: readonly SelectOption[] = [
    { value: 'sent', label: 'Sent to customer' },
    { value: 'approved', label: 'Approved', badge: 'Approved', badgeTone: 'green' },
  ];
  protected readonly customerOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select customer…' },
    ...this.customers().map((c) => ({ value: c._id, label: `${c.name} (${c.customerCode})` })),
  ]);
  protected readonly money = formatMoney;
  protected readonly pipelineMoney = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });
  protected readonly dateFmt = formatDate;
  protected readonly dateTimeFmt = formatDateTime;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly quotations = signal<QuotationRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal<string>('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<QuotationRecord>(
    (row) => row.quotationDate,
    highestFirst<QuotationRecord>('Highest total', (row) => row.totals.grandTotal),
    earliestUpcoming<QuotationRecord>('Expiring soon', (row) => row.validUntil),
  );

  // Blurred Modal Create / Revise state
  protected readonly editorOpen = signal(false);
  protected readonly revisingId = signal<string | null>(null);
  protected readonly revisingNumber = signal('');
  protected readonly revisingVersion = signal(1);
  protected readonly formCustomerId = signal('');
  protected readonly formSubject = signal('');
  protected readonly formEnquiryRef = signal('');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formValidUntil = signal('');
  protected readonly formPlaceCode = signal('33');
  protected readonly formTerms = signal('');
  protected readonly formNotes = signal('');
  protected readonly formStatus = signal<'sent' | 'approved'>('sent');
  protected readonly formFreight = signal(0);
  protected readonly formPacking = signal(0);
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  // Detail Drawer & Revision Dropdown
  protected readonly selected = signal<QuotationRecord | null>(null);
  protected readonly selectedEditionNo = signal<number | null>(null);
  protected readonly revisionMenuOpen = signal(false);
  protected readonly lostPromptOpen = signal(false);
  protected readonly lostReason = signal('');
  protected readonly creditReview = signal<QuotationCreditReviewResponse | null>(null);
  protected readonly creditReviewLoading = signal(false);
  protected readonly creditRemarks = signal('');
  protected readonly convertPoNumber = signal('');
  protected readonly convertPoDate = signal('');

  // Delete & Convert Confirmation Modals
  protected readonly deleteTarget = signal<QuotationRecord | null>(null);
  protected readonly convertTarget = signal<QuotationRecord | null>(null);

  protected readonly statusTabs = computed(() => {
    const rows = this.quotations();
    const count = (s: QuotationStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'sent', label: 'Sent', count: count('sent') },
      { key: 'revised', label: 'Revised', count: count('revised') },
      { key: 'approved', label: 'Approved', count: count('approved') },
      { key: 'converted', label: 'Converted', count: count('converted') },
      { key: 'lost', label: 'Lost', count: count('lost') },
    ];
  });

  protected readonly filtered = computed(() => {
    const status = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.quotations().filter((row) => {
      if (status !== 'all' && row.status !== status) return false;
      if (!q) return true;
      return (
        row.quotationNumber.toLowerCase().includes(q) ||
        row.subject.toLowerCase().includes(q) ||
        row.customerSnapshot.name.toLowerCase().includes(q) ||
        row.enquiryRef.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.quotations();
    const activeRows = rows.filter((r) => r.status !== 'lost' && r.status !== 'expired');
    const totalValue = activeRows.reduce((s, r) => s + r.totals.grandTotal, 0);
    const revisedCount = rows.filter((r) => r.isRevised).length;
    const convertedCount = rows.filter((r) => r.status === 'converted').length;
    const conversionRate = rows.length ? Math.round((convertedCount / rows.length) * 100) : 0;
    return { totalValue, revisedCount, convertedCount, conversionRate };
  });

  protected readonly revisionOptions = computed(() => {
    const q = this.selected();
    if (!q || q.versions.length === 0) return [];
    return q.versions
      .slice()
      .sort((a, b) => b.version - a.version)
      .map((ver) => ({
        version: ver.version,
        title: this.editionName(ver.version, q.currentVersion),
        dateLabel: this.dateTimeFmt(ver.savedAt),
        total: ver.totals.grandTotal,
        isCurrent: ver.version === q.currentVersion,
        label: this.editionOptionLabel(ver, q),
        record: ver,
      }));
  });

  protected readonly selectedRevisionOption = computed(() => {
    const q = this.selected();
    const opts = this.revisionOptions();
    if (!q || opts.length === 0) return null;
    const chosenNo = this.selectedEditionNo() ?? q.currentVersion;
    return opts.find((o) => o.version === chosenNo) ?? opts[0];
  });

  protected readonly displayedSnapshot = computed(() => {
    const q = this.selected();
    if (!q) return null;
    const chosenNo = this.selectedEditionNo() ?? q.currentVersion;
    const hist =
      chosenNo !== q.currentVersion ? q.versions.find((v) => v.version === chosenNo) : null;
    if (hist) {
      return {
        editionLabel: this.editionName(hist.version, q.currentVersion),
        savedAt: hist.savedAt,
        subject: hist.subject,
        validUntil: hist.validUntil,
        placeOfSupply: hist.placeOfSupply,
        placeOfSupplyCode: hist.placeOfSupplyCode,
        items: hist.items,
        totals: hist.totals,
        termsAndConditions: hist.termsAndConditions,
        notes: hist.notes,
        isHistorical: true,
      };
    }
    return {
      editionLabel: q.isRevised ? 'Latest revision' : 'Original quotation',
      savedAt: q.updatedAt ?? q.quotationDate,
      subject: q.subject,
      validUntil: q.validUntil,
      placeOfSupply: q.placeOfSupply,
      placeOfSupplyCode: q.placeOfSupplyCode,
      items: q.items,
      totals: q.totals,
      termsAndConditions: q.termsAndConditions,
      notes: q.notes,
      isHistorical: false,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.revisionMenuOpen()) {
      this.revisionMenuOpen.set(false);
      return;
    }
    if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.closeDetail();
    }
  }

  ngOnInit(): void {
    this.loadAll();
  }

  protected loadAll(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      quotations: this.api.listQuotations(),
      customers: this.api.listCustomers({ status: 'active' }),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ quotations, customers, catalog }) => {
          this.quotations.set(quotations);
          this.customers.set(customers);
          this.catalog.set(catalog);
          const sel = this.selected();
          if (sel) {
            const refreshed = quotations.find((q) => q._id === sel._id) ?? null;
            this.selected.set(refreshed);
            if (refreshed) {
              this.selectedEditionNo.set(refreshed.currentVersion);
            }
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected editionName(version: number, currentVersion: number): string {
    if (version === currentVersion) {
      return currentVersion > 1 ? 'Latest revision' : 'Original quotation';
    }
    if (version === 1) return 'Original quotation';
    return 'Revised edition';
  }

  protected editionOptionLabel(ver: QuotationVersionRecord, q: QuotationRecord): string {
    return `${this.editionName(ver.version, q.currentVersion)} — ${this.dateTimeFmt(ver.savedAt)}`;
  }

  protected openCreate(): void {
    this.error.set('');
    this.revisingVersion.set(1);
    this.revisingId.set(null);
    this.revisingNumber.set('');
    this.formCustomerId.set('');
    this.formPlaceCode.set('33');
    this.formSubject.set('');
    this.formEnquiryRef.set('');
    this.formDate.set(todayIsoDate());
    this.formValidUntil.set('');
    this.formTerms.set('');
    this.formNotes.set('');
    this.formStatus.set('sent');
    this.formFreight.set(0);
    this.formPacking.set(0);
    this.formItems.set([]);
    this.editorOpen.set(true);
  }

  protected openRevise(q: QuotationRecord, event?: Event): void {
    event?.stopPropagation();
    this.revisingId.set(q._id);
    this.revisingNumber.set(q.quotationNumber);
    this.revisingVersion.set(q.currentVersion);
    this.formCustomerId.set(q.customerId);
    this.formPlaceCode.set(q.placeOfSupplyCode || '33');
    this.formSubject.set(q.subject);
    this.formEnquiryRef.set(q.enquiryRef);
    this.formDate.set(q.quotationDate.slice(0, 10));
    this.formValidUntil.set(q.validUntil ? q.validUntil.slice(0, 10) : '');
    this.formTerms.set(q.termsAndConditions);
    this.formNotes.set(q.notes);
    this.formFreight.set(q.totals.freightCharges ?? 0);
    this.formPacking.set(q.totals.packingCharges ?? 0);
    this.formItems.set(
      q.items.map((i) => ({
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
    this.selectedEditionNo.set(null);
    this.editorOpen.set(true);
  }

  protected onCustomerChange(customerId: string): void {
    this.formCustomerId.set(customerId);
    const found = this.customers().find((c) => c._id === customerId);
    if (found?.billingAddress?.stateCode) {
      this.formPlaceCode.set(found.billingAddress.stateCode);
    }
  }

  protected saveQuotation(): void {
    if (this.saving()) return;
    if (!this.canSaveQuotation()) {
      this.error.set('Select a customer, enter a subject, and include at least one item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');

    const revId = this.revisingId();
    const request$ = revId
      ? this.api.reviseQuotation(revId, {
          expectedVersion: this.revisingVersion(),
          subject: this.formSubject().trim(),
          validUntil: this.formValidUntil() || undefined,
          placeOfSupplyCode: this.formPlaceCode(),
          items: this.formItems(),
          freightCharges: this.formFreight(),
          packingCharges: this.formPacking(),
          termsAndConditions: this.formTerms(),
          notes: this.formNotes(),
        })
      : this.api.createQuotation({
          customerId: this.formCustomerId(),
          subject: this.formSubject().trim(),
          enquiryRef: this.formEnquiryRef().trim(),
          quotationDate: this.formDate(),
          validUntil: this.formValidUntil() || undefined,
          placeOfSupplyCode: this.formPlaceCode(),
          items: this.formItems(),
          freightCharges: this.formFreight(),
          packingCharges: this.formPacking(),
          termsAndConditions: this.formTerms(),
          notes: this.formNotes(),
          status: this.formStatus(),
        });

    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.revisingId.set(null);
          this.revisingNumber.set('');
          this.notice.set(
            revId
              ? `Saved revised quotation ${saved.quotationNumber}.`
              : `Created quotation ${saved.quotationNumber}.`,
          );
          this.loadAll();
          this.openDetail(saved);
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openDetail(q: QuotationRecord, event?: Event): void {
    event?.stopPropagation();
    this.selected.set(q);
    this.selectedEditionNo.set(q.currentVersion);
    this.revisionMenuOpen.set(false);
    this.lostPromptOpen.set(false);
    this.lostReason.set('');
    this.creditRemarks.set(q.creditClearanceRemarks ?? '');
    this.loadCreditReview(q._id);
  }

  protected loadCreditReview(id: string): void {
    this.creditReview.set(null);
    this.creditReviewLoading.set(true);
    this.api
      .getQuotationCreditReview(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.creditReviewLoading.set(false)),
      )
      .subscribe({
        next: (review) => this.creditReview.set(review),
        error: () => this.creditReview.set(null),
      });
  }

  protected submitCreditClearance(q: QuotationRecord, status: CreditClearanceStatus): void {
    if (this.saving()) return;
    const remarks = this.creditRemarks().trim();
    if (status === 'rejected' && !remarks) {
      this.error.set('Enter remarks explaining why credit clearance is rejected or held.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .reviewQuotationCredit(q._id, {
        status,
        remarks,
        expectedVersion: q.currentVersion,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.selected.set(updated);
          this.notice.set(
            status === 'cleared'
              ? `Credit cleared for ${updated.quotationNumber}. Ready for Sales Order conversion.`
              : `Credit status updated to ${status} for ${updated.quotationNumber}.`,
          );
          this.loadAll();
          this.loadCreditReview(updated._id);
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected creditPillClass(status?: CreditClearanceStatus): string {
    switch (status) {
      case 'cleared':
        return 'pill green';
      case 'rejected':
        return 'pill red';
      default:
        return 'pill amber';
    }
  }

  protected creditLabel(status?: CreditClearanceStatus): string {
    switch (status) {
      case 'cleared':
        return 'Credit Cleared';
      case 'rejected':
        return 'Credit Held';
      default:
        return 'Credit Pending';
    }
  }

  protected closeDetail(): void {
    this.selected.set(null);
    this.selectedEditionNo.set(null);
    this.revisionMenuOpen.set(false);
    this.lostPromptOpen.set(false);
    this.creditReview.set(null);
  }

  protected toggleRevisionMenu(): void {
    this.revisionMenuOpen.update((open) => !open);
  }

  protected selectEdition(versionNumber: number): void {
    this.selectedEditionNo.set(Number(versionNumber));
    this.revisionMenuOpen.set(false);
  }

  protected backToCurrentVersion(): void {
    const q = this.selected();
    if (q) this.selectedEditionNo.set(q.currentVersion);
    this.revisionMenuOpen.set(false);
  }

  protected changeStatus(q: QuotationRecord, status: 'sent' | 'approved' | 'lost'): void {
    if (this.saving() || this.displayedSnapshot()?.isHistorical) return;
    if (status === 'lost' && !this.lostReason().trim()) {
      this.error.set('Please enter a reason before marking the quotation as lost.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .updateQuotationStatus(q._id, q.currentVersion, status, this.lostReason().trim())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.lostPromptOpen.set(false);
          this.notice.set(`Quotation ${updated.quotationNumber} marked as ${updated.status}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected requestConvertToOrder(q: QuotationRecord): void {
    if (q.creditClearanceStatus !== 'cleared') {
      this.error.set(
        'Customer credit must be verified and cleared by Management before converting to a Sales Order.',
      );
      return;
    }
    this.convertPoNumber.set(q.enquiryRef || '');
    this.convertPoDate.set(todayIsoDate());
    this.convertTarget.set(q);
  }

  protected confirmConvertToOrder(): void {
    const q = this.convertTarget();
    if (!q || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .convertQuotationToOrder(q._id, {
        expectedVersion: q.currentVersion,
        customerPoNumber: this.convertPoNumber().trim(),
        customerPoDate: this.convertPoDate() || undefined,
        orderDate: todayIsoDate(),
        priority: 'normal',
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ salesOrder }) => {
          this.convertTarget.set(null);
          this.notice.set(
            `Converted ${q.quotationNumber} into sales order ${salesOrder.orderNumber}.`,
          );
          this.closeDetail();
          void this.router.navigate(['/sales/orders'], {
            queryParams: { highlightId: salesOrder._id },
          });
        },
        error: (err: unknown) => {
          this.convertTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected requestDelete(q: QuotationRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(q);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteQuotation(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.closeDetail();
          this.notice.set(`Deleted quotation ${target.quotationNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected exportCsv(): void {
    downloadCsv(
      `quotations-${todayIsoDate()}.csv`,
      [
        'Quotation No',
        'Edition',
        'Customer',
        'Subject',
        'Date',
        'Valid Until',
        'Grand Total',
        'Status',
      ],
      this.filtered().map((q) => [
        q.quotationNumber,
        q.isRevised ? 'Revised' : 'Original',
        q.customerSnapshot.name,
        q.subject,
        this.dateFmt(q.quotationDate),
        this.dateFmt(q.validUntil),
        q.totals.grandTotal,
        q.status,
      ]),
    );
  }

  protected pillClass(status: QuotationStatus): string {
    switch (status) {
      case 'approved':
      case 'converted':
        return 'pill green';
      case 'revised':
        return 'pill amber';
      case 'sent':
        return 'pill blue';
      case 'lost':
      case 'expired':
        return 'pill red';
      default:
        return 'pill';
    }
  }

  protected canSaveQuotation(): boolean {
    return !!this.formCustomerId() && !!this.formSubject().trim() && hasCompleteBillingLines(this.formItems());
  }
}
