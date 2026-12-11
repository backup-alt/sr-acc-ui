import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorTotalComponent, RecordEditorDirective } from './editor-ui';
import { ConfirmDialogComponent } from './confirm-dialog/confirm-dialog.component';
import {
  PageHeaderComponent,
  StatCardComponent,
  FilterTabsComponent,
  DataTableComponent,
  StatusBadgeComponent,
  RowActionsComponent,
  EmptyStateComponent,
} from './list-ui';
import { ListSortComponent } from './list-sort';
import { LineItemsEditorComponent } from './line-items-editor/line-items-editor.component';
import { ManagementScopeDirective } from './management-scope.directive';
import { PurchaseScopeDirective } from './purchase-scope.directive';
import { SalesScopeDirective } from './sales-scope.directive';
import { StockTransferModalComponent } from './stock-transfer-modal/stock-transfer-modal.component';
import { DatePickerComponent } from './date-picker/date-picker.component';
import { UiSelectComponent } from './ui-select/ui-select.component';

@NgModule({
  declarations: [
    DatePickerComponent,
    UiSelectComponent,
    ConfirmDialogComponent,
    LineItemsEditorComponent,
    ListSortComponent,
    StockTransferModalComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    SalesScopeDirective,
    PurchaseScopeDirective,
    ManagementScopeDirective,
    PageHeaderComponent,
    StatCardComponent,
    FilterTabsComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RowActionsComponent,
    EmptyStateComponent,
    RecordEditorDirective,
    EditorTotalComponent,
  ],
  exports: [
    DatePickerComponent,
    UiSelectComponent,
    ListSortComponent,
    ConfirmDialogComponent,
    LineItemsEditorComponent,
    StockTransferModalComponent,
    SalesScopeDirective,
    PurchaseScopeDirective,
    ManagementScopeDirective,
    PageHeaderComponent,
    StatCardComponent,
    FilterTabsComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RowActionsComponent,
    EmptyStateComponent,
    RecordEditorDirective,
    EditorTotalComponent,
  ],
})
export class SharedModule {}
