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

  can(scope: string) {
    return this.user()?.role.scopes.includes(scope) ?? false;
  }
}
