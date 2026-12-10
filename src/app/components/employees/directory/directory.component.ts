import { Component, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { forkJoin, tap } from 'rxjs';
import type { Employee, Department, Designation, Shift } from '../../../interface/employees';
import { todayIsoDate } from '../../../utils/format';
import { MasterEditor, recordName } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-directory',
  standalone: false,
  templateUrl: './directory.component.html',
  styleUrl: './directory.component.scss',
})
export class DirectoryComponent extends MasterEditor<'directory'> {
  protected readonly resource = 'directory' as const;
  protected readonly recordName = recordName;
  protected readonly departments = signal<Department[]>([]);
  protected readonly designations = signal<Designation[]>([]);
  protected readonly shifts = signal<Shift[]>([]);
  protected readonly form = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(30)],
    }),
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
    status: new FormControl<'active' | 'inactive'>('active', {
      nonNullable: true,
      validators: Validators.required,
    }),
  });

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
    this.persist({ ...input, dateOfBirth: input.dateOfBirth || null });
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
