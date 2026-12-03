import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { DeliveryChallansComponent } from './delivery-challans/delivery-challans.component';
import { StocksComponent } from './stocks/stocks.component';
import { WorkOrdersComponent } from './work-orders/work-orders.component';

const routes: Routes = [
  { path: 'work-orders', title: 'Work Order | Others | SR Resins', component: WorkOrdersComponent },
  {
    path: 'delivery-challans',
    title: 'Delivery Challan | Others | SR Resins',
    component: DeliveryChallansComponent,
  },
  { path: 'stocks', title: 'Stocks | Others | SR Resins', component: StocksComponent },
  { path: '', redirectTo: 'work-orders', pathMatch: 'full' },
  { path: '**', redirectTo: 'work-orders' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OthersRoutingModule {}
