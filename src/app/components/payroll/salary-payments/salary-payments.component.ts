import { Component, computed, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { switchMap } from 'rxjs';
import type { PaymentBatch, PaymentRow, SalaryPaymentMode } from '../../../interface/payroll';
import { alphabetical, highestFirst } from '../../../shared/list-sort';
import { workforceTodayIso } from '../../../utils/format';
import { currentMonth, PayrollPage } from '../shared/payroll-page';
import type { PayrollColumn } from '../shared/payroll-table.component';

const MAX_BATCH = 250;

@Component({
  selector: 'app-salary-payments',
  standalone: false,
  templateUrl: './salary-payments.component.html',
  styleUrl: './salary-payments.component.scss',
})
export class SalaryPaymentsComponent extends PayrollPage {
  protected readonly workforceToday = workforceTodayIso;
  protected readonly latestMonth = currentMonth;
  protected readonly month = this.payPeriod.month;
  protected readonly batch = signal<PaymentBatch | null>(null);
  protected readonly editing = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly payable = computed(() =>
    (this.batch()?.rows ?? []).filter((row) => row.status === 'unpaid'),
  );
  protected readonly outstandingMinor = computed(() =>
    this.payable().reduce((total, row) => total + row.netMinor, 0),
  );
  protected readonly selectionTotal = computed(() =>
    this.payable().reduce(
      (total, row) => total + (this.selected().has(row._id) ? row.netMinor : 0),
      0,
    ),
  );
  protected readonly canSelectAll = computed(() => this.payable().length <= MAX_BATCH);
  protected readonly atLimit = computed(() => this.selected().size >= MAX_BATCH);
  protected readonly canRecord = (row: PaymentRow) => row.status === 'unpaid';
  protected readonly form = new FormGroup({
    paidOn: new FormControl(workforceTodayIso(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    reference: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    mode: new FormControl<SalaryPaymentMode>('bank_transfer', {
      nonNullable: true,
      validators: Validators.required,
    }),
  });
  protected readonly columns: PayrollColumn<PaymentRow>[] = [
    { label: 'Employee', value: (row) => row.employeeName },
    { label: 'Employee code', value: (row) => row.employeeCode },
    { label: 'Net payable', value: (row) => this.money(row.netMinor), numeric: true },
    { label: 'Status', value: (row) => this.statusLabel(row.status), badge: (row) => row.status },
    { label: 'Payment date', value: (row) => row.payment?.paidOn ?? '—' },
    { label: 'Method', value: (row) => (row.payment ? this.statusLabel(row.payment.mode) : '—') },
    { label: 'Reference', value: (row) => row.payment?.reference ?? '—' },
  ];
  protected readonly sorts = [
    alphabetical<PaymentRow>('Employee A–Z', (row) => row.employeeName),
    alphabetical<PaymentRow>('Employee Z–A', (row) => row.employeeName, true),
    highestFirst<PaymentRow>('Highest net payable', (row) => row.netMinor),
  ];
  protected readonly category = (row: PaymentRow) => row.status;
  protected readonly filters = [
    { key: 'unpaid', label: 'Unpaid' },
    { key: 'paid', label: 'Paid' },
    { key: 'no_payment_due', label: 'No payment due' },
  ];

  ngOnInit() {
    this.read(
      this.api.runs().pipe(
        switchMap((runs) => {
          const finalized = runs
            .filter((run) => run.status === 'finalized')
            .sort((a, b) => b.month.localeCompare(a.month));
          if (!this.payPeriod.chosen() && finalized[0]) this.selectPayMonth(finalized[0].month);
          return this.api.payments(this.month());
        }),
      ),
      (batch) => this.batch.set(batch),
    );
  }

  protected changeMonth(month: string) {
    if (this.loading() || this.saving() || this.editing() || month === this.month()) return;
    this.notice.set('');
    this.selectPayMonth(month);
    this.loadBatch();
  }

  protected open(row?: PaymentRow) {
    if (this.loading() || this.saving() || !this.payable().length) return;
    this.error.set('');
    this.notice.set('');
    this.selected.set(new Set(row ? [row._id] : []));
    this.form.reset({ paidOn: workforceTodayIso(), mode: 'bank_transfer', reference: '' });
    this.editing.set(true);
  }

  protected close() {
    this.error.set('');
    this.selected.set(new Set());
    this.editing.set(false);
  }

  protected select(id: string, checked: boolean) {
    const selection = new Set(this.selected());
    if (checked && selection.size < MAX_BATCH) selection.add(id);
    if (!checked) selection.delete(id);
    this.selected.set(selection);
  }

  protected selectAll() {
    if (this.canSelectAll()) this.selected.set(new Set(this.payable().map((row) => row._id)));
  }

  protected clearSelection() {
    this.selected.set(new Set());
  }

  protected record() {
    if (!this.selected().size || !this.valid(this.form)) return;
    this.write(
      this.api.recordPayment({ ...this.form.getRawValue(), slipIds: [...this.selected()] }),
      (result) => {
        this.close();
        this.notice.set(
          result.recorded === 1
            ? 'Payment recorded.'
            : result.recorded
              ? `${result.recorded} payments recorded.`
              : 'Payments were already recorded.',
        );
        this.loadBatch();
      },
    );
  }

  private loadBatch() {
    this.batch.set(null);
    this.read(this.api.payments(this.month()), (batch) => this.batch.set(batch));
  }
}
