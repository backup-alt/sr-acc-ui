import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { UiSelectComponent } from './ui-select/ui-select.component';

@NgModule({
  declarations: [UiSelectComponent],
  imports: [CommonModule],
  exports: [UiSelectComponent],
})
export class SharedModule {}
