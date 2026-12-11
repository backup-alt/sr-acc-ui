import { inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterModule, type Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { WorkforceUiModule } from '../employees/shared/workforce-ui.module';
import { ChecklistComponent } from './checklist/checklist.component';
import { BulkEmployeesComponent } from './shared/bulk-employees.component';
import { DeductionsComponent } from './deductions/deductions.component';
import { LoansComponent } from './loans/loans.component';
import { ProcessingComponent } from './processing/processing.component';
import { SalaryPaymentsComponent } from './salary-payments/salary-payments.component';
import { SalarySlipPrintComponent } from './salary-slips/salary-slip-print.component';
import { SalarySlipsComponent } from './salary-slips/salary-slips.component';
import { SlipDetailComponent } from './shared/slip-detail.component';
import { SalaryStructuresComponent } from './salary-structures/salary-structures.component';
import { PayrollTableComponent } from './shared/payroll-table.component';

const routes: Routes = [
  {
    path: 'salary-structures',
    title: 'Salary structures | SR Resins',
    component: SalaryStructuresComponent,
  },
  { path: 'loans', title: 'Loans & advances | SR Resins', component: LoansComponent },
  {
    path: 'deductions',
    pathMatch: 'full',
    redirectTo: () =>
      inject(Router).createUrlTree(['/payroll/processing'], {
        queryParams: { view: 'deductions' },
      }),
  },
  { path: 'processing', title: 'Payroll processing | SR Resins', component: ProcessingComponent },
  {
    path: 'salary-slips/:id/print',
    title: 'Print salary slip | SR Resins',
    component: SalarySlipPrintComponent,
  },
  { path: 'salary-slips', title: 'Salary slips | SR Resins', component: SalarySlipsComponent },
  {
    path: 'salary-payments',
    title: 'Salary payments | SR Resins',
    component: SalaryPaymentsComponent,
  },
  { path: '', redirectTo: 'salary-structures', pathMatch: 'full' },
];

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SharedModule,
    WorkforceUiModule,
    RouterModule.forChild(routes),
  ],
  declarations: [
    ChecklistComponent,
    BulkEmployeesComponent,
    SalaryStructuresComponent,
    LoansComponent,
    DeductionsComponent,
    ProcessingComponent,
    SalarySlipsComponent,
    SalarySlipPrintComponent,
    SalaryPaymentsComponent,
    SlipDetailComponent,
    PayrollTableComponent,
  ],
})
export class PayrollModule {}
