import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CreditNotesComponent } from './credit-notes/credit-notes.component';
import { CustomersComponent } from './customers/customers.component';
import { QuotationsComponent } from './quotations/quotations.component';
import { SalesInvoicePrintComponent } from './sales-invoices/sales-invoice-print/sales-invoice-print.component';
import { SalesInvoicesComponent } from './sales-invoices/sales-invoices.component';
import { SalesOrdersComponent } from './sales-orders/sales-orders.component';
import { SalesReturnsComponent } from './sales-returns/sales-returns.component';
import { SalesRoutingModule } from './sales-routing.module';

@NgModule({
  declarations: [
    QuotationsComponent,
    SalesOrdersComponent,
    SalesInvoicesComponent,
    SalesInvoicePrintComponent,
    SalesReturnsComponent,
    CreditNotesComponent,
    CustomersComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    SalesRoutingModule,
  ],
})
export class SalesModule {}
