import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  AttendanceList,
  AttendanceRow,
  AttendanceSummary,
  Department,
  Designation,
  Employee,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  Shift,
} from '../interface/employees';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';

const departments: Department[] = [
  { _id: 'dept-1', code: 'PROD', name: 'Production & Kettles', parentId: null, headId: null },
  { _id: 'dept-2', code: 'QC', name: 'Quality Control Lab', parentId: null, headId: null },
  { _id: 'dept-3', code: 'STORES', name: 'Raw Material & FG Stores', parentId: null, headId: null },
];

const designations: Designation[] = [
  { _id: 'desig-1', name: 'Plant Supervisor', departmentId: 'dept-1', level: 3 },
  { _id: 'desig-2', name: 'QC Chemist', departmentId: 'dept-2', level: 2 },
  { _id: 'desig-3', name: 'Stores Executive', departmentId: 'dept-3', level: 2 },
];

const shifts: Shift[] = [
  { _id: 'shift-1', code: 'GEN', name: 'General Shift', startTime: '09:00', endTime: '18:00', graceMinutes: 15, workdays: [1, 2, 3, 4, 5, 6] },
  { _id: 'shift-2', code: 'NIGHT', name: 'Night Kettle Shift', startTime: '21:00', endTime: '06:00', graceMinutes: 10, workdays: [1, 2, 3, 4, 5, 6] },
];

const employees: Employee[] = [
  {
    _id: 'emp-1',
    code: 'EMP-001',
    name: 'Arun Kumar',
    email: 'arun.kumar@srresins.in',
    mobile: '9840011001',
    dateOfBirth: '1992-05-14',
    address: 'Ambattur Industrial Estate, Chennai',
    joinedOn: '2024-03-01',
    departmentId: 'dept-1',
    designationId: 'desig-1',
    shiftId: 'shift-1',
    status: 'active',
  },
  {
    _id: 'emp-2',
    code: 'EMP-002',
    name: 'Priya Nair',
    email: 'priya.nair@srresins.in',
    mobile: '9840011002',
    dateOfBirth: '1995-09-22',
    address: 'Korattur, Chennai',
    joinedOn: '2024-08-12',
    departmentId: 'dept-2',
    designationId: 'desig-2',
    shiftId: 'shift-1',
    status: 'active',
  },
];

const leaveTypes: LeaveType[] = [
  { _id: 'lt-1', code: 'CL', name: 'Casual Leave', paid: true },
  { _id: 'lt-2', code: 'SL', name: 'Sick Leave', paid: true },
];

const attendanceRows: AttendanceRow[] = [
  {
    _id: 'att-1',
    employeeId: 'emp-1',
    date: '2026-12-10',
    checkIn: '08:56',
    checkOut: '18:05',
    notes: 'Kettle K1 morning batch',
    status: 'present',
    shift: { name: 'General Shift', startTime: '09:00', endTime: '18:00', graceMinutes: 15 },
  },
  {
    _id: 'att-2',
    employeeId: 'emp-2',
    date: '2026-12-10',
    checkIn: '09:20',
    checkOut: '18:10',
    notes: 'Lab titration run',
    status: 'late',
    shift: { name: 'General Shift', startTime: '09:00', endTime: '18:00', graceMinutes: 15 },
  },
];

const leaveBalances: LeaveBalance[] = [
  { _id: 'lb-1', employeeId: 'emp-1', leaveTypeId: 'lt-1', allocatedDays: 12, usedDays: 2, remainingDays: 10 },
  { _id: 'lb-2', employeeId: 'emp-2', leaveTypeId: 'lt-1', allocatedDays: 12, usedDays: 1, remainingDays: 11 },
];

const leaveRequests: LeaveRequest[] = [
  {
    _id: 'lr-1',
    employeeId: 'emp-2',
    leaveTypeId: 'lt-1',
    firstDay: '2026-12-18',
    lastDay: '2026-12-19',
    reason: 'Family function',
    workDates: ['2026-12-18', '2026-12-19'],
    paid: true,
    status: 'pending',
    reviewNote: '',
    reviewedAt: null,
    reviewedBy: null,
  },
];

