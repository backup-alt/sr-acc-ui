import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ManufacturingScopeDirective } from '../../shared/manufacturing-scope.directive';
import { SharedModule } from '../../shared/shared.module';
import { BillOfMaterialsComponent } from './bill-of-materials/bill-of-materials.component';
import { ManufacturingRoutingModule } from './manufacturing-routing.module';
import { MaterialIssuesComponent } from './material-issues/material-issues.component';
import { ProductionOrdersComponent } from './production-orders/production-orders.component';
import { ProductionReceiptsComponent } from './production-receipts/production-receipts.component';
import { WastageScrapComponent } from './wastage-scrap/wastage-scrap.component';
import { WorkInProgressComponent } from './work-in-progress/work-in-progress.component';

@NgModule({
  declarations: [
    BillOfMaterialsComponent,
    ProductionOrdersComponent,
    MaterialIssuesComponent,
    WorkInProgressComponent,
    ProductionReceiptsComponent,
    WastageScrapComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    ManufacturingRoutingModule,
    ManufacturingScopeDirective,
  ],
})
export class ManufacturingModule {}
