import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CustomersComponent } from './customers.component';

const routes: Routes = [
  {
    path: 'list',
    title: 'List Customers | Customer | SR Resins',
    component: CustomersComponent,
    data: { mode: 'list' },
  },
  {
    path: 'create',
    title: 'Create Customer | Customer | SR Resins',
    component: CustomersComponent,
    data: { mode: 'create' },
  },
  { path: '', redirectTo: 'list', pathMatch: 'full' },
  { path: '**', redirectTo: 'list' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CustomersRoutingModule {}
