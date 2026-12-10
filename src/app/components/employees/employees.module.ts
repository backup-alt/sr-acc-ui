import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '../../shared/shared.module';
import { EmployeesRoutingModule } from './employees-routing.module';
import { DirectoryComponent } from './directory/directory.component';
import { DepartmentsComponent } from './departments/departments.component';
import { DesignationsComponent } from './designations/designations.component';
import { ShiftsComponent } from './shifts/shifts.component';
import { AttendanceComponent } from './attendance/attendance.component';
import { EmployeeEditorComponent } from './shared/employee-editor.component';
import { LeaveComponent } from './leave/leave.component';

@NgModule({
  imports: [CommonModule, FormsModule, ReactiveFormsModule, SharedModule, EmployeesRoutingModule],
  declarations: [
    DirectoryComponent,
    DepartmentsComponent,
    DesignationsComponent,
    ShiftsComponent,
    AttendanceComponent,
    LeaveComponent,
    EmployeeEditorComponent,
  ],
})
export class EmployeesModule {}
