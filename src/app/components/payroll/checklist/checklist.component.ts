import { Component, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import type { ChecklistIssue, PayrollChecklist } from '../../../interface/payroll';
import { currentMonth, PayrollPage } from '../shared/payroll-page';

@Component({
  selector: 'app-payroll-checklist',
  standalone: false,
  templateUrl: './checklist.component.html',
  styleUrl: './checklist.component.scss',
})
export class ChecklistComponent extends PayrollPage {
  protected readonly latestMonth = currentMonth;
  protected readonly result = signal<PayrollChecklist | null>(null);
  protected readonly form = new FormGroup({
    month: new FormControl(currentMonth(), { nonNullable: true, validators: Validators.required }),
  });

  ngOnInit() {
    this.form.controls.month.setValue(this.payPeriod.month());
    this.refresh(this.form.controls.month.value);
  }

  protected check() {
    if (this.loading() || !this.valid(this.form)) return;
    this.refresh(this.form.controls.month.value);
  }

  private refresh(month: string) {
    this.selectPayMonth(month);
    this.result.set(null);
    this.read(this.api.checklist(month), (result) => this.result.set(result));
  }

  protected canFixAttendance(issue: ChecklistIssue) {
    return (
      issue.kind === 'attendance' &&
      !!issue.employeeId &&
      this.session.can('employees:read') &&
      this.session.can('employees:write')
    );
  }

  protected action(issue: ChecklistIssue, month: string) {
    const employee = { employeeId: issue.employeeId, search: issue.employeeCode, month };
    switch (issue.kind) {
      case 'assignment':
        return {
          label: 'Salary assignments',
          route: '/payroll/salary-structures',
          query: { ...employee, tab: 'assignments' },
        };
      case 'shift':
        return this.session.can('employees:read')
          ? { label: 'Employee directory', route: '/employees/directory', query: employee }
          : null;
      case 'leave':
        return this.session.can('employees:read')
          ? {
              label: 'Pending leave',
              route: '/employees/leave',
              query: { ...employee, status: 'pending' },
            }
          : null;
      case 'attendance':
      case 'conflict':
        return this.session.can('employees:read')
          ? { label: 'Attendance', route: '/employees/attendance', query: employee }
          : null;
      case 'deductions':
        return {
          label: 'Deductions',
          route: '/payroll/processing',
          query: { ...employee, view: 'deductions' },
        };
      case 'period':
        return issue.relatedMonth
          ? {
              label: 'Open payroll for ' + issue.relatedMonth,
              route: '/payroll/processing',
              query: { month: issue.relatedMonth },
            }
          : null;
    }
  }
}
