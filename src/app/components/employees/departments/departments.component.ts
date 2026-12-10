import { Component, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { forkJoin, tap } from 'rxjs';
import type { Department, Employee } from '../../../interface/employees';
import { MasterEditor, recordName } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-departments',
  standalone: false,
  templateUrl: './departments.component.html',
  styleUrl: './departments.component.scss',
})
export class DepartmentsComponent extends MasterEditor<'departments'> {
  protected readonly resource = 'departments' as const;
  protected readonly recordName = recordName;
  protected readonly employees = signal<Employee[]>([]);
  protected readonly form = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(30)],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    parentId: new FormControl<string | null>(null),
    headId: new FormControl<string | null>(null),
  });

  protected filterKey(row: Department) {
    return row.parentId ? 'child' : 'top';
  }

  protected filterChoices() {
    return [
      { key: 'top', label: 'Top-level departments' },
      { key: 'child', label: 'Sub-departments' },
    ];
  }

  ngOnInit() {
    this.load(
      forkJoin({
        employees: this.api.listMaster('directory'),
      }).pipe(
        tap((lookups) => {
          this.employees.set(lookups.employees);
        }),
      ),
    );
  }

  protected resetEditor(row?: Department) {
    this.form.reset(row ?? { code: '', name: '', parentId: null, headId: null });
  }

  protected save() {
    if (!validateEmployeeForm(this.form, this.error)) return;
    this.persist(this.form.getRawValue());
  }

  protected parentOptions() {
    const record = this.editing();
    return record && record !== 'new'
      ? this.rows().filter((row) => row._id !== record._id)
      : this.rows();
  }
}
