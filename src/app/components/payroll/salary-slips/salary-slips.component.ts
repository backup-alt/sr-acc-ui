import { Component, computed, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import type { PayrollRun, SalarySlip, SlipSummary } from '../../../interface/payroll';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';
import { currentMonth, PayrollPage } from '../shared/payroll-page';
import type { PayrollColumn } from '../shared/payroll-table.component';

@Component({
  selector: 'app-salary-slips',
  standalone: false,
  templateUrl: './salary-slips.component.html',
  styleUrl: './salary-slips.component.scss',
})
export class SalarySlipsComponent extends PayrollPage {
  private readonly runs = signal<PayrollRun[]>([]);
  protected readonly currentRun = computed(() =>
    this.runs().find((run) => run.month === this.payPeriod.month()),
  );
  protected readonly rows = signal<SlipSummary[]>([]);
  protected readonly latestMonth = currentMonth;
  protected readonly allMonths = signal(false);
  protected readonly visibleRows = computed(() =>
    this.allMonths()
      ? this.rows()
      : this.rows().filter((row) => row.month === this.payPeriod.month()),
  );
  protected readonly selected = signal<SalarySlip | null>(null);
  protected readonly columns: PayrollColumn<SlipSummary>[] = [
    { label: 'Employee', value: (row) => row.employeeName },
    { label: 'Employee code', value: (row) => row.employeeCode },
    { label: 'Pay month', value: (row) => row.month },
    { label: 'Gross pay', value: (row) => this.money(row.grossMinor), numeric: true },
    { label: 'Deductions', value: (row) => this.money(row.deductionsMinor), numeric: true },
    { label: 'Net payable', value: (row) => this.money(row.netMinor), numeric: true },
  ];
  protected readonly sorts = dateSorts<SlipSummary>(
    (row) => row.month,
    alphabetical('Employee A–Z', (row) => row.employeeName),
    highestFirst('Highest net payable', (row) => row.netMinor),
  );
  protected readonly category = (row: SlipSummary) => row.month;
  protected readonly periods = computed(() =>
    [...new Set(this.rows().map((row) => row.month))]
      .sort()
      .reverse()
      .map((month) => ({ key: month, label: month })),
  );

  ngOnInit() {
    this.read(forkJoin({ rows: this.api.slips(), runs: this.api.runs() }), ({ rows, runs }) => {
      this.runs.set(runs);
      this.rows.set(rows);
      const latest = this.periods()[0]?.key;
      if (!this.payPeriod.chosen() && latest) this.selectPayMonth(latest);
    });
  }

  protected changeMonth(month: string) {
    this.selectPayMonth(month);
    this.allMonths.set(false);
  }

  protected open(row: SlipSummary) {
    if (this.loading()) return;
    this.selectPayMonth(row.month);
    this.read(this.api.slip(row._id), (slip) => this.selected.set(slip));
  }
}
