import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';
import type { SessionUser } from '../interface/access';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly account = signal<SessionUser | null>(null);
  readonly user = this.account.asReadonly();

  load() {
    return this.http.get<SessionUser>('/api/user/profile').pipe(tap((user) => this.account.set(user)));
  }

  login(input: { identifier: string; password: string }) {
    return this.http
      .post<{ user: SessionUser }>('/api/auth/password/login', input)
      .pipe(tap(({ user }) => this.account.set(user)));
  }

  logout() {
    return this.http.post('/api/security/logout', {}).pipe(tap(() => this.clear()));
  }

  clear() {
    this.account.set(null);
  }

  workspaceHome() {
    if (this.can('sales:read')) return '/sales/quotations';
    if (this.can('purchase:read')) return '/purchase/orders';
    if (this.can('manufacturing:read')) return '/manufacturing/production-orders';
    if (this.can('finished_goods:read')) return '/finished-goods/product-catalogue';
    if (this.can('employees:read')) return '/employees/directory';
    if (this.can('payroll:read')) return '/payroll/salary-structures';
    return '/sales/quotations';
  }

  can(scope: string) {
    return this.user()?.role.scopes.includes(scope) ?? false;
  }
}
