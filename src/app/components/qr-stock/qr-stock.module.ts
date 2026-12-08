import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { QrStockRoutingModule } from './qr-stock-routing.module';
import { QrStockComponent } from './qr-stock.component';

@NgModule({
  declarations: [QrStockComponent],
  imports: [CommonModule, FormsModule, RouterModule, QrStockRoutingModule],
})
export class QrStockModule {}
