import { hasCompleteBillingLines } from '../../../shared/billing-lines';
import { isInspectedForCredit } from '../../../shared/return-credit';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  INDIAN_GST_STATES,
  type CatalogItemRecord,
  type CustomerRecord,
  type ReturnItemCondition,
  type ReturnQcStatus,
  type SalesInvoiceRecord,
  type SalesReturnReason,
  type SalesReturnRecord,
  type SalesReturnStatus,
  type TaxLineItemInput,
} from '../../../interface/sales';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';

@Component({
  selector: 'app-sales-returns',
  standalone: false,
  templateUrl: './sales-returns.component.html',
  styleUrl: './sales-returns.component.scss',
})
export class SalesReturnsComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly states = INDIAN_GST_STATES;
  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;
  protected readonly reasonOptions: readonly SelectOption[] = [
    { value: 'damaged_in_transit', label: 'Damaged in Transit' },
    { value: 'quality_off_spec', label: 'Quality Off-Spec' },
    { value: 'excess_quantity', label: 'Excess Quantity' },
    { value: 'wrong_grade', label: 'Wrong Grade Supplied' },
    { value: 'customer_cancellation', label: 'Customer Cancellation' },
    { value: 'other', label: 'Other' },
  ];
  protected readonly conditionOptions: readonly SelectOption[] = [
    { value: 'good', label: 'Good / Sealed' },
    { value: 'damaged', label: 'Damaged Packaging' },
    { value: 'off_spec', label: 'Off-Spec / Contaminated' },
  ];
  protected readonly invoiceOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Standalone Return' },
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

  protected readonly returns = signal<SalesReturnRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly invoices = signal<SalesInvoiceRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<SalesReturnRecord>(
    (row) => row.returnDate,
    highestFirst<SalesReturnRecord>('Highest total', (row) => row.totals.grandTotal),
    alphabetical<SalesReturnRecord>('Customer A–Z', (row) => row.customerSnapshot.name),
  );
  protected readonly selected = signal<SalesReturnRecord | null>(null);
  protected readonly deleteTarget = signal<SalesReturnRecord | null>(null);
  protected readonly creditNoteTarget = signal<SalesReturnRecord | null>(null);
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
  protected readonly formInvoiceId = signal('');
  protected readonly formCustomerId = signal('');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formPlaceCode = signal('33');
  protected readonly formReason = signal<SalesReturnReason | ''>('');
  protected readonly formReasonDetails = signal('');
  protected readonly formCondition = signal<ReturnItemCondition | ''>('');
  protected readonly formBatch = signal('');
  protected readonly formNotes = signal('');
  protected readonly formItems = signal<TaxLineItemInput[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.returns();
    const count = (s: SalesReturnStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'received', label: 'Received', count: count('received') },
      { key: 'inspected', label: 'Inspected', count: count('inspected') },
      { key: 'credited', label: 'Credited', count: count('credited') },
      { key: 'closed', label: 'Closed', count: count('closed') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.returns().filter((r) => {
      if (st !== 'all' && r.status !== st) return false;
      if (!q) return true;
      return (
        r.returnNumber.toLowerCase().includes(q) ||
        r.salesInvoiceNumber.toLowerCase().includes(q) ||
        r.customerSnapshot.name.toLowerCase().includes(q) ||
        r.creditNoteNumber.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.returns();
    return {
      totalValue: rows.reduce((s, r) => s + r.totals.grandTotal, 0),
      pendingQc: rows.filter((r) => r.qcInspectionStatus === 'pending').length,
      approvedRestock: rows.filter((r) => r.qcInspectionStatus === 'approved_restock').length,
      credited: rows.filter((r) => r.status === 'credited').length,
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
      returns: this.api.listReturns(),
      customers: this.api.listCustomers(),
      invoices: this.api.listInvoices(),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ returns, customers, invoices, catalog }) => {
          this.returns.set(returns);
          this.customers.set(customers);
          this.invoices.set(invoices);
          this.catalog.set(catalog);

          const fromInvoiceId = this.route.snapshot.queryParamMap.get('fromInvoiceId');
          if (fromInvoiceId && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromInvoiceId);
          } else if (this.selected()) {
            this.selected.set(returns.find((r) => r._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(prefillInvoiceId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.formInvoiceId.set(prefillInvoiceId);
    this.formDate.set(todayIsoDate());
    this.formReason.set('');
    this.formReasonDetails.set('');
    this.formCondition.set('');
    this.formBatch.set('');
    this.formNotes.set('');

    if (prefillInvoiceId) {
      this.onInvoicePicked(prefillInvoiceId);
      const inv = this.invoices().find((i) => i._id === prefillInvoiceId);
      this.conversionSource.set({
        sourceLabel: inv ? `Sales Invoice · ${inv.invoiceNumber}` : 'Sales Invoice',
        backLabel: 'Back to Sales Invoices',
        backRoute: '/sales/invoices',
      });
    } else {
      this.conversionSource.set(null);
      this.resetSourceFields();
    }
    this.editorOpen.set(true);
  }

  protected openEdit(r: SalesReturnRecord, event?: Event): void {
    event?.stopPropagation();
    this.editingId.set(r._id);
    this.editingNumber.set(r.returnNumber);
    this.formInvoiceId.set(r.salesInvoiceId || '');
    this.formCustomerId.set(r.customerId);
    this.formDate.set(r.returnDate.slice(0, 10));
    this.formPlaceCode.set(r.placeOfSupplyCode || '33');
    this.formReason.set(r.reason);
    this.formReasonDetails.set(r.reasonDetails);
    this.formCondition.set(r.items[0]?.condition || 'damaged');
    this.formBatch.set(r.items[0]?.batchNumber || '');
    this.formNotes.set(r.notes);
    this.formItems.set(
      r.items.map((i) => ({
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

  protected onInvoicePicked(invId: string): void {
    this.formInvoiceId.set(invId);
    const inv = this.invoices().find((i) => i._id === invId);
    if (!inv) {
      this.resetSourceFields();
      return;
    }
    this.formCustomerId.set(inv.customerId);
    this.formPlaceCode.set(inv.placeOfSupplyCode || '33');
    this.formItems.set(
      inv.items.map((i) => ({
        catalogItemId: i.catalogItemId,
        sku: i.sku,
        itemName: i.itemName,
        description: i.description,
        hsnCode: i.hsnCode,
        unit: i.unit,
        quantity: 0,
        unitPrice: i.unitPrice,
        discountPercent: i.discountPercent,
        gstRate: i.gstRate,
      })),
    );
  }

  protected saveReturn(): void {
    if (this.saving()) return;
    const reason = this.formReason();
    const condition = this.formCondition();
    if (!reason || !condition || !this.canSaveReturn()) {
      this.error.set('Enter the customer, actual returned quantity, reason, and condition.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const mappedItems = this.formItems().map((item) => ({
      ...item,
      batchNumber: this.formBatch().trim(),
      condition,
    }));

    const req$ = editId
      ? this.api.updateReturn(editId, {
          returnDate: this.formDate(),
          placeOfSupplyCode: this.formPlaceCode(),
          reason,
          reasonDetails: this.formReasonDetails().trim(),
          items: mappedItems,
          freightCharges: 0,
          packingCharges: 0,
          notes: this.formNotes().trim(),
        })
      : this.api.createReturn({
          salesInvoiceId: this.formInvoiceId() || undefined,
          customerId: this.formCustomerId(),
          returnDate: this.formDate(),
          placeOfSupplyCode: this.formPlaceCode(),
          reason,
          reasonDetails: this.formReasonDetails().trim(),
          qcInspectionStatus: 'pending',
          items: mappedItems,
          freightCharges: 0,
          packingCharges: 0,
          notes: this.formNotes().trim(),
          status: 'received',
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
              message: `You are now in Sales Returns — Logged ${saved.returnNumber} from ${src.sourceLabel}.`,
              backLabel: src.backLabel,
              backRoute: src.backRoute,
            });
            this.notice.set('');
          } else {
            this.notice.set(
              editId
                ? `Updated Sales Return ${saved.returnNumber}.`
                : `Logged Sales Return ${saved.returnNumber}.`,
            );
          }
          this.selected.set(saved);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected updateQc(r: SalesReturnRecord, qcInspectionStatus: ReturnQcStatus): void {
    this.saving.set(true);
    this.api
      .updateReturnStatus(r._id, { qcInspectionStatus, status: 'inspected', expectedUpdatedAt: r.updatedAt })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(`Updated QC inspection on ${updated.returnNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected requestDelete(r: SalesReturnRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(r);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteReturn(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.notice.set(`Deleted Sales Return ${target.returnNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected readonly isInspectedForCredit = isInspectedForCredit;

  protected requestCreditNote(r: SalesReturnRecord): void {
    if (!isInspectedForCredit(r)) return;
    this.creditNoteTarget.set(r);
  }

  protected confirmCreditNote(): void {
    const target = this.creditNoteTarget();
    if (!target) return;
    this.creditNoteTarget.set(null);
    this.selected.set(null);
    void this.router.navigate(['/sales/credit-notes'], {
      queryParams: { fromReturnId: target._id },
    });
  }

  protected exportCsv(): void {
    downloadCsv(
      `sales-returns-${todayIsoDate()}.csv`,
      [
        'Return #',
        'Customer',
        'Invoice #',
        'Return Date',
        'Reason',
        'QC',
        'Total',
        'Credit Note',
        'Status',
      ],
      this.filtered().map((r) => [
        r.returnNumber,
        r.customerSnapshot.name,
        r.salesInvoiceNumber || 'Standalone',
        this.dateFmt(r.returnDate),
        r.reason,
        r.qcInspectionStatus,
        r.totals.grandTotal,
        r.creditNoteNumber || '—',
        r.status,
      ]),
    );
  }

  protected pillClass(status: SalesReturnStatus): string {
    switch (status) {
      case 'credited':
      case 'closed':
        return 'pill green';
      case 'inspected':
        return 'pill blue';
      case 'received':
        return 'pill amber';
      case 'rejected':
        return 'pill red';
      default:
        return 'pill';
    }
  }

  private resetSourceFields(): void {
    this.formCustomerId.set('');
    this.formPlaceCode.set('33');
    this.formItems.set([]);
  }

  protected canSaveReturn(): boolean {
    return !!this.formCustomerId() && !!this.formReason() && !!this.formCondition() && hasCompleteBillingLines(this.formItems());
  }
}
