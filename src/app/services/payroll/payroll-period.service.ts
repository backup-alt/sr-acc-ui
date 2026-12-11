import { computed, Injectable, signal } from '@angular/core';
import { workforceTodayIso } from '../../utils/format';

export const currentMonth = () => workforceTodayIso().slice(0, 7);
export const isPayMonth = (value: string | null | undefined): value is string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

@Injectable({ providedIn: 'root' })
export class PayrollPeriodService {
  private readonly selected = signal<string | null>(null);
  readonly chosen = this.selected.asReadonly();
  readonly month = computed(() => this.selected() ?? currentMonth());

  select(value: string | null | undefined): boolean {
    if (!isPayMonth(value)) return false;
    this.selected.set(value);
    return true;
  }
}
