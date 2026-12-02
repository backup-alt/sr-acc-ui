import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CreditNotesComponent } from './credit-notes/credit-notes.component';
import { CustomersComponent } from './customers/customers.component';
import { DeliveryChallansComponent } from './delivery-challans/delivery-challans.component';
import { QuotationsComponent } from './quotations/quotations.component';
import { SalesInvoicesComponent } from './sales-invoices/sales-invoices.component';
import { SalesOrdersComponent } from './sales-orders/sales-orders.component';
import { SalesReturnsComponent } from './sales-returns/sales-returns.component';
import { SalesRoutingModule } from './sales-routing.module';
import { ConfirmDialogComponent } from './shared/confirm-dialog/confirm-dialog.component';
import { LineItemsEditorComponent } from './shared/line-items-editor/line-items-editor.component';
import { WorkOrdersComponent } from './work-orders/work-orders.component';

@NgModule({
  declarations: [
    ConfirmDialogComponent,
    LineItemsEditorComponent,
    QuotationsComponent,
    SalesOrdersComponent,
    WorkOrdersComponent,
    DeliveryChallansComponent,
    SalesInvoicesComponent,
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
