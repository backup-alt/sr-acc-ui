import { Component } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import type { Shift } from '../../../interface/employees';
import { WORKDAYS } from '../../../interface/employees';
import { MasterEditor } from '../shared/master-editor';

import { validateEmployeeForm } from '../shared/employee-editor.component';

@Component({
  selector: 'app-employee-shifts',
  standalone: false,
  templateUrl: './shifts.component.html',
  styleUrl: './shifts.component.scss',
})
export class ShiftsComponent extends MasterEditor<'shifts'> {
  protected readonly resource = 'shifts' as const;
  protected readonly form = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(30)],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    startTime: new FormControl('09:00', { nonNullable: true, validators: Validators.required }),
    endTime: new FormControl('18:00', { nonNullable: true, validators: Validators.required }),
    graceMinutes: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(180)],
    }),
    workdays: new FormControl<number[]>([1, 2, 3, 4, 5], {
      nonNullable: true,
      validators: Validators.required,
    }),
  });

  protected filterKey(row: Shift) {
    return row.workdays.includes(0) || row.workdays.includes(6) ? 'weekend' : 'weekdays';
  }

  protected filterChoices() {
    return [
      { key: 'weekdays', label: 'Weekdays only' },
      { key: 'weekend', label: 'Includes weekends' },
    ];
  }

  ngOnInit() {
    this.load();
  }

  protected resetEditor(row?: Shift) {
    this.form.reset(
      row ?? {
        code: '',
        name: '',
        startTime: '09:00',
        endTime: '18:00',
        graceMinutes: 0,
        workdays: [1, 2, 3, 4, 5],
      },
    );
  }

  protected save() {
    if (!validateEmployeeForm(this.form, this.error)) return;
    this.persist(this.form.getRawValue());
  }

  protected readonly workdays = WORKDAYS;

  protected setWorkday(day: number, selected: boolean) {
    const control = this.form.controls.workdays;
    const previous = control.value.filter((value) => value !== day);
    control.setValue(selected ? [...previous, day].sort((a, b) => a - b) : previous);
  }

  protected workweekLabel(days: number[]) {
    return days.map((day) => this.workdays[day]).join(', ');
  }
}
