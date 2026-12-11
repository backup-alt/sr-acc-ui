import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { accessError } from '../../services/access-api.service';
import { SessionService } from '../../services/session.service';

// Only these internal workspace paths can be resumed after sign-in.
export function postLoginDestination(next: string | null): string {
  return next &&
    /^\/((customers|vendors|sales|others|purchase|payments|employees|payroll|manufacturing|finished-goods)(\/[a-z-]+)*|qr\/[A-Za-z0-9_-]+)\/?(?=[?#]|$)/.test(
      next,
    )
    ? next
    : '/sales/quotations';
}

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly pending = signal(false);
  protected readonly error = signal('');
  protected readonly form = inject(FormBuilder).nonNullable.group({
    identifier: ['', [Validators.required, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.maxLength(128)]],
  });

  protected signIn() {
    if (this.form.invalid || this.pending()) return;
    this.error.set('');
    this.pending.set(true);
    this.session
      .login(this.form.getRawValue())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: () => {
          const next = this.route.snapshot.queryParamMap.get('next');
          const destination = next ? postLoginDestination(next) : this.session.workspaceHome();
          void this.router.navigateByUrl(destination);
        },
        error: (error: unknown) =>
          this.error.set(
            error instanceof HttpErrorResponse && error.status === 401
              ? 'Check your email or mobile number and password.'
              : accessError(error),
          ),
      });
  }
}
