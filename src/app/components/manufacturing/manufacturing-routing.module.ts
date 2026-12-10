import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { BillOfMaterialsComponent } from './bill-of-materials/bill-of-materials.component';
import { MaterialIssuesComponent } from './material-issues/material-issues.component';
import { ProductionOrdersComponent } from './production-orders/production-orders.component';
import { ProductionReceiptsComponent } from './production-receipts/production-receipts.component';
import { WastageScrapComponent } from './wastage-scrap/wastage-scrap.component';
import { WorkInProgressComponent } from './work-in-progress/work-in-progress.component';

const routes: Routes = [
  {
    path: 'bill-of-materials',
    title: 'Bill of Materials | Manufacturing | SR Resins',
    component: BillOfMaterialsComponent,
  },
  {
    path: 'production-orders',
    title: 'Production Orders | Manufacturing | SR Resins',
    component: ProductionOrdersComponent,
  },
  {
    path: 'material-issues',
    title: 'Material Issues | Manufacturing | SR Resins',
    component: MaterialIssuesComponent,
  },
  {
    path: 'work-in-progress',
    title: 'Work in Progress | Manufacturing | SR Resins',
    component: WorkInProgressComponent,
  },
  {
    path: 'production-receipts',
    title: 'Production Receipts | Manufacturing | SR Resins',
    component: ProductionReceiptsComponent,
  },
  {
    path: 'wastage-scrap',
    title: 'Wastage & Scrap | Manufacturing | SR Resins',
    component: WastageScrapComponent,
  },
  { path: '', redirectTo: 'production-orders', pathMatch: 'full' },
  { path: '**', redirectTo: 'production-orders' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ManufacturingRoutingModule {}
