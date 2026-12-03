import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogComponent } from './confirm-dialog/confirm-dialog.component';
import { LineItemsEditorComponent } from './line-items-editor/line-items-editor.component';
import { PurchaseScopeDirective } from './purchase-scope.directive';
import { SalesScopeDirective } from './sales-scope.directive';
import { UiSelectComponent } from './ui-select/ui-select.component';

@NgModule({
  declarations: [UiSelectComponent, ConfirmDialogComponent, LineItemsEditorComponent],
  imports: [CommonModule, FormsModule, SalesScopeDirective, PurchaseScopeDirective],
  exports: [
    UiSelectComponent,
    ConfirmDialogComponent,
    LineItemsEditorComponent,
    SalesScopeDirective,
    PurchaseScopeDirective,
  ],
})
export class SharedModule {}
