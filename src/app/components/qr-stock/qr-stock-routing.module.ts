import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { QrStockComponent } from './qr-stock.component';

const routes: Routes = [{ path: ':id', component: QrStockComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class QrStockRoutingModule {}
