import { Component, NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { requireSession } from './guards/session.guard';

@Component({
  standalone: true,
  template: `
    <main class="access-page">
      <section class="panel access-card">
        <h1>Access denied</h1>
        <p class="muted">
          Your role does not have access to this page. Contact your administrator.
        </p>
      </section>
    </main>
  `,
})
class AccessDeniedComponent {}

const routes: Routes = [
  { path: 'access-denied', title: 'Access denied | SR Resins', component: AccessDeniedComponent },
  {
    path: 'login',
    title: 'Sign in | SR Resins',
    loadChildren: () => import('./components/login/login.module').then((m) => m.LoginModule),
  },
  {
    path: 'customers',
    canActivate: [requireSession],
    data: { scope: 'sales:read' },
    loadChildren: () =>
      import('./components/customers/customers.module').then((m) => m.CustomersModule),
  },
  {
    path: 'vendors',
    canActivate: [requireSession],
    data: { scope: 'purchase:read' },
    loadChildren: () => import('./components/vendors/vendors.module').then((m) => m.VendorsModule),
  },
  {
    path: 'sales',
    canActivate: [requireSession],
    data: { scope: 'sales:read' },
    loadChildren: () => import('./components/sales/sales.module').then((m) => m.SalesModule),
  },
  {
    path: 'purchase',
    canActivate: [requireSession],
    data: { scope: 'purchase:read' },
    loadChildren: () =>
      import('./components/purchase/purchase.module').then((m) => m.PurchaseModule),
  },
  {
    path: 'others',
    canActivate: [requireSession],
    data: { anyScope: ['sales:read', 'manufacturing:read'] },
    loadChildren: () => import('./components/others/others.module').then((m) => m.OthersModule),
  },
  {
    path: 'payments',
    canActivate: [requireSession],
    data: { anyScope: ['sales:read', 'purchase:read'] },
    loadChildren: () => import('./components/payments/payments.module').then((m) => m.PaymentsModule),
  },
  {
    path: 'manufacturing',
    canActivate: [requireSession],
    data: { scope: 'manufacturing:read' },
    loadChildren: () =>
      import('./components/manufacturing/manufacturing.module').then((m) => m.ManufacturingModule),
  },
  {
    path: 'finished-goods',
    canActivate: [requireSession],
    data: { scope: 'finished_goods:read' },
    loadChildren: () =>
      import('./components/finished-goods/finished-goods.module').then((m) => m.FinishedGoodsModule),
  },
  {
    path: 'employees',
    canActivate: [requireSession],
    data: { scope: 'employees:read' },
    loadChildren: () => import('./components/employees/employees.module').then((m) => m.EmployeesModule),
  },
  {
    path: 'payroll',
    canActivate: [requireSession],
    data: { scope: 'payroll:read' },
    loadChildren: () => import('./components/payroll/payroll.module').then((m) => m.PayrollModule),
  },
  {
    path: 'qr',
    title: 'Live Stock QR | SR Resins',
    loadChildren: () => import('./components/qr-stock/qr-stock.module').then((m) => m.QrStockModule),
  },
  { path: '', redirectTo: 'sales/quotations', pathMatch: 'full' },
  { path: '**', redirectTo: 'sales/quotations' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { scrollPositionRestoration: 'top' })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
