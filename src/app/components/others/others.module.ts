import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ManufacturingScopeDirective } from '../../shared/manufacturing-scope.directive';
import { SharedModule } from '../../shared/shared.module';
import { DeliveryChallansComponent } from './delivery-challans/delivery-challans.component';
import { OthersRoutingModule } from './others-routing.module';
import { BatchQrModalComponent } from './stocks/batch-qr-modal/batch-qr-modal.component';
import { StocksComponent } from './stocks/stocks.component';
import { WastageScrapComponent } from './wastage-scrap/wastage-scrap.component';
import { WorkOrdersComponent } from './work-orders/work-orders.component';
import { WorkflowComponent } from './workflow/workflow.component';

@NgModule({
  declarations: [
    WorkOrdersComponent,
    DeliveryChallansComponent,
    StocksComponent,
    BatchQrModalComponent,
    WastageScrapComponent,
    WorkflowComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    OthersRoutingModule,
    ManufacturingScopeDirective,
  ],
})
export class OthersModule {}
