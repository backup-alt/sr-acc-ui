import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AssignmentInput,
  DeductionInput,
  LoanInput,
  PaymentBatch,
  PaymentInput,
  PayrollChecklist,
  PayrollDeduction,
  PayrollEmployee,
  PayrollLoan,
  PayrollRun,
  RunDetails,
  SalaryAssignment,
  SalarySlip,
  SalaryStructure,
  SlipSummary,
  StructureInput,
} from '../../interface/payroll';

@Injectable({ providedIn: 'root' })
export class PayrollApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/payroll';

  employees() {
    return this.http.get<PayrollEmployee[]>(`${this.base}/salary-structures/employees`);
  }
  structures() {
    return this.http.get<SalaryStructure[]>(`${this.base}/salary-structures`);
  }
  assignments() {
    return this.http.get<SalaryAssignment[]>(`${this.base}/salary-structures/assignments`);
  }
  saveStructure(input: StructureInput, id?: string) {
    const path = `${this.base}/salary-structures`;
    return id
      ? this.http.put<SalaryStructure>(`${path}/${id}`, input)
      : this.http.post<SalaryStructure>(path, input);
  }

  assign(input: AssignmentInput) {
    return this.http.put<SalaryAssignment>(`${this.base}/salary-structures/assignments`, input);
  }

  assignBulk(input: Omit<AssignmentInput, 'employeeId'> & { employeeIds: string[] }) {
    return this.http.post<{ created: number }>(
      `${this.base}/salary-structures/assignments/bulk`,
      input,
    );
  }

  saveDeductions(input: Omit<DeductionInput, 'employeeId'> & { employeeIds: string[] }) {
    return this.http.post<{ created: number }>(`${this.base}/deductions/bulk`, input);
  }

  checklist(month: string) {
    return this.http.get<PayrollChecklist>(`${this.base}/processing/checklist`, {
      params: { month },
    });
  }

  loans() {
    return this.http.get<PayrollLoan[]>(`${this.base}/loans`);
  }
  addLoan(input: LoanInput) {
    return this.http.post<Pick<PayrollLoan, '_id' | 'reference'>>(`${this.base}/loans`, input);
  }

  updateInstallment(id: string, installmentMinor: number) {
    return this.http.put<PayrollLoan>(`${this.base}/loans/${id}/installment`, { installmentMinor });
  }

  deductions() {
    return this.http.get<PayrollDeduction[]>(`${this.base}/deductions`);
  }
  saveDeduction(input: DeductionInput, id?: string) {
    const path = `${this.base}/deductions`;
    return id ? this.http.put(`${path}/${id}`, input) : this.http.post(path, input);
  }

  runs() {
    return this.http.get<PayrollRun[]>(`${this.base}/processing`);
  }
  run(id: string) {
    return this.http.get<RunDetails>(`${this.base}/processing/${id}`);
  }
  generate(month: string) {
    return this.http.post<PayrollRun>(`${this.base}/processing`, { month });
  }
  finalize(id: string, revision: number) {
    return this.http.put<PayrollRun>(`${this.base}/processing/${id}/finalize`, { revision });
  }

  discardRun(id: string, revision: number) {
    return this.http.put<{ discarded: boolean }>(`${this.base}/processing/${id}/discard`, {
      revision,
    });
  }

  slips() {
    return this.http.get<SlipSummary[]>(`${this.base}/salary-slips`);
  }
  slip(id: string) {
    return this.http.get<SalarySlip>(`${this.base}/salary-slips/${id}`);
  }
  payments(month: string) {
    return this.http.get<PaymentBatch>(`${this.base}/salary-payments`, { params: { month } });
  }

  recordPayment(input: PaymentInput) {
    return this.http.post<{ recorded: number; alreadyRecorded: number }>(
      `${this.base}/salary-payments`,
      input,
    );
  }
}
