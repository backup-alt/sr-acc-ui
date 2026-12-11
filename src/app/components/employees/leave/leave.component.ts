import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { finalize, forkJoin, type Observable } from 'rxjs';
import type {
  Employee,
  LeaveBalance,
  LeaveDecision,
  LeaveRequest,
  LeaveType,
} from '../../../interface/employees';
import { accessError } from '../../../services/access-api.service';
import { EmployeesApiService } from '../../../services/employees/employees-api.service';
import { SessionService } from '../../../services/session.service';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';
import { employeeList } from '../shared/employee-list';
import { todayIsoDate } from '../../../utils/format';
import { recordName } from '../shared/master-editor';

type LeaveTab = 'requests' | 'balances' | 'types';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-leave',
  standalone: false,
  templateUrl: './leave.component.html',
  styleUrl: './leave.component.scss',
})
export class LeaveComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(EmployeesApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);
  protected readonly recordName = recordName;
  protected readonly tab = signal<LeaveTab>('requests');
  protected readonly editor = signal<'request' | 'review' | 'balance' | 'type' | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly employees = signal<Employee[]>([]);
  protected readonly types = signal<LeaveType[]>([]);
  protected readonly eligible = computed(() =>
    this.employees().filter(
      (row) => row.shiftId && (row.status === 'active' || !!row.lastWorkingOn),
    ),
  );
  protected readonly paidTypes = computed(() => this.types().filter((row) => row.paid));
  protected readonly requests = signal<LeaveRequest[]>([]);
  protected readonly balances = signal<LeaveBalance[]>([]);
  private readonly employeeById = computed(
    () => new Map(this.employees().map((row) => [row._id, row])),
  );
  private readonly typeById = computed(() => new Map(this.types().map((row) => [row._id, row])));
  protected readonly requestList = employeeList(
    this.requests,
    (row) => [...this.employeeAndType(row), row.firstDay, row.lastDay, row.reason],
    (row) => row.status,
    () => [
      { key: 'pending', label: 'Pending' },
      { key: 'approved', label: 'Approved' },
      { key: 'rejected', label: 'Rejected' },
    ],
  );
  protected readonly requestSorts = dateSorts<LeaveRequest>(
    (row) => row.firstDay,
    alphabetical('Employee A–Z', (row) => this.employeeById().get(row.employeeId)?.name ?? ''),
  );
  protected readonly balanceList = employeeList(
    this.balances,
    (row) => this.employeeAndType(row),
    (row) => (row.remainingDays > 0 ? 'available' : 'exhausted'),
    () => [
      { key: 'available', label: 'Days remaining' },
      { key: 'exhausted', label: 'No days remaining' },
    ],
  );
  protected readonly balanceSorts = [
    alphabetical<LeaveBalance>(
      'Employee A–Z',
      (row) => this.employeeById().get(row.employeeId)?.name ?? '',
    ),
    highestFirst<LeaveBalance>('Most days remaining', (row) => row.remainingDays),
    highestFirst<LeaveBalance>('Fewest days remaining', (row) => -row.remainingDays),
  ];
  protected readonly typeList = employeeList(
    this.types,
    (row) => [row.name, row.code],
    (row) => (row.paid ? 'paid' : 'unpaid'),
    () => [
      { key: 'paid', label: 'Paid' },
      { key: 'unpaid', label: 'Unpaid' },
    ],
  );
  protected readonly typeSorts = [
    alphabetical<LeaveType>('Name A–Z', (row) => row.name),
    alphabetical<LeaveType>('Name Z–A', (row) => row.name, true),
  ];

  private employeeAndType(row: { employeeId: string; leaveTypeId: string }) {
    const employee = this.employeeById().get(row.employeeId);
    const type = this.typeById().get(row.leaveTypeId);
    return [employee?.name, employee?.code, type?.name, type?.code];
  }

  protected readonly editingTypeId = signal<string | undefined>(undefined);
  protected readonly reviewTarget = signal<LeaveRequest | null>(null);
  protected readonly typeForm = new FormGroup({
    code: new FormControl('', { nonNullable: true }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    paid: new FormControl(true, { nonNullable: true }),
  });
  protected readonly balanceForm = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    leaveTypeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    allocatedDays: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(3660)],
    }),
  });
  protected readonly requestForm = new FormGroup({
    employeeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    leaveTypeId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    firstDay: new FormControl(todayIsoDate(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    lastDay: new FormControl(todayIsoDate(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(500)],
    }),
  });
  protected readonly reviewNote = new FormControl('', {
    nonNullable: true,
    validators: Validators.maxLength(500),
  });

  ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    this.requestList.search.set(params.get('search') ?? '');
    if (params.get('status') === 'pending') this.requestList.filter.set('pending');
    this.load();
  }

  protected changeTab(tab: LeaveTab) {
    this.tab.set(tab);
    this.editor.set(null);
  }

  protected openType(type?: LeaveType) {
    this.editingTypeId.set(type?._id);
    this.typeForm.reset(type ?? { code: '', name: '', paid: true });
    this.open('type');
  }

  protected canEditBalance(balance: LeaveBalance) {
    return this.paidTypes().some((type) => type._id === balance.leaveTypeId);
  }

  protected openBalance(balance?: LeaveBalance) {
    this.balanceForm.reset(balance ?? { employeeId: '', leaveTypeId: '', allocatedDays: 0 });
    this.open('balance');
  }

  protected openRequest() {
    const today = todayIsoDate();
    this.requestForm.reset({
      employeeId: '',
      leaveTypeId: '',
      firstDay: today,
      lastDay: today,
      reason: '',
    });
    this.open('request');
  }

  protected openReview(request: LeaveRequest) {
    this.reviewTarget.set(request);
    this.reviewNote.reset('');
    this.open('review');
  }

  protected closeEditor() {
    this.error.set('');
    this.editor.set(null);
  }

  protected saveType() {
    if (this.saving() || !validateEmployeeForm(this.typeForm, this.error)) return;
    this.save(
      this.api.saveMaster('leave/types', this.typeForm.getRawValue(), this.editingTypeId()),
      'Leave type saved.',
    );
  }

  protected saveBalance() {
    if (this.saving() || !validateEmployeeForm(this.balanceForm, this.error)) return;
    this.save(this.api.allocateLeave(this.balanceForm.getRawValue()), 'Leave allocation saved.');
  }

  protected submitRequest() {
    if (this.saving() || !validateEmployeeForm(this.requestForm, this.error)) return;
    this.save(this.api.submitLeave(this.requestForm.getRawValue()), 'Leave request submitted.');
  }

  protected review(status: LeaveDecision) {
    const request = this.reviewTarget();
    if (!request || this.reviewNote.invalid || this.saving()) return;
    this.save(
      this.api.reviewLeave(request._id, status, this.reviewNote.value),
      status === 'approved' ? 'Leave approved.' : 'Leave rejected.',
    );
  }

  private open(editor: 'request' | 'review' | 'balance' | 'type') {
    this.error.set('');
    this.notice.set('');
    this.editor.set(editor);
  }

  private load() {
    this.loading.set(true);
    forkJoin({
      employees: this.api.listMaster('directory'),
      types: this.api.listMaster('leave/types'),
      requests: this.api.leaveRequests(),
      balances: this.api.leaveBalances(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ employees, types, requests, balances }) => {
          this.employees.set(employees);
          this.types.set(types);
          this.requests.set(requests);
          this.balances.set(balances);
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }

  private save(request: Observable<unknown>, message: string) {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.editor.set(null);
          this.notice.set(message);
          this.load();
        },
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }
}
