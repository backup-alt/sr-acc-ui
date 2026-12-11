import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { EMPTY, Subject, catchError, distinctUntilChanged, finalize, switchMap } from 'rxjs';
import type {
  AttendanceList,
  AttendanceRow,
  BulkAttendanceInput,
  BulkAttendancePreview,
  Employee,
} from '../../../interface/employees';
import { accessError } from '../../../services/access-api.service';
import { EmployeesApiService } from '../../../services/employees/employees-api.service';
import { isPayMonth, PayrollPeriodService } from '../../../services/payroll/payroll-period.service';
import { SessionService } from '../../../services/session.service';
import { alphabetical, dateSorts } from '../../../shared/list-sort';
import { employeeList } from '../shared/employee-list';
import { workforceTodayIso } from '../../../utils/format';
import { recordName } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-attendance',
  standalone: false,
  templateUrl: './attendance.component.html',
  styleUrl: './attendance.component.scss',
})
export class AttendanceComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly payPeriod = inject(PayrollPeriodService);
  private readonly api = inject(EmployeesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private readonly previewDate = new Subject<string | null>();
  protected readonly session = inject(SessionService);
  protected readonly recordName = recordName;
  protected readonly employees = signal<Employee[]>([]);
  protected readonly eligible = computed(() =>
    this.employees().filter(
      (employee) => employee.shiftId && (employee.status === 'active' || !!employee.lastWorkingOn),
    ),
  );
  protected readonly latestAttendanceDate = workforceTodayIso;
  protected readonly month = signal(workforceTodayIso().slice(0, 7));
  protected readonly view = signal<'daily' | 'monthly'>('daily');
  protected readonly employeeFilter = signal('');
  protected readonly records = signal<AttendanceList>({ rows: [], summary: [] });
  protected readonly totals = computed(() =>
    this.records().summary.reduce(
      (totals, row) => ({
        present: totals.present + row.present,
        late: totals.late + row.late,
        absent: totals.absent + row.absent,
      }),
      { present: 0, late: 0, absent: 0 },
    ),
  );
  private readonly employeeById = computed(
    () => new Map(this.employees().map((row) => [row._id, row])),
  );
  protected readonly dailyList = employeeList(
    () => this.records().rows,
    (row) => {
      const employee = this.employeeById().get(row.employeeId);
      return [employee?.name, employee?.code, row.shift.name, row.date];
    },
    (row) => (row.scheduled === false ? 'unscheduled' : row.status),
    () => [
      { key: 'present', label: 'Present' },
      { key: 'late', label: 'Late' },
      { key: 'absent', label: 'Absent' },
      { key: 'unscheduled', label: 'Outside schedule' },
    ],
  );
  protected readonly dailySorts = dateSorts<AttendanceRow>(
    (row) => row.date,
    alphabetical('Employee A–Z', (row) => this.employeeById().get(row.employeeId)?.name ?? ''),
  );
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly fixTarget = signal<{ month: string; date: string; employeeId: string } | null>(
    null,
  );
  protected readonly editing = signal<AttendanceRow | 'new' | 'bulk' | null>(null);
  protected readonly bulkPreview = signal<BulkAttendancePreview | null>(null);
  protected readonly absentEmployees = signal<ReadonlySet<string>>(new Set());
  protected readonly bulkCounts = computed(() => {
    const employees = this.bulkPreview()?.employees ?? [];
    const absent = employees.filter(({ employeeId }) =>
      this.absentEmployees().has(employeeId),
    ).length;
    return { worked: employees.length - absent, absent, total: employees.length };
  });
  protected readonly previewLoading = signal(false);
  protected readonly form = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    date: new FormControl(workforceTodayIso(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    status: new FormControl<'worked' | 'absent'>('worked', { nonNullable: true }),
    checkIn: new FormControl(''),
    checkOut: new FormControl(''),
    notes: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
  });

  ngOnInit() {
    const { status, checkIn, checkOut } = this.form.controls;
    status.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      for (const time of [checkIn, checkOut]) {
        if (value === 'absent') time.disable({ emitEvent: false });
        else time.enable({ emitEvent: false });
      }
    });

    this.form.controls.date.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((date) => {
        if (this.editing() === 'bulk') {
          this.absentEmployees.set(new Set());
          this.previewDate.next(date);
        }
      });
    this.previewDate
      .pipe(
        switchMap((date) => {
          this.bulkPreview.set(null);
          if (date === null) return EMPTY;
          this.error.set('');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > this.latestAttendanceDate()) return EMPTY;
          this.previewLoading.set(true);
          return this.api.bulkAttendancePreview(date).pipe(
            catchError((error: unknown) => {
              this.error.set(accessError(error));
              return EMPTY;
            }),
            finalize(() => this.previewLoading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((preview) => {
        const selected = this.absentEmployees();
        this.absentEmployees.set(
          new Set(
            preview.employees.map(({ employeeId }) => employeeId).filter((id) => selected.has(id)),
          ),
        );
        this.bulkPreview.set(preview);
      });

    const params = this.route.snapshot.queryParamMap;
    const month = params.get('month');
    const employeeId = params.get('employeeId') ?? '';
    const fixDate = params.get('fixDate') ?? '';
    const validEmployee = /^[a-f0-9]{24}$/i.test(employeeId);
    const today = this.latestAttendanceDate();
    if (isPayMonth(month) && month <= today.slice(0, 7)) this.month.set(month);
    if (validEmployee) this.employeeFilter.set(employeeId);
    const date = new Date(fixDate + 'T00:00:00Z');
    if (
      isPayMonth(month) &&
      validEmployee &&
      this.session.can('employees:write') &&
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === fixDate &&
      fixDate.slice(0, 7) === month &&
      fixDate <= today
    ) {
      this.fixTarget.set({ month, date: fixDate, employeeId });
    }
    this.api
      .listMaster('directory')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (employees) => {
          this.employees.set(employees);
          const target = this.fixTarget();
          if (!target) return;
          if (employees.some((employee) => employee._id === target.employeeId)) this.open();
          else
            this.error.set(
              'This employee is no longer available. Return to the payroll checklist.',
            );
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });

    this.reload
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          this.records.set({ rows: [], summary: [] });
          return this.api.attendance(this.month(), this.employeeFilter()).pipe(
            catchError((error: unknown) => {
              this.error.set(accessError(error));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.records.set(response));
    this.reload.next();
  }

  protected changeMonth(month: string) {
    if (!isPayMonth(month) || month > this.latestAttendanceDate().slice(0, 7)) return;
    this.month.set(month);
    this.error.set('');
    this.reload.next();
  }

  protected changeEmployee(employeeId: string) {
    this.employeeFilter.set(employeeId);
    this.error.set('');
    this.reload.next();
  }

  protected open(row?: AttendanceRow, bulk = false) {
    this.error.set('');
    this.notice.set('');
    this.form.reset({
      date:
        row?.date ??
        (this.month() === workforceTodayIso().slice(0, 7)
          ? workforceTodayIso()
          : this.month() + '-01'),
      employeeId:
        row?.employeeId ??
        (this.eligible().some((employee) => employee._id === this.employeeFilter())
          ? this.employeeFilter()
          : ''),
      status: row?.status === 'absent' ? 'absent' : 'worked',
      checkIn: row?.checkIn ?? '',
      checkOut: row?.checkOut ?? '',
      notes: row?.notes ?? '',
    });
    const target = this.fixTarget();
    const { employeeId, date } = this.form.controls;
    if (target && !row) {
      employeeId.setValue(target.employeeId);
      date.setValue(target.date);
      employeeId.disable();
      date.disable();
    } else {
      employeeId.enable();
      date.enable();
    }
    if (bulk) employeeId.disable();
    this.editing.set(bulk ? 'bulk' : (row ?? 'new'));
    if (bulk) {
      this.absentEmployees.set(new Set());
      this.refreshBulkPreview();
    }
  }

  protected refreshBulkPreview() {
    this.previewDate.next(this.form.controls.date.value);
  }

  protected markBulkAbsent(employeeId: string, absent: boolean) {
    const selection = new Set(this.absentEmployees());
    if (absent) selection.add(employeeId);
    else selection.delete(employeeId);
    this.absentEmployees.set(selection);
  }

  protected closeEditor() {
    if (this.fixTarget()) {
      this.returnToChecklist();
      return;
    }
    this.error.set('');
    this.editing.set(null);
    this.previewDate.next(null);
  }

  private returnToChecklist() {
    const target = this.fixTarget();
    if (!target) return;
    this.payPeriod.select(target.month);
    void this.router.navigate(['/payroll/processing'], {
      queryParams: { view: 'checklist', month: target.month },
    });
  }

  protected save() {
    const editing = this.editing();
    if (!editing || this.saving()) return;
    const { employeeId, date, status, checkIn, checkOut, notes } = this.form.getRawValue();
    if (date > this.latestAttendanceDate()) {
      this.error.set('Attendance cannot be recorded for a future date.');
      return;
    }
    if (!validateEmployeeForm(this.form, this.error)) return;
    this.error.set('');
    this.notice.set('');
    const worked = status === 'worked';
    const punches = {
      mark: status,
      checkIn: worked ? checkIn || null : null,
      checkOut: worked ? checkOut || null : null,
      notes,
    };
    if (editing === 'bulk') {
      const employees = this.bulkPreview()?.employees ?? [];
      if (!this.previewLoading() && employees.length) {
        const employeeIds = employees.map(({ employeeId }) => employeeId);
        this.saveBulk({
          date,
          checkIn: checkIn || null,
          checkOut: checkOut || null,
          notes,
          employeeIds,
          absentEmployeeIds: employeeIds.filter((id) => this.absentEmployees().has(id)),
        });
      }
      return;
    }
    this.saving.set(true);
    const save =
      editing === 'new'
        ? this.api.createAttendance({ employeeId, date, ...punches })
        : this.api.updateAttendance(editing._id, punches);
    save
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (record) => {
          this.editing.set(null);
          if (this.fixTarget()) {
            this.returnToChecklist();
            return;
          }
          this.view.set('daily');
          this.notice.set(record.status === 'absent' ? 'Absence recorded.' : 'Attendance saved.');
          this.month.set(record.date.slice(0, 7));
          if (this.employeeFilter() !== record.employeeId) this.employeeFilter.set('');
          this.reload.next();
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }
  private saveBulk(input: BulkAttendanceInput) {
    this.saving.set(true);
    this.api
      .createBulkAttendance(input)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ recorded, worked, absent, skipped }) => {
          this.closeEditor();
          const result = recorded
            ? 'Attendance saved: ' + worked + ' worked, ' + absent + ' absent.'
            : 'No attendance records added.';
          this.notice.set(skipped ? result + ' ' + skipped + ' no longer eligible.' : result);
          this.view.set('daily');
          this.month.set(input.date.slice(0, 7));
          this.employeeFilter.set('');
          this.dailyList.reset();
          this.reload.next();
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }
}
