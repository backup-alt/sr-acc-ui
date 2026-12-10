import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { EMPTY, Subject, catchError, finalize, switchMap } from 'rxjs';
import type { AttendanceList, AttendanceRow, Employee } from '../../../interface/employees';
import { accessError } from '../../../services/access-api.service';
import { EmployeesApiService } from '../../../services/employees/employees-api.service';
import { SessionService } from '../../../services/session.service';
import { alphabetical, dateSorts } from '../../../shared/list-sort';
import { employeeList } from '../shared/employee-list';
import { todayIsoDate } from '../../../utils/format';
import { recordName } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-attendance',
  standalone: false,
  templateUrl: './attendance.component.html',
  styleUrl: './attendance.component.scss',
})
export class AttendanceComponent {
  private readonly api = inject(EmployeesApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  protected readonly session = inject(SessionService);
  protected readonly recordName = recordName;
  protected readonly employees = signal<Employee[]>([]);
  protected readonly eligible = computed(() =>
    this.employees().filter((employee) => employee.status === 'active' && employee.shiftId),
  );
  protected readonly month = signal(todayIsoDate().slice(0, 7));
  protected readonly employeeFilter = signal('');
  protected readonly records = signal<AttendanceList>({ rows: [], summary: [] });
  private readonly employeeById = computed(
    () => new Map(this.employees().map((row) => [row._id, row])),
  );
  protected readonly dailyList = employeeList(
    () => this.records().rows,
    (row) => {
      const employee = this.employeeById().get(row.employeeId);
      return [employee?.name, employee?.code, row.shift.name, row.date];
    },
    (row) => row.status,
    () => [
      { key: 'present', label: 'Present on time' },
      { key: 'late', label: 'Late' },
      { key: 'absent', label: 'Absent' },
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
  protected readonly editing = signal<AttendanceRow | 'new' | null>(null);
  protected readonly form = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    date: new FormControl(todayIsoDate(), { nonNullable: true, validators: Validators.required }),
    checkIn: new FormControl(''),
    checkOut: new FormControl(''),
    notes: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
  });

  ngOnInit() {
    this.api
      .listMaster('directory')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (employees) => this.employees.set(employees),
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
    if (!month) return;
    this.month.set(month);
    this.error.set('');
    this.reload.next();
  }

  protected changeEmployee(employeeId: string) {
    this.employeeFilter.set(employeeId);
    this.error.set('');
    this.reload.next();
  }

  protected open(row?: AttendanceRow) {
    this.error.set('');
    this.notice.set('');
    this.form.reset(
      row ?? {
        date: this.month() === todayIsoDate().slice(0, 7) ? todayIsoDate() : `${this.month()}-01`,
        employeeId: this.eligible().some((employee) => employee._id === this.employeeFilter())
          ? this.employeeFilter()
          : '',
        checkIn: '',
        checkOut: '',
        notes: '',
      },
    );
    this.editing.set(row ?? 'new');
  }

  protected closeEditor() {
    this.error.set('');
    this.editing.set(null);
  }

  protected save() {
    const editing = this.editing();
    if (!editing || this.saving() || !validateEmployeeForm(this.form, this.error)) return;
    this.error.set('');
    this.notice.set('');
    this.saving.set(true);
    const { employeeId, date, checkIn, checkOut, notes } = this.form.getRawValue();
    const punches = { checkIn: checkIn || null, checkOut: checkOut || null, notes };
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
          this.notice.set('Attendance saved.');
          this.month.set(record.date.slice(0, 7));
          if (this.employeeFilter() !== record.employeeId) this.employeeFilter.set('');
          this.reload.next();
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }
}
