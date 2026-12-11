import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, tap } from 'rxjs';
import type { Employee, Department, Designation, Shift } from '../../../interface/employees';
import type { Role } from '../../../interface/access';
import { AccessApiService, accessError } from '../../../services/access-api.service';
import { todayIsoDate, workforceTodayIso } from '../../../utils/format';
import { MasterEditor, recordName } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-directory',
  standalone: false,
  templateUrl: './directory.component.html',
  styleUrl: './directory.component.scss',
})
export class DirectoryComponent extends MasterEditor<'directory'> {
  private readonly route = inject(ActivatedRoute);
  private readonly access = inject(AccessApiService);
  protected readonly canCreateErpUser = computed(
    () => this.session.can('user:write') && this.session.can('role:read'),
  );
  protected readonly accountEmployee = signal<Employee | null>(null);
  protected readonly accountRoles = signal<Role[]>([]);
  protected readonly rolesLoading = signal(false);
  protected readonly accountSaving = signal(false);
  protected readonly accountError = signal('');
  protected readonly accountForm = new FormGroup({
    role: new FormControl('', { nonNullable: true, validators: Validators.required }),
    mobile: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\+?[0-9]{7,15}$/)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.email, Validators.maxLength(254)],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8), Validators.maxLength(128)],
    }),
  });
  protected readonly resource = 'directory' as const;
  protected readonly recordName = recordName;
  protected readonly departments = signal<Department[]>([]);
  protected readonly designations = signal<Designation[]>([]);
  protected readonly workforceToday = workforceTodayIso;
  protected readonly shifts = signal<Shift[]>([]);
  protected readonly form = new FormGroup({
    code: new FormControl('', { nonNullable: true }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.email, Validators.maxLength(254)],
    }),
    mobile: new FormControl('', { nonNullable: true, validators: Validators.maxLength(30) }),
    dateOfBirth: new FormControl<string | null>(null),
    address: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    joinedOn: new FormControl(todayIsoDate(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    departmentId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    designationId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    shiftId: new FormControl<string | null>(null),
    lastWorkingOn: new FormControl<string | null>(null),
    status: new FormControl<'active' | 'inactive'>('active', {
      nonNullable: true,
      validators: Validators.required,
    }),
  });

  protected openErpAccount(employee: Employee) {
    if (!this.canCreateErpUser() || employee.status !== 'active' || employee.erpAccountCreated)
      return;
    this.notice.set('');
    this.accountError.set('');
    this.accountEmployee.set(employee);
    this.accountForm.reset({
      email: employee.email,
      mobile: employee.mobile.trim().replace(/[\s()-]/g, ''),
    });
    if (this.rolesLoading()) return;
    this.rolesLoading.set(true);
    this.accountRoles.set([]);
    this.access
      .activeRoles()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.rolesLoading.set(false)),
      )
      .subscribe({
        next: (roles) => {
          const currentRole = this.session.user()?.role;
          this.accountRoles.set(
            roles
              .filter(
                (role) =>
                  (role.name !== 'admin' || currentRole?.name === 'admin') &&
                  role.scopes.every((scope) => this.session.can(scope)),
              )
              .sort((a, b) => a.label.localeCompare(b.label)),
          );
        },
        error: (error: unknown) => this.accountError.set(accessError(error)),
      });
  }

  protected closeErpAccount() {
    if (this.accountSaving()) return;
    this.accountEmployee.set(null);
    this.accountForm.reset();
    this.accountError.set('');
  }

  protected saveErpAccount() {
    const employee = this.accountEmployee();
    if (
      !employee ||
      this.accountSaving() ||
      this.rolesLoading() ||
      !validateEmployeeForm(this.accountForm, this.accountError)
    )
      return;
    const { email, ...input } = this.accountForm.getRawValue();
    this.accountError.set('');
    this.accountSaving.set(true);
    this.api
      .createErpUser(employee._id, { ...input, email: email || undefined })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.accountSaving.set(false)),
      )
      .subscribe({
        next: () => {
          this.rows.update((rows) =>
            rows.map((row) =>
              row._id === employee._id ? { ...row, erpAccountCreated: true } : row,
            ),
          );
          this.accountEmployee.set(null);
          this.accountForm.reset();
          this.notice.set('ERP user account created for ' + employee.name + '.');
        },
        error: (error: unknown) => this.accountError.set(accessError(error)),
      });
  }

  protected filterKey(row: Employee) {
    return row.status;
  }

  protected filterChoices() {
    return [
      { key: 'active', label: 'Active' },
      { key: 'inactive', label: 'Inactive' },
    ];
  }

  ngOnInit() {
    this.list.search.set(this.route.snapshot.queryParamMap.get('search') ?? '');
    this.load(
      forkJoin({
        departments: this.api.listMaster('departments'),
        designations: this.api.listMaster('designations'),
        shifts: this.api.listMaster('shifts'),
      }).pipe(
        tap((lookups) => {
          this.departments.set(lookups.departments);
          this.designations.set(lookups.designations);
          this.shifts.set(lookups.shifts);
        }),
      ),
    );
  }

  protected resetEditor(row?: Employee) {
    this.form.reset(
      row ?? {
        code: '',
        name: '',
        email: '',
        mobile: '',
        dateOfBirth: null,
        address: '',
        joinedOn: todayIsoDate(),
        departmentId: '',
        designationId: '',
        shiftId: null,
        status: 'active',
      },
    );
  }

  protected save() {
    if (!validateEmployeeForm(this.form, this.error)) return;
    const input = this.form.getRawValue();
    if (input.status === 'inactive' && !input.lastWorkingOn) {
      this.error.set('Enter the employee’s last working day.');
      return;
    }
    this.persist({
      ...input,
      dateOfBirth: input.dateOfBirth || null,
      lastWorkingOn: input.status === 'inactive' ? input.lastWorkingOn : null,
    });
  }

  protected designationOptions() {
    return this.designations().filter(
      (row) => row.departmentId === this.form.controls.departmentId.value,
    );
  }

  protected departmentChanged() {
    this.form.controls.designationId.setValue('');
  }
}
