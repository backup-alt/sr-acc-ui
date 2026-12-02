import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { requireSession } from './guards/session.guard';

const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in | SR Resins',
    loadChildren: () => import('./components/login/login.module').then((m) => m.LoginModule),
  },
  {
    path: 'sales',
    canActivate: [requireSession],
    loadChildren: () => import('./components/sales/sales.module').then((m) => m.SalesModule),
  },
  { path: '', redirectTo: 'sales/quotations', pathMatch: 'full' },
  { path: '**', redirectTo: 'sales/quotations' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { scrollPositionRestoration: 'top' })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
