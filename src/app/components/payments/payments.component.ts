import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import type {
  CreatePaymentPayload,
  PaymentDirection,
  PaymentLedgerItem,
  PaymentLedgerSummary,
  PaymentOptionsResponse,
} from '../../interface/payments';
import { PAYMENT_MODE_SELECT_OPTIONS, type PaymentMode } from '../../interface/sales';
import { PaymentsApiService } from '../../services/payments-api.service';
import { salesError } from '../../services/sales-api.service';
import { SessionService } from '../../services/session.service';
import { dateSorts, highestFirst } from '../../shared/list-sort';
import type { SelectOption } from '../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../utils/format';

@Component({
  selector: 'app-payments',
  standalone: false,
  templateUrl: './payments.component.html',
  styleUrl: './payments.component.scss',
})
export class PaymentsComponent implements OnInit {
  private readonly api = inject(PaymentsApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);

  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;
  protected readonly paymentModeOptions = PAYMENT_MODE_SELECT_OPTIONS;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly payments = signal<PaymentLedgerItem[]>([]);
  protected readonly summary = signal<PaymentLedgerSummary>({
    totalIn: 0,
    totalOut: 0,
    netCashFlow: 0,
    countIn: 0,
    countOut: 0,
    totalCount: 0,
  });
  protected readonly options = signal<PaymentOptionsResponse>({
    salesInvoices: [],
    purchaseInvoices: [],
    customers: [],
    vendors: [],
  });

  protected readonly filterTab = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly hasActiveFilters = computed(
    () => this.filterTab() !== 'all' || this.searchTerm().trim().length > 0,
  );
  protected readonly sortOptions = dateSorts<PaymentLedgerItem>(
    (row) => row.paymentDate,
    highestFirst<PaymentLedgerItem>('Highest amount', (row) => row.amount),
  );

  protected readonly selected = signal<PaymentLedgerItem | null>(null);
  protected readonly deleteTarget = signal<PaymentLedgerItem | null>(null);

  // Create Payment Modal
  protected readonly editorOpen = signal(false);
  protected readonly formDirection = signal<PaymentDirection>('in');
  protected readonly formInvoiceId = signal('');
  protected readonly formPartyId = signal('');
  protected readonly formPartyName = signal('');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formAmount = signal(0);
  protected readonly formMode = signal<PaymentMode>('neft');
  protected readonly formRef = signal('');
  protected readonly formNotes = signal('');

  protected readonly canRecordIn = computed(
    () => this.session.can('sales:update') || this.session.can('sales:write'),
  );
  protected readonly canRecordOut = computed(
    () => this.session.can('purchase:update') || this.session.can('purchase:write'),
  );

  protected readonly invoiceSelectOptions = computed<SelectOption[]>(() => {
    const dir = this.formDirection();
    const list = dir === 'in' ? this.options().salesInvoices : this.options().purchaseInvoices;
    return [
      { value: '', label: 'Standalone / Advance Payment (No Invoice)' },
      ...list.map((inv) => ({
        value: inv._id,
        label: `${inv.invoiceNumber} — ${inv.partyName} (Due ${this.money(inv.balanceDue)})`,
      })),
    ];
  });

  protected readonly partySelectOptions = computed<SelectOption[]>(() => {
    const dir = this.formDirection();
    const list = dir === 'in' ? this.options().customers : this.options().vendors;
    return [
      { value: '', label: dir === 'in' ? 'Manual / Other Payer' : 'Manual / Other Payee' },
      ...list.map((p) => ({ value: p._id, label: `${p.name} (${p.code})` })),
    ];
  });

  protected readonly filterTabs = computed(() => {
    const rows = this.payments();
    return [
      { key: 'all', label: 'All Transactions', count: rows.length },
      { key: 'in', label: 'Payment In (Sales)', count: rows.filter((r) => r.direction === 'in').length },
      { key: 'out', label: 'Payment Out (Purchase)', count: rows.filter((r) => r.direction === 'out').length },
      {
        key: 'invoice_linked',
        label: 'Invoice-Linked',
        count: rows.filter((r) => r.sourceType !== 'standalone').length,
      },
      {
        key: 'standalone',
        label: 'Standalone',
        count: rows.filter((r) => r.sourceType === 'standalone').length,
      },
    ];
  });

