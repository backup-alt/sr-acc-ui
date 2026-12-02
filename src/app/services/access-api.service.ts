import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EMPTY, expand, reduce } from 'rxjs';
import type { Page, RecordStatus, Role, RoleInput, User, UserInput } from '../interface/access';

@Injectable({ providedIn: 'root' })
export class AccessApiService {
  private readonly http = inject(HttpClient);

  users(page = 1, status: RecordStatus = 'A', limit = 12) {
    return this.http.get<Page<User>>('/api/user', { params: { page, s: status, limit } });
  }

  roles(page = 1, status: RecordStatus = 'A', limit = 12) {
    return this.http.get<Page<Role>>('/api/role', { params: { page, s: status, limit } });
  }

  activeRoles() {
    return this.roles(1, 'A', 100).pipe(
      expand(({ page, totalPages }) => (page < totalPages ? this.roles(page + 1, 'A', 100) : EMPTY)),
      reduce((roles, response) => roles.concat(response.data), [] as Role[]),
    );
  }

  scopes() {
    return this.http.get<Record<string, Record<string, string>>>('/api/role/scopes');
  }

  createUser(input: UserInput) {
    return this.http.post<User>('/api/user', input);
  }

  updateUser(id: string, input: Partial<UserInput>) {
    return this.http.put<User>(`/api/user/${id}`, input);
  }

  deactivateUser(id: string) {
    return this.http.delete<User>(`/api/user/${id}`);
  }

  saveRole(input: RoleInput, id?: string) {
    return id ? this.http.put<Role>(`/api/role/${id}`, input) : this.http.post<Role>('/api/role', input);
  }

  deactivateRole(id: string) {
    return this.http.delete<Role>(`/api/role/${id}`);
  }
}

export function accessError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0 || error.status >= 500) return 'The server is unavailable. Try again.';
    if (error.status === 401) return 'Your session has expired. Sign in again.';
    const message: unknown = error.error?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && message.every((entry) => typeof entry === 'string')) {
      return message.join(' ');
    }
  }
  return 'The request could not be completed. Try again.';
}
