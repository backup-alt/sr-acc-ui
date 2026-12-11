export interface PayrollEmployee {
  _id: string;
  code: string;
  name: string;
  status: 'active' | 'inactive';
  joinedOn: string;
}

export interface PayComponent {
  label: string;
  kind: 'earning' | 'statutory';
  amountMinor: number;
}

export interface StructureInput {
  name: string;
  components: PayComponent[];
}
export interface SalaryStructure extends StructureInput {
  _id: string;
}
export interface AssignmentInput {
  employeeId: string;
  structureId: string;
  effectiveMonth: string;
}
export interface SalaryAssignment extends AssignmentInput {
  _id: string;
  structureName: string;
  components: PayComponent[];
}

export interface LoanInput {
  employeeId: string;
  kind: 'loan' | 'advance';
  principalMinor: number;
  installmentMinor: number;
  disbursedOn: string;
  firstMonth: string;
  notes: string;
}

export interface PayrollLoan extends LoanInput {
  _id: string;
  reference: string;
  recoveredMinor: number;
  pendingMinor: number;
  remainingMinor: number;
  installmentsRemaining: number;
}

export interface DeductionInput {
  employeeId: string;
  name: string;
  kind: 'one_time' | 'recurring';
  firstMonth: string;
  lastMonth: string | null;
  amountMinor: number;
}

export interface PayrollDeduction extends DeductionInput {
  _id: string;
}

export interface PayrollTotals {
  grossMinor: number;
  deductionsMinor: number;
  netMinor: number;
}

export type ChecklistKind =
  'assignment' | 'shift' | 'attendance' | 'leave' | 'conflict' | 'deductions' | 'period';

export interface ChecklistIssue {
  kind: ChecklistKind;
  message: string;
  employeeId?: string;
  employeeCode?: string;
  employeeName?: string;
  dates?: string[];
  relatedMonth?: string;
  availableOn?: string;
}

export interface PayrollChecklist {
  month: string;
  finalized: boolean;
  hasDraft: boolean;
  needsRecalculation: boolean;
  employeeCount: number;
  issues: ChecklistIssue[];
}

export interface PayrollRun extends PayrollTotals {
  _id: string;
  month: string;
  status: 'draft' | 'finalized';
  revision: number;
  employeeCount: number;
  issues: string[];
  finalizedAt: string | null;
}

export interface PayLine {
  kind: 'earning' | 'statutory' | 'deduction' | 'unpaid' | 'loan';
  label: string;
  amountMinor: number;
}

export interface PayrollAttendance {
  scheduled: number;
  beforeJoining: number;
  outsideEmployment?: number;
  present: number;
  late: number;
  absent: number;
  paidLeave: number;
  unpaidLeave: number;
  missingDates: string[];
  conflictingDates: string[];
}

export interface SlipSummary extends PayrollTotals {
  _id: string;
  month: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
}

export interface SalarySlip extends SlipSummary {
  structureName: string;
  attendance: PayrollAttendance;
  lines: PayLine[];
}

export interface PayChangeAttendance {
  scheduled: number;
  beforeJoining: number;
  outsideEmployment: number;
  absent: number;
  unpaidLeave: number;
}

export interface EmployeePayChange {
  employeeId: string;
  previousNetMinor: number | null;
  netChangeMinor: number | null;
  previousStructure: string | null;
  changes: {
    kind: PayLine['kind'];
    label: string;
    previousMinor: number;
    currentMinor: number;
    impactMinor: number;
  }[];
  unpaidDays: { previous: PayChangeAttendance; current: PayChangeAttendance } | null;
}

export type PayrollComparison =
  | { month: string; status: 'not_finalized' | 'not_found' }
  | {
      month: string;
      status: 'available';
      previousNetMinor: number;
      netChangeMinor: number;
      employees: EmployeePayChange[];
      priorOnly: {
        employeeId: string;
        employeeCode: string;
        employeeName: string;
        previousNetMinor: number;
      }[];
    };

export interface RunDetails extends PayrollRun {
  slips: SalarySlip[];
  comparison: PayrollComparison | null;
  finalizationIssues: ChecklistIssue[];
  needsRecalculation: boolean;
}

export type SalaryPaymentMode = 'bank_transfer' | 'cash' | 'cheque' | 'other';

export interface PaymentDetails {
  paidOn: string;
  reference: string;
  mode: SalaryPaymentMode;
}

export interface PaymentInput extends PaymentDetails {
  slipIds: string[];
}

export interface PaymentRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  netMinor: number;
  status: 'paid' | 'unpaid' | 'no_payment_due';
  payment: PaymentDetails | null;
}

export interface PaymentBatch {
  month: string;
  status: 'not_finalized' | 'complete' | 'partial' | 'pending';
  paid: number;
  remaining: number;
  rows: PaymentRow[];
}
