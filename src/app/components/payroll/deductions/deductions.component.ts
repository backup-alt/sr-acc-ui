import { Component, computed, input, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import type { DeductionInput, PayrollDeduction, PayrollEmployee } from '../../../interface/payroll';
import { dateSorts, highestFirst } from '../../../shared/list-sort';
import { amountControl, currentMonth, minorUnits, PayrollPage } from '../shared/payroll-page';
import type { PayrollColumn } from '../shared/payroll-table.component';

@Component({
  selector: 'app-payroll-deductions',
  standalone: false,
  templateUrl: './deductions.component.html',
  styleUrl: './deductions.component.scss',
})
export class DeductionsComponent extends PayrollPage {
  readonly payMonth = input('');
  readonly employeeSearch = input('');
  protected readonly visibleRows = computed(() => {
    const month = this.payMonth();
    const search = this.employeeSearch();
    const rows = search
      ? this.rows().filter((row) => this.employeeById().get(row.employeeId)?.code === search)
      : this.rows();
    return month
      ? rows.filter(({ kind, firstMonth, lastMonth }) =>
          kind === 'one_time'
            ? firstMonth === month
            : firstMonth <= month && (!lastMonth || month <= lastMonth),
        )
      : rows;
  });
  protected readonly employees = signal<PayrollEmployee[]>([]);
  protected readonly rows = signal<PayrollDeduction[]>([]);
  protected readonly editing = signal<PayrollDeduction | 'new' | 'bulk' | null>(null);
  protected readonly bulkSelection = signal<readonly string[]>([]);
  protected readonly reviewingBulk = signal(false);
  protected readonly bulkNames = computed(() =>
    this.employees().filter((row) => this.bulkSelection().includes(row._id)),
  );
  protected readonly batchTotal = () =>
    minorUnits(this.form.controls.amount.value) * this.bulkSelection().length;
  protected readonly form = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    kind: new FormControl<DeductionInput['kind']>('one_time', { nonNullable: true }),
    firstMonth: new FormControl(currentMonth(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    lastMonth: new FormControl(''),
    amount: amountControl(),
  });
  protected readonly sorts = dateSorts<PayrollDeduction>(
    (row) => row.firstMonth,
    highestFirst('Highest amount', (row) => row.amountMinor),
  );
  protected readonly category = (row: PayrollDeduction) => row.kind;
  protected readonly filters = [
    { key: 'one_time', label: 'One-time' },
    { key: 'recurring', label: 'Recurring' },
  ];
  private readonly employeeById = computed(
    () => new Map(this.employees().map((person) => [person._id, person])),
  );
  protected readonly columns: PayrollColumn<PayrollDeduction>[] = [
    { label: 'Deduction', value: (row) => row.name },
    { label: 'Employee', value: (row) => this.employeeById().get(row.employeeId)?.name ?? '—' },
    { label: 'Frequency', value: (row) => (row.kind === 'one_time' ? 'One-time' : 'Recurring') },
    { label: 'Start month', value: (row) => row.firstMonth },
    {
      label: 'End month',
      value: (row) => (row.kind === 'recurring' ? (row.lastMonth ?? 'Ongoing') : '—'),
    },
    { label: 'Amount', value: (row) => this.money(row.amountMinor), numeric: true },
  ];

  ngOnInit() {
    this.load();
  }

  protected open(row?: PayrollDeduction) {
    this.error.set('');
    this.form.controls.employeeId.enable();
    const employees = this.employees();
    this.form.reset(
      row
        ? { ...row, amount: row.amountMinor / 100 }
        : {
            employeeId: employees.length === 1 ? employees[0]._id : '',
            firstMonth: this.payMonth() || this.payPeriod.month(),
            lastMonth: null,
          },
    );
    this.editing.set(row ?? 'new');
  }

  protected openBulk() {
    this.open();
    this.bulkSelection.set([]);
    this.reviewingBulk.set(false);
    this.form.controls.employeeId.disable();
    this.editing.set('bulk');
  }

  protected close() {
    this.error.set('');
    this.editing.set(null);
    this.reviewingBulk.set(false);
  }

  protected save() {
    const edit = this.editing();
    if (!edit || !this.valid(this.form)) return;
    const { amount, lastMonth, employeeId, ...input } = this.form.getRawValue();
    if (input.kind === 'recurring' && lastMonth && lastMonth < input.firstMonth) {
      this.error.set('Last pay month must be on or after the first pay month.');
      return;
    }
    const deduction = {
      ...input,
      amountMinor: minorUnits(amount),
      lastMonth: input.kind === 'recurring' ? lastMonth || null : null,
    };
    if (edit === 'bulk') {
      const employeeIds = [...this.bulkSelection()];
      if (!employeeIds.length) {
        this.error.set('Select at least one employee.');
        return;
      }
      if (!this.reviewingBulk()) {
        this.error.set('');
        this.reviewingBulk.set(true);
        return;
      }
      this.write(this.api.saveDeductions({ ...deduction, employeeIds }), ({ created }) =>
        this.saved(`Deductions saved for ${created} employee(s).`),
      );
      return;
    }
    this.write(
      this.api.saveDeduction({ ...deduction, employeeId }, edit === 'new' ? undefined : edit._id),
      () => this.saved('Deduction saved.'),
    );
  }

  private saved(message: string) {
    this.close();
    this.notice.set(message);
    this.load();
  }

  private load() {
    this.read(
      forkJoin({ employees: this.api.employees(), deductions: this.api.deductions() }),
      ({ employees, deductions }) => {
        this.employees.set(employees);
        this.rows.set(deductions);
      },
    );
  }
}
