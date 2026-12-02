import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CreditNotesComponent } from './credit-notes/credit-notes.component';
import { CustomersComponent } from './customers/customers.component';
import { DeliveryChallansComponent } from './delivery-challans/delivery-challans.component';
import { QuotationsComponent } from './quotations/quotations.component';
import { SalesInvoicesComponent } from './sales-invoices/sales-invoices.component';
import { SalesOrdersComponent } from './sales-orders/sales-orders.component';
import { SalesReturnsComponent } from './sales-returns/sales-returns.component';
import { WorkOrdersComponent } from './work-orders/work-orders.component';

const routes: Routes = [
  { path: 'quotations', title: 'Quotation | Sales | SR Resins', component: QuotationsComponent },
  { path: 'orders', title: 'Sales Order | Sales | SR Resins', component: SalesOrdersComponent },
  { path: 'work-orders', title: 'Work Order | Sales | SR Resins', component: WorkOrdersComponent },
  {
    path: 'delivery-challans',
    title: 'Delivery Challan | Sales | SR Resins',
    component: DeliveryChallansComponent,
  },
  { path: 'invoices', title: 'Sales Invoice | Sales | SR Resins', component: SalesInvoicesComponent },
  { path: 'returns', title: 'Sales Return | Sales | SR Resins', component: SalesReturnsComponent },
  { path: 'credit-notes', title: 'Credit Note | Sales | SR Resins', component: CreditNotesComponent },
  { path: 'customers', title: 'Customers | Sales | SR Resins', component: CustomersComponent },
  { path: '', redirectTo: 'quotations', pathMatch: 'full' },
  { path: '**', redirectTo: 'quotations' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SalesRoutingModule {}
