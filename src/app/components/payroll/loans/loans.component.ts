import { Component, computed, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import type { LoanInput, PayrollEmployee, PayrollLoan } from '../../../interface/payroll';
import { dateSorts, highestFirst } from '../../../shared/list-sort';
import { todayIsoDate } from '../../../utils/format';
import { amountControl, currentMonth, minorUnits, PayrollPage } from '../shared/payroll-page';
import type { PayrollColumn } from '../shared/payroll-table.component';

@Component({
  selector: 'app-payroll-loans',
  standalone: false,
  templateUrl: './loans.component.html',
  styleUrl: './loans.component.scss',
})
export class LoansComponent extends PayrollPage {
  protected readonly employees = signal<PayrollEmployee[]>([]);
  protected readonly rows = signal<PayrollLoan[]>([]);
  protected readonly editing = signal(false);
  protected readonly installmentLoan = signal<PayrollLoan | null>(null);
  protected readonly canEditInstallment = (row: PayrollLoan) => row.installmentsRemaining > 0;
  protected readonly form = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    kind: new FormControl<LoanInput['kind']>('loan', { nonNullable: true }),
    principal: amountControl(),
    installment: amountControl(),
    disbursedOn: new FormControl(todayIsoDate(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    firstMonth: new FormControl(currentMonth(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    notes: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
  });
  protected readonly sorts = dateSorts<PayrollLoan>(
    (row) => row.disbursedOn,
    highestFirst('Highest balance', (row) => row.remainingMinor),
  );
  protected readonly category = (row: PayrollLoan) => (row.remainingMinor > 0 ? 'open' : 'settled');
  protected readonly filters = [
    { key: 'open', label: 'Outstanding' },
    { key: 'settled', label: 'Settled' },
  ];
  private readonly employeeById = computed(
    () => new Map(this.employees().map((person) => [person._id, person])),
  );
  protected readonly columns: PayrollColumn<PayrollLoan>[] = [
    { label: 'Reference', value: (row) => row.reference },
    { label: 'Employee', value: (row) => this.employeeById().get(row.employeeId)?.name ?? '—' },
    { label: 'Type', value: (row) => this.statusLabel(row.kind) },
    { label: 'Disbursed', value: (row) => row.disbursedOn },
    { label: 'First recovery', value: (row) => row.firstMonth },
    { label: 'Principal', value: (row) => this.money(row.principalMinor), numeric: true },
    {
      label: 'Monthly installment',
      value: (row) => this.money(row.installmentMinor),
      numeric: true,
    },
    { label: 'Recovered', value: (row) => this.money(row.recoveredMinor), numeric: true },
    { label: 'Pending recovery', value: (row) => this.money(row.pendingMinor), numeric: true },
    { label: 'Balance', value: (row) => this.money(row.remainingMinor), numeric: true },
    { label: 'Unallocated installments', value: (row) => row.installmentsRemaining, numeric: true },
  ];

  ngOnInit() {
    const { disbursedOn, firstMonth } = this.form.controls;
    disbursedOn.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe((date) => {
      if (date && firstMonth.value < date.slice(0, 7)) firstMonth.setValue(date.slice(0, 7));
    });
    this.load();
  }

  protected open() {
    this.error.set('');
    const disbursedOn = todayIsoDate();
    const disbursementMonth = disbursedOn.slice(0, 7);
    const month = this.payPeriod.month();
    this.form.reset({
      disbursedOn,
      firstMonth: month < disbursementMonth ? disbursementMonth : month,
    });
    this.editing.set(true);
  }

  protected openInstallment(loan: PayrollLoan) {
    this.error.set('');
    this.notice.set('');
    this.installmentLoan.set(loan);
    for (const control of Object.values(this.form.controls)) control.disable();
    const installment = this.form.controls.installment;
    installment.enable();
    installment.reset(loan.installmentMinor / 100);
    this.editing.set(true);
  }

  protected close() {
    this.error.set('');
    this.editing.set(false);
    this.installmentLoan.set(null);
    this.form.enable();
  }

  protected save() {
    if (!this.valid(this.form)) return;
    const { principal, installment, ...input } = this.form.getRawValue();
    const loan = this.installmentLoan();
    const principalMinor = loan?.principalMinor ?? minorUnits(principal);
    const installmentMinor = minorUnits(installment);
    if (installmentMinor > principalMinor) {
      this.error.set('The monthly installment cannot exceed the principal.');
      return;
    }
    if (loan) {
      this.write(this.api.updateInstallment(loan._id, installmentMinor), () => {
        this.close();
        this.notice.set('Monthly installment updated.');
        this.load();
      });
      return;
    }
    this.write(this.api.addLoan({ ...input, principalMinor, installmentMinor }), (loan) => {
      this.close();
      this.notice.set('Disbursement ' + loan.reference + ' recorded.');
      this.load();
    });
  }

  private load() {
    this.read(
      forkJoin({ employees: this.api.employees(), loans: this.api.loans() }),
      ({ employees, loans }) => {
        this.employees.set(employees);
        this.rows.set(loans);
      },
    );
  }
}
