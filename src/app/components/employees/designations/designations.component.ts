import { Component, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { forkJoin, tap } from 'rxjs';
import type { Designation, Department } from '../../../interface/employees';
import { MasterEditor, recordName } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-designations',
  standalone: false,
  templateUrl: './designations.component.html',
  styleUrl: './designations.component.scss',
})
export class DesignationsComponent extends MasterEditor<'designations'> {
  protected readonly resource = 'designations' as const;
  protected readonly recordName = recordName;
  protected readonly departments = signal<Department[]>([]);
  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    departmentId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    level: new FormControl(1, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(100)],
    }),
  });

  protected filterKey(row: Designation) {
    return row.departmentId;
  }

  protected filterChoices() {
    return this.departments().map((department) => ({
      key: department._id,
      label: department.name,
    }));
  }

  ngOnInit() {
    this.load(
      forkJoin({
        departments: this.api.listMaster('departments'),
      }).pipe(
        tap((lookups) => {
          this.departments.set(lookups.departments);
        }),
      ),
    );
  }

  protected resetEditor(row?: Designation) {
    this.form.reset(row ?? { name: '', departmentId: '', level: 1 });
  }

  protected save() {
    if (!validateEmployeeForm(this.form, this.error)) return;
    this.persist(this.form.getRawValue());
  }
}