  protected readonly filtered = computed(() => {
    const tab = this.filterTab();
    const q = this.searchTerm().trim().toLowerCase();
    return this.payments().filter((row) => {
      if (tab === 'in' && row.direction !== 'in') return false;
      if (tab === 'out' && row.direction !== 'out') return false;
      if (tab === 'invoice_linked' && row.sourceType === 'standalone') return false;
      if (tab === 'standalone' && row.sourceType !== 'standalone') return false;
      if (!q) return true;
      return (
        row.paymentNumber.toLowerCase().includes(q) ||
        row.partyName.toLowerCase().includes(q) ||
        (row.invoiceNumber || '').toLowerCase().includes(q) ||
        row.referenceNumber.toLowerCase().includes(q) ||
        row.mode.toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q)
      );
    });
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
      ledger: this.api.listPayments(),
      options: this.api.getPaymentOptions().pipe(
        catchError(() =>
          of<PaymentOptionsResponse>({
            salesInvoices: [],
            purchaseInvoices: [],
            customers: [],
            vendors: [],
          }),
        ),
      ),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ ledger, options }) => {
          this.payments.set(ledger.items);
          this.summary.set(ledger.summary);
          this.options.set(options);
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected toggleFilterTab(key: string): void {
    this.filterTab.set(this.filterTab() === key ? 'all' : key);
  }

  protected clearFilters(): void {
    this.filterTab.set('all');
    this.searchTerm.set('');
  }

  protected openCreate(direction: PaymentDirection): void {
    this.formDirection.set(direction);
    this.formInvoiceId.set('');
    this.formPartyId.set('');
    this.formPartyName.set('');
    this.formDate.set(todayIsoDate());
    this.formAmount.set(0);
    this.formMode.set('neft');
    this.formRef.set('');
    this.formNotes.set('');
    this.modalError.set('');
    this.editorOpen.set(true);
  }

  protected onInvoicePicked(invoiceId: string): void {
    this.formInvoiceId.set(invoiceId);
    if (!invoiceId) return;
    const list =
      this.formDirection() === 'in' ? this.options().salesInvoices : this.options().purchaseInvoices;
    const match = list.find((inv) => inv._id === invoiceId);
    if (match) {
      this.formPartyId.set(match.partyId);
      this.formPartyName.set(match.partyName);
      this.formAmount.set(match.balanceDue);
    }
  }

  protected onPartyPicked(partyId: string): void {
    this.formPartyId.set(partyId);
    if (!partyId) return;
    const list = this.formDirection() === 'in' ? this.options().customers : this.options().vendors;
    const match = list.find((p) => p._id === partyId);
    if (match) {
      this.formPartyName.set(match.name);
    }
  }

  protected savePayment(): void {
    const direction = this.formDirection();
    const amount = Number(this.formAmount());
    if (!amount || Number.isNaN(amount) || amount <= 0) {
      this.modalError.set('Enter a valid positive payment amount.');
      return;
    }

    const invoiceId = this.formInvoiceId().trim();
    const ref = this.formRef().trim();
    if (direction === 'in' && invoiceId && !ref) {
      this.modalError.set('Enter a UTR / transaction reference for Sales Invoice payments.');
      return;
    }
    if (!invoiceId && !this.formPartyId().trim() && this.formPartyName().trim().length < 2) {
      this.modalError.set('Select a customer/vendor or enter a party name.');
      return;
    }

    const payload: CreatePaymentPayload = {
      direction,
      paymentDate: this.formDate(),
      amount,
      mode: this.formMode(),
      referenceNumber: ref,
      ...(invoiceId ? { invoiceId } : {}),
      ...(!invoiceId && this.formPartyId().trim() ? { partyId: this.formPartyId().trim() } : {}),
      ...(!invoiceId && !this.formPartyId().trim() ? { partyName: this.formPartyName().trim() } : {}),
      notes: this.formNotes().trim(),
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .createPayment(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (created) => {
          this.editorOpen.set(false);
          this.notice.set(
            `Recorded ${created.direction === 'in' ? 'Payment In' : 'Payment Out'} ${created.paymentNumber} (${this.money(created.amount)}).`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(salesError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deletePayment(target.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          if (this.selected()?.id === target.id) this.selected.set(null);
          this.notice.set(`Deleted payment entry ${target.paymentNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected directionPillClass(direction: PaymentDirection): string {
    return direction === 'in' ? 'pill green' : 'pill amber';
  }

  protected sourceLabel(source: PaymentLedgerItem['sourceType']): string {
    if (source === 'sales_invoice') return 'Sales Invoice';
    if (source === 'purchase_invoice') return 'Purchase Invoice';
    return 'Standalone';
  }

  protected exportCsv(): void {
    const headers = [
      'Payment #',
      'Type',
      'Source',
      'Date',
      'Party',
      'Invoice #',
      'Mode',
      'Reference',
      'Amount',
      'Recorded By',
    ];
    const rows = this.filtered().map((row) => [
      row.paymentNumber,
      row.direction === 'in' ? 'Payment In' : 'Payment Out',
      this.sourceLabel(row.sourceType),
      this.dateFmt(row.paymentDate),
      row.partyName,
      row.invoiceNumber || '',
      row.mode.toUpperCase(),
      row.referenceNumber || '',
      row.amount,
      row.recordedBy || '',
    ]);
    downloadCsv(`payments-ledger-${todayIsoDate()}.csv`, headers, rows);
  }
}
