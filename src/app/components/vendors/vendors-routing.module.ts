import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { VendorsComponent } from './vendors.component';

const routes: Routes = [
  {
    path: 'list',
    title: 'List Vendors | Vendor | SR Resins',
    component: VendorsComponent,
    data: { mode: 'list' },
  },
  {
    path: 'create',
    title: 'Create Vendor | Vendor | SR Resins',
    component: VendorsComponent,
    data: { mode: 'create' },
  },
  { path: '', redirectTo: 'list', pathMatch: 'full' },
  { path: '**', redirectTo: 'list' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class VendorsRoutingModule {}
