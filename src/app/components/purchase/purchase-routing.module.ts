import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { DebitNotesComponent } from './debit-notes/debit-notes.component';
import { PurchaseInvoicesComponent } from './purchase-invoices/purchase-invoices.component';
import { PurchaseOrdersComponent } from './purchase-orders/purchase-orders.component';
import { PurchaseReturnsComponent } from './purchase-returns/purchase-returns.component';
import { VendorsComponent } from './vendors/vendors.component';

const routes: Routes = [
  { path: 'orders', title: 'Purchase Order | Purchase | SR Resins', component: PurchaseOrdersComponent },
  { path: 'invoices', title: 'Purchase Invoice | Purchase | SR Resins', component: PurchaseInvoicesComponent },
  { path: 'returns', title: 'Purchase Return | Purchase | SR Resins', component: PurchaseReturnsComponent },
  { path: 'debit-notes', title: 'Debit Note | Purchase | SR Resins', component: DebitNotesComponent },
  { path: 'vendors', title: 'Vendors | Purchase | SR Resins', component: VendorsComponent },
  { path: '', redirectTo: 'orders', pathMatch: 'full' },
  { path: '**', redirectTo: 'orders' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PurchaseRoutingModule {}
