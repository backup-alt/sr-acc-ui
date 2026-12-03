import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { DeliveryChallansComponent } from './delivery-challans/delivery-challans.component';
import { OthersRoutingModule } from './others-routing.module';
import { StocksComponent } from './stocks/stocks.component';
import { WorkOrdersComponent } from './work-orders/work-orders.component';

@NgModule({
  declarations: [WorkOrdersComponent, DeliveryChallansComponent, StocksComponent],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    OthersRoutingModule,
  ],
})
export class OthersModule {}
