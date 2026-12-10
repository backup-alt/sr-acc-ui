import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PackagingComponent } from './packaging/packaging.component';
import { ProductCatalogueComponent } from './product-catalogue/product-catalogue.component';
import { ProductCostingComponent } from './product-costing/product-costing.component';
import { QualityControlComponent } from './quality-control/quality-control.component';
import { FinishedGoodsStockComponent } from './stock/finished-goods-stock.component';

const routes: Routes = [
  {
    path: 'product-catalogue',
    title: 'Product Catalogue | Finished Goods | SR Resins',
    component: ProductCatalogueComponent,
  },
  {
    path: 'stock',
    title: 'Finished Goods Stock | Finished Goods | SR Resins',
    component: FinishedGoodsStockComponent,
  },
  {
    path: 'quality-control',
    title: 'Quality Control | Finished Goods | SR Resins',
    component: QualityControlComponent,
  },
  {
    path: 'product-costing',
    title: 'Product Costing | Finished Goods | SR Resins',
    component: ProductCostingComponent,
  },
  {
    path: 'packaging',
    title: 'Packaging | Finished Goods | SR Resins',
    component: PackagingComponent,
  },
  { path: '', redirectTo: 'product-catalogue', pathMatch: 'full' },
  { path: '**', redirectTo: 'product-catalogue' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class FinishedGoodsRoutingModule {}
