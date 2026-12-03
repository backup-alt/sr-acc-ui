import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { DebitNotesComponent } from './debit-notes/debit-notes.component';
import { PurchaseInvoicesComponent } from './purchase-invoices/purchase-invoices.component';
import { PurchaseOrdersComponent } from './purchase-orders/purchase-orders.component';
import { PurchaseReturnsComponent } from './purchase-returns/purchase-returns.component';
import { PurchaseRoutingModule } from './purchase-routing.module';
import { VendorsComponent } from './vendors/vendors.component';

@NgModule({
  declarations: [
    PurchaseOrdersComponent,
    PurchaseInvoicesComponent,
    PurchaseReturnsComponent,
    DebitNotesComponent,
    VendorsComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    PurchaseRoutingModule,
  ],
})
export class PurchaseModule {}
