export type EmployeeMaster =
  'departments' | 'designations' | 'directory' | 'shifts' | 'leave/types';

interface DepartmentInput {
  code: string;
  name: string;
  parentId: string | null;
  headId: string | null;
}

interface DesignationInput {
  name: string;
  departmentId: string;
  level: number;
}

interface EmployeeInput {
  code: string;
  name: string;
  email: string;
  mobile: string;
  dateOfBirth: string | null;
  address: string;
  joinedOn: string;
  lastWorkingOn?: string | null;
  departmentId: string;
  designationId: string;
  shiftId: string | null;
  status: 'active' | 'inactive';
}

interface ShiftInput {
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  workdays: number[];
}

interface LeaveTypeInput {
  code: string;
  name: string;
  paid: boolean;
}

export interface MasterInputs {
  departments: DepartmentInput;
  designations: DesignationInput;
  directory: EmployeeInput;
  shifts: ShiftInput;
  'leave/types': LeaveTypeInput;
}

export type MasterRecord<M extends EmployeeMaster> = MasterInputs[M] & {
  _id: string;
} & (M extends 'directory' ? EmployeeErpAccount : object);
export type Department = MasterRecord<'departments'>;
export type Designation = MasterRecord<'designations'>;
export type Employee = MasterRecord<'directory'>;
export interface EmployeeErpAccount {
  erpAccountCreated?: boolean;
}
export type Shift = MasterRecord<'shifts'>;
export type LeaveType = MasterRecord<'leave/types'>;

export interface AttendanceEdit {
  checkIn: string | null;
  checkOut: string | null;
  mark?: 'worked' | 'absent';
  notes: string;
}

export interface AttendanceInput extends AttendanceEdit {
  employeeId: string;
  date: string;
}

export interface BulkAttendanceInput extends AttendanceEdit {
  date: string;
  employeeIds: string[];
  absentEmployeeIds: string[];
}

export interface BulkAttendancePreview {
  employees: { employeeId: string; name: string; code: string; shiftName: string }[];
  alreadyRecorded: number;
  onLeave: number;
}

export interface BulkAttendanceResult {
  recorded: number;
  worked: number;
  absent: number;
  skipped: number;
}

export interface AttendanceRow extends AttendanceInput {
  _id: string;
  status: 'present' | 'absent' | 'late';
  scheduled?: boolean;
  shift: { name: string; startTime: string; endTime: string; graceMinutes: number };
}

export interface AttendanceSummary {
  employeeId: string;
  present: number;
  absent: number;
  late: number;
}

export interface AttendanceList {
  rows: AttendanceRow[];
  summary: AttendanceSummary[];
}

export interface LeaveAllocation {
  employeeId: string;
  leaveTypeId: string;
  allocatedDays: number;
}

export interface LeaveBalance extends LeaveAllocation {
  _id: string;
  usedDays: number;
  remainingDays: number;
}

export interface LeaveInput {
  employeeId: string;
  leaveTypeId: string;
  firstDay: string;
  lastDay: string;
  reason: string;
}

export interface LeaveRequest extends LeaveInput {
  _id: string;
  workDates: string[];
  paid: boolean;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export type LeaveDecision = 'approved' | 'rejected';

export const WORKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