export function handleEmployeesDemoRoute(
  path: string,
  method: string,
  urlWithParams: string,
  body: Record<string, unknown>,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  const { ok, fail, nextId, actorName } = h;
  if (!path.startsWith('/api/employees')) return null;

  const masterCollections = {
    departments,
    designations,
    directory: employees,
    shifts,
    'leave/types': leaveTypes,
  } as const;

  for (const [resource, list] of Object.entries(masterCollections)) {
    const base = `/api/employees/${resource}`;
    if (path === base && method === 'GET') {
      return ok([...list]);
    }
    if (path === base && method === 'POST') {
      const created = { ...body, _id: nextId(resource.replace('/', '-')) };
      (list as unknown[]).unshift(created);
      return ok(created);
    }
    if (path.startsWith(`${base}/`) && method === 'PUT') {
      const id = path.slice(base.length + 1);
      const idx = (list as Array<{ _id: string }>).findIndex((item) => item._id === id);
      if (idx === -1) return fail(404, 'Record not found');
      const updated = { ...Object.assign({}, list[idx]), ...body, _id: id };
      (list as unknown[])[idx] = updated;
      return ok(updated);
    }
  }

  if (path === '/api/employees/attendance' && method === 'GET') {
    const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');
    const month = query.get('month') ?? '';
    const employeeId = query.get('employeeId') ?? '';
    const rows = attendanceRows.filter(
      (row) => (!month || row.date.startsWith(month)) && (!employeeId || row.employeeId === employeeId),
    );
    const byEmp = new Map<string, AttendanceSummary>();
    for (const row of rows) {
      const current = byEmp.get(row.employeeId) ?? { employeeId: row.employeeId, present: 0, absent: 0, late: 0 };
      current[row.status] += 1;
      byEmp.set(row.employeeId, current);
    }
    const result: AttendanceList = { rows, summary: Array.from(byEmp.values()) };
    return ok(result);
  }

  if (path === '/api/employees/attendance' && method === 'POST') {
    const emp = employees.find((e) => e._id === body['employeeId']);
    const shift = shifts.find((s) => s._id === emp?.shiftId) ?? shifts[0];
    const checkIn = (body['checkIn'] as string | null) ?? null;
    const status: AttendanceRow['status'] = !checkIn ? 'absent' : checkIn > shift.startTime ? 'late' : 'present';
    const created: AttendanceRow = {
      _id: nextId('att'),
      employeeId: String(body['employeeId'] ?? ''),
      date: String(body['date'] ?? '2026-12-10'),
      checkIn,
      checkOut: (body['checkOut'] as string | null) ?? null,
      notes: String(body['notes'] ?? ''),
      status,
      shift: { name: shift.name, startTime: shift.startTime, endTime: shift.endTime, graceMinutes: shift.graceMinutes },
    };
    attendanceRows.unshift(created);
    return ok(created);
  }

  if (path.startsWith('/api/employees/attendance/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = attendanceRows.findIndex((r) => r._id === id);
    if (idx === -1) return fail(404, 'Attendance row not found');
    const row = attendanceRows[idx];
    const checkIn = 'checkIn' in body ? (body['checkIn'] as string | null) : row.checkIn;
    const status: AttendanceRow['status'] = !checkIn ? 'absent' : checkIn > row.shift.startTime ? 'late' : 'present';
    const updated: AttendanceRow = {
      ...row,
      checkIn,
      checkOut: 'checkOut' in body ? (body['checkOut'] as string | null) : row.checkOut,
      notes: 'notes' in body ? String(body['notes'] ?? '') : row.notes,
      status,
    };
    attendanceRows[idx] = updated;
    return ok(updated);
  }

  if (path === '/api/employees/leave/balances' && method === 'GET') {
    return ok([...leaveBalances]);
  }

  if (path === '/api/employees/leave/balances' && method === 'PUT') {
    const employeeId = String(body['employeeId'] ?? '');
    const leaveTypeId = String(body['leaveTypeId'] ?? '');
    const allocatedDays = Number(body['allocatedDays'] ?? 0);
    const existing = leaveBalances.find((b) => b.employeeId === employeeId && b.leaveTypeId === leaveTypeId);
    if (existing) {
      existing.allocatedDays = allocatedDays;
      existing.remainingDays = Math.max(0, allocatedDays - existing.usedDays);
      return ok({ ...existing });
    }
    const created: LeaveBalance = {
      _id: nextId('lb'),
      employeeId,
      leaveTypeId,
      allocatedDays,
      usedDays: 0,
      remainingDays: allocatedDays,
    };
    leaveBalances.unshift(created);
    return ok(created);
  }

  if (path === '/api/employees/leave/requests' && method === 'GET') {
    return ok([...leaveRequests]);
  }

  if (path === '/api/employees/leave/requests' && method === 'POST') {
    const lt = leaveTypes.find((t) => t._id === body['leaveTypeId']);
    const created: LeaveRequest = {
      _id: nextId('lr'),
      employeeId: String(body['employeeId'] ?? ''),
      leaveTypeId: String(body['leaveTypeId'] ?? ''),
      firstDay: String(body['firstDay'] ?? ''),
      lastDay: String(body['lastDay'] ?? ''),
      reason: String(body['reason'] ?? ''),
      workDates: [String(body['firstDay'] ?? '')],
      paid: lt?.paid ?? true,
      status: 'pending',
      reviewNote: '',
      reviewedAt: null,
      reviewedBy: null,
    };
    leaveRequests.unshift(created);
    return ok(created);
  }

  const reviewMatch = /^\/api\/employees\/leave\/requests\/([^/]+)\/review$/.exec(path);
  if (reviewMatch && method === 'PUT') {
    const reqItem = leaveRequests.find((r) => r._id === reviewMatch[1]);
    if (!reqItem) return fail(404, 'Leave request not found');
    const status = body['status'] as LeaveRequest['status'];
    if (status === 'approved' && reqItem.paid) {
      const bal = leaveBalances.find((b) => b.employeeId === reqItem.employeeId && b.leaveTypeId === reqItem.leaveTypeId);
      if (bal && bal.remainingDays < reqItem.workDates.length) {
        return fail(400, 'Insufficient paid leave balance.');
      }
      if (bal) {
        bal.usedDays += reqItem.workDates.length;
        bal.remainingDays = Math.max(0, bal.allocatedDays - bal.usedDays);
      }
    }
    reqItem.status = status;
    reqItem.reviewNote = String(body['reviewNote'] ?? '');
    reqItem.reviewedAt = new Date().toISOString();
    reqItem.reviewedBy = actorName();
    return ok({ ...reqItem });
  }

  return null;
}
