import { DestroyRef, Directive, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, Validators, type AbstractControl } from '@angular/forms';
import { finalize, type Observable } from 'rxjs';
import { PayrollPeriodService } from '../../../services/payroll/payroll-period.service';
import { PayrollApiService } from '../../../services/payroll/payroll-api.service';
import { SessionService } from '../../../services/session.service';
import { accessError } from '../../../services/access-api.service';
import { formatMoney } from '../../../utils/format';
import { validateEmployeeForm } from '../../employees/shared/employee-editor.component';

export const money = (minor: number) => formatMoney(minor / 100);
export const minorUnits = (amount: number) => Math.round(amount * 100);
export { currentMonth } from '../../../services/payroll/payroll-period.service';
export const statusLabel = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');

export function amountControl(amountMinor = 0) {
  return new FormControl(amountMinor / 100, {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.min(0.01),
      Validators.max(1_000_000_000),
      Validators.pattern(/^\d+(\.\d{1,2})?$/),
    ],
  });
}

@Directive()
export abstract class PayrollPage {
  protected readonly api = inject(PayrollApiService);
  protected readonly payPeriod = inject(PayrollPeriodService);
  private readonly payrollRoute = inject(ActivatedRoute);
  private readonly payrollRouter = inject(Router);
  protected readonly session = inject(SessionService);
  protected readonly destroy = inject(DestroyRef);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly money = money;
  protected readonly statusLabel = statusLabel;

  constructor() {
    this.payrollRoute.queryParamMap
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((params) => this.payPeriod.select(params.get('month')));
  }

  protected selectPayMonth(month: string) {
    if (
      this.payPeriod.select(month) &&
      this.payrollRoute.snapshot.queryParamMap.get('month') !== month
    ) {
      void this.payrollRouter.navigate([], {
        relativeTo: this.payrollRoute,
        queryParams: { month },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  protected read<T>(request: Observable<T>, receive: (value: T) => void) {
    this.loading.set(true);
    this.error.set('');
    request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: receive,
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }

  protected write<T>(request: Observable<T>, receive: (value: T) => void) {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: receive,
        error: (error: unknown) => this.error.set(accessError(error)),
      });
  }

  protected valid(form: AbstractControl) {
    return validateEmployeeForm(form, this.error);
  }
}
