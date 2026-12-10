import { NgModule } from '@angular/core';
import { RouterModule, type Routes } from '@angular/router';
import { DirectoryComponent } from './directory/directory.component';
import { DepartmentsComponent } from './departments/departments.component';
import { DesignationsComponent } from './designations/designations.component';
import { ShiftsComponent } from './shifts/shifts.component';
import { AttendanceComponent } from './attendance/attendance.component';
import { LeaveComponent } from './leave/leave.component';

const routes: Routes = [
  { path: 'directory', title: 'Employee directory | SR Resins', component: DirectoryComponent },
  { path: 'departments', title: 'Departments | SR Resins', component: DepartmentsComponent },
  { path: 'designations', title: 'Designations | SR Resins', component: DesignationsComponent },
  { path: 'shifts', title: 'Shifts | SR Resins', component: ShiftsComponent },
  { path: 'attendance', title: 'Attendance | SR Resins', component: AttendanceComponent },
  { path: 'leave', title: 'Leave | SR Resins', component: LeaveComponent },
  { path: '', redirectTo: 'directory', pathMatch: 'full' },
  { path: '**', redirectTo: 'directory' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class EmployeesRoutingModule {}
