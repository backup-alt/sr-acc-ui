import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import type {
  EmployeePayChange,
  PayLine,
  PayrollRun,
  RunDetails,
} from '../../../interface/payroll';
import { dateSorts, highestFirst } from '../../../shared/list-sort';
import { currentMonth, PayrollPage } from '../shared/payroll-page';
import type { PayrollColumn } from '../shared/payroll-table.component';

@Component({
  selector: 'app-payroll-processing',
  standalone: false,
  templateUrl: './processing.component.html',
  styleUrl: './processing.component.scss',
})
export class ProcessingComponent extends PayrollPage {
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly showingChecklist = computed(() => this.query().get('view') === 'checklist');
  protected readonly showingDeductions = computed(() => this.query().get('view') === 'deductions');
  protected readonly querySearch = computed(() => this.query().get('search') ?? '');
  protected readonly deductionMonth = computed(() =>
    this.query().get('all') === '1' ? '' : this.payPeriod.month(),
  );
  protected readonly runs = signal<PayrollRun[]>([]);
  protected readonly currentRun = computed(() =>
    this.runs().find((run) => run.month === this.payPeriod.month()),
  );
  protected readonly selected = signal<RunDetails | null>(null);
  protected readonly periodIssues = computed(
    () => this.selected()?.finalizationIssues.filter((issue) => issue.kind === 'period') ?? [],
  );
  protected readonly checklistIssueCount = computed(
    () =>
      this.selected()?.finalizationIssues.filter((issue) => issue.kind !== 'period').length ?? 0,
  );
  protected readonly changesByEmployee = computed(() => {
    const comparison = this.selected()?.comparison;
    return new Map<string, EmployeePayChange>(
      comparison?.status === 'available'
        ? comparison.employees.map((row) => [row.employeeId, row])
        : [],
    );
  });
  protected readonly changeKinds: Record<PayLine['kind'], string> = {
    earning: 'Earnings',
    statutory: 'Statutory deduction',
    deduction: 'Other deduction',
    unpaid: 'Payroll adjustment',
    loan: 'Loan or advance recovery',
  };
  protected readonly generating = signal(false);
  protected readonly confirmed = signal(false);
  protected readonly confirmDiscard = signal(false);
  protected readonly latestMonth = currentMonth;
  protected readonly form = new FormGroup({
    month: new FormControl(currentMonth(), { nonNullable: true, validators: Validators.required }),
  });

  protected readonly columns: PayrollColumn<PayrollRun>[] = [
    { label: 'Pay month', value: (run) => run.month },
    { label: 'Status', value: (run) => this.statusLabel(run.status), badge: (run) => run.status },
    { label: 'Employees', value: (run) => run.employeeCount, numeric: true },
    { label: 'Gross pay', value: (run) => this.money(run.grossMinor), numeric: true },
    { label: 'Deductions', value: (run) => this.money(run.deductionsMinor), numeric: true },
    { label: 'Net payable', value: (run) => this.money(run.netMinor), numeric: true },
    { label: 'Issues', value: (run) => run.issues.length, numeric: true },
  ];
  protected readonly sorts = dateSorts<PayrollRun>(
    (run) => run.month,
    highestFirst('Highest net payable', (run) => run.netMinor),
  );
  protected readonly category = (run: PayrollRun) => run.status;
  protected readonly filters = [
    { key: 'draft', label: 'Draft' },
    { key: 'finalized', label: 'Finalized' },
  ];

  ngOnInit() {
    this.load();
  }

  protected signedPay(minor: number) {
    return (minor > 0 ? '+' : minor < 0 ? '−' : '') + this.money(Math.abs(minor));
  }

  protected openGenerate() {
    this.error.set('');
    this.notice.set('');
    this.form.reset({ month: this.payPeriod.month() });
    this.generating.set(true);
  }

  protected openRun(run: PayrollRun) {
    if (this.loading()) return;
    this.notice.set('');
    this.confirmed.set(false);
    this.selectPayMonth(run.month);
    this.read(this.api.run(run._id), (details) => this.selected.set(details));
  }

  protected close() {
    this.error.set('');
    this.confirmed.set(false);
    this.confirmDiscard.set(false);
    this.generating.set(false);
    this.selected.set(null);
  }

  protected generate() {
    if (!this.valid(this.form)) return;
    this.calculate(this.form.controls.month.value);
  }

  protected recalculate(run: RunDetails) {
    if (run.status === 'draft') this.calculate(run.month);
  }

  protected discard(run: RunDetails) {
    if (run.status !== 'draft' || !this.confirmDiscard()) return;
    this.write(this.api.discardRun(run._id, run.revision), () => {
      this.close();
      this.notice.set('Payroll draft discarded.');
      this.load();
    });
  }

  protected finalizeRun(run: RunDetails) {
    if (
      run.status !== 'draft' ||
      run.finalizationIssues.length ||
      run.needsRecalculation ||
      !this.confirmed()
    )
      return;
    this.write(this.api.finalize(run._id, run.revision), () => {
      this.close();
      this.notice.set('Payroll finalized. Salary slips are ready.');
      this.load();
    });
  }

  private calculate(month: string) {
    this.write(this.api.generate(month), (run) => {
      this.selectPayMonth(run.month);
      this.close();
      this.notice.set('Payroll draft calculated.');
      this.read(
        forkJoin({ runs: this.api.runs(), details: this.api.run(run._id) }),
        ({ runs, details }) => {
          this.runs.set(runs);
          this.selected.set(details);
        },
      );
    });
  }

  private load() {
    this.read(this.api.runs(), (runs) => this.runs.set(runs));
  }
}
