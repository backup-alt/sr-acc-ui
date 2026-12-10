import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FinishedGoodsScopeDirective } from '../../shared/finished-goods-scope.directive';
import { SharedModule } from '../../shared/shared.module';
import { FinishedGoodsRoutingModule } from './finished-goods-routing.module';
import { PackagingComponent } from './packaging/packaging.component';
import { ProductCatalogueComponent } from './product-catalogue/product-catalogue.component';
import { ProductCostingComponent } from './product-costing/product-costing.component';
import { QualityControlComponent } from './quality-control/quality-control.component';
import { FinishedGoodsStockComponent } from './stock/finished-goods-stock.component';

@NgModule({
  declarations: [
    ProductCatalogueComponent,
    FinishedGoodsStockComponent,
    QualityControlComponent,
    ProductCostingComponent,
    PackagingComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    FinishedGoodsScopeDirective,
    FinishedGoodsRoutingModule,
  ],
})
export class FinishedGoodsModule {}
