import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, tap } from 'rxjs';
import { SessionService } from '../services/session.service';

export const requireSession: CanActivateFn = (route, state) => {
  const session = inject(SessionService);
  const router = inject(Router);
  const login = router.createUrlTree(['/login'], { queryParams: { next: state.url } });
  const allowed = () => {
    const scope = route.data['scope'] as string | undefined;
    const anyScope = route.data['anyScope'] as readonly string[] | undefined;
    const okSingle = !scope || session.can(scope);
    const okAny = !anyScope?.length || anyScope.some((s) => session.can(s));
    return okSingle && okAny ? true : router.createUrlTree(['/access-denied']);
  };

  return session.user()
    ? allowed()
    : session.load().pipe(
        map(allowed),
        catchError(() => of(login)),
      );
};

export const expiredSession: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        if (
          request.url.startsWith('/api/') &&
          error instanceof HttpErrorResponse &&
          error.status === 401 &&
          session.user()
        ) {
          session.clear();
          void router.navigate(['/login'], { queryParams: { next: router.url } });
        }
      },
    }),
  );
};
