import { NgModule } from '@angular/core';
import { SharedModule } from '../../../shared/shared.module';
import { EmployeeEditorComponent } from './employee-editor.component';

@NgModule({
  imports: [SharedModule],
  declarations: [EmployeeEditorComponent],
  exports: [EmployeeEditorComponent],
})
export class WorkforceUiModule {}
