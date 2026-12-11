import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { DeliveryChallansComponent } from './delivery-challans/delivery-challans.component';
import { StocksComponent } from './stocks/stocks.component';
import { WastageScrapComponent } from './wastage-scrap/wastage-scrap.component';
import { WorkOrdersComponent } from './work-orders/work-orders.component';
import { WorkflowComponent } from './workflow/workflow.component';

const routes: Routes = [
  { path: 'work-orders', title: 'Work Order | Others | SR Resins', component: WorkOrdersComponent },
  {
    path: 'delivery-challans',
    title: 'Delivery Challan | Others | SR Resins',
    component: DeliveryChallansComponent,
  },
  { path: 'stocks', title: 'Stocks | Others | SR Resins', component: StocksComponent },
  {
    path: 'wastage-scrap',
    title: 'Wastage & Scrap | Operations | SR Resins',
    component: WastageScrapComponent,
  },
  {
    path: 'workflow',
    title: 'Workflow | Operations | SR Resins',
    component: WorkflowComponent,
  },
  {
    path: 'workflow/:batchNumber',
    title: 'Workflow | Operations | SR Resins',
    component: WorkflowComponent,
  },
  { path: '', redirectTo: 'work-orders', pathMatch: 'full' },
  { path: '**', redirectTo: 'work-orders' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OthersRoutingModule {}
