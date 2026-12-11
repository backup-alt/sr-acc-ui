import { Component, computed, input } from '@angular/core';
import type { SalarySlip } from '../../../interface/payroll';
import { amountToIndianWords } from '../../../utils/number-to-words';
import { money } from './payroll-page';

@Component({
  selector: 'app-payroll-slip-detail',
  standalone: false,
  templateUrl: './slip-detail.component.html',
  styleUrl: './slip-detail.component.scss',
})
export class SlipDetailComponent {
  readonly slip = input.required<SalarySlip>();
  readonly showAttendance = input(true);
  protected readonly money = money;
  protected readonly earnings = computed(() =>
    this.slip().lines.filter((line) => line.kind === 'earning'),
  );
  protected readonly deductions = computed(() =>
    this.slip().lines.filter((line) => line.kind !== 'earning'),
  );
  protected readonly netInWords = computed(() => {
    const net = this.slip().netMinor;
    return (net < 0 ? 'Minus ' : '') + amountToIndianWords(Math.abs(net) / 100);
  });
  protected readonly attendance = computed(() => {
    const info = this.slip().attendance;
    return [
      { label: 'Scheduled workdays', count: info.scheduled },
      { label: 'Before joining', count: info.beforeJoining },
      ...(info.outsideEmployment
        ? [{ label: 'Outside employment', count: info.outsideEmployment }]
        : []),
      { label: 'Present on time', count: info.present },
      { label: 'Late', count: info.late },
      { label: 'Absent', count: info.absent },
      { label: 'Paid leave', count: info.paidLeave },
      { label: 'Unpaid leave', count: info.unpaidLeave },
    ];
  });
}
