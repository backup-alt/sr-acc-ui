import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  AttendanceList,
  AttendanceRow,
  AttendanceSummary,
  BulkAttendancePreview,
  BulkAttendanceResult,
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
  { _id: 'dept-1', code: 'PROD', name: 'Production & Reactors', parentId: null, headId: null },
  { _id: 'dept-2', code: 'QC', name: 'Quality Control Lab', parentId: null, headId: null },
  { _id: 'dept-3', code: 'STORES', name: 'Stores & Warehouse', parentId: null, headId: null },
  { _id: 'dept-4', code: 'MAINT', name: 'Plant Maintenance', parentId: null, headId: null },
  { _id: 'dept-5', code: 'SALES', name: 'Sales & Dispatch', parentId: null, headId: null },
  { _id: 'dept-6', code: 'ACCTS', name: 'Accounts & HR', parentId: null, headId: null },
];

const designations: Designation[] = [
  { _id: 'desig-1', name: 'Plant Shift Supervisor', departmentId: 'dept-1', level: 2 },
  { _id: 'desig-2', name: 'Reactor Kettle Operator', departmentId: 'dept-1', level: 1 },
  { _id: 'desig-3', name: 'Diluter & Filling Technician', departmentId: 'dept-1', level: 1 },
  { _id: 'desig-4', name: 'Senior QC Chemist', departmentId: 'dept-2', level: 2 },
  { _id: 'desig-5', name: 'Lab Analyst', departmentId: 'dept-2', level: 1 },
  { _id: 'desig-6', name: 'Storekeeper', departmentId: 'dept-3', level: 2 },
  { _id: 'desig-7', name: 'Material Handler', departmentId: 'dept-3', level: 1 },
  { _id: 'desig-8', name: 'Boiler & Maintenance Engineer', departmentId: 'dept-4', level: 2 },
  { _id: 'desig-9', name: 'Sales & Dispatch Executive', departmentId: 'dept-5', level: 2 },
  { _id: 'desig-10', name: 'Accounts Officer', departmentId: 'dept-6', level: 2 },
];

const shifts: Shift[] = [
  { _id: 'shift-1', code: 'SHIFT-A', name: 'Shift A (Morning)', startTime: '06:00', endTime: '14:00', graceMinutes: 10, workdays: [1, 2, 3, 4, 5, 6] },
  { _id: 'shift-2', code: 'SHIFT-B', name: 'Shift B (Afternoon)', startTime: '14:00', endTime: '22:00', graceMinutes: 10, workdays: [1, 2, 3, 4, 5, 6] },
  { _id: 'shift-3', code: 'SHIFT-C', name: 'Shift C (Night)', startTime: '22:00', endTime: '06:00', graceMinutes: 15, workdays: [1, 2, 3, 4, 5, 6] },
];

const STAFF_NAMES = [
  'J. Arun Pandi',
  'V. Navin',
  'A. Vikram',
  'R. Karthikeyan',
  'M. Senthil Kumar',
  'S. Pradeep Raj',
  'K. Vigneshwaran',
  'P. Muruganandam',
  'T. Balasubramanian',
  'D. Rajesh Khanna',
  'N. Meenakshi',
  'L. Divya Bharathi',
  'G. Harishankar',
  'C. Saravanan',
  'B. Thirumalai',
  'E. Gokulnath',
  'R. Pavithra',
  'S. Deepika',
  'K. Manikandan',
  'M. Sivakumar',
  'P. Anitha',
  'V. Jayakumar',
  'A. Suresh Babu',
  'T. Nithyanandam',
  'J. Raghuraman',
];

export const demoEmployees: Employee[] = STAFF_NAMES.map((name, idx) => {
  const num = idx + 1;
  const desig = designations[idx % designations.length];
  const shift = shifts[idx % shifts.length];
  return {
    _id: `emp-${num}`,
    code: `EMP-${String(num).padStart(4, '0')}`,
    name,
    email: `emp${num}@srresins-demo.example`,
    mobile: `9894${String(100000 + num * 211).slice(0, 6)}`,
    dateOfBirth: `199${num % 8}-0${(num % 9) + 1}-1${num % 9}`,
    address: `No ${12 + num}, Ambattur Industrial Estate, Chennai`,
    joinedOn: `202${(num % 4) + 1}-0${(num % 8) + 1}-05`,
    lastWorkingOn: num === 25 ? '2026-10-31' : null,
    departmentId: desig.departmentId,
    designationId: desig._id,
    shiftId: shift._id,
    status: num === 25 ? 'inactive' : 'active',
    erpAccountCreated: num <= 3,
  };
});
const employees = demoEmployees;

const leaveTypes: LeaveType[] = [
  { _id: 'lt-1', code: 'CL', name: 'Casual Leave', paid: true },
  { _id: 'lt-2', code: 'SL', name: 'Sick Leave', paid: true },
  { _id: 'lt-3', code: 'EL', name: 'Earned Leave', paid: true },
  { _id: 'lt-4', code: 'LWP', name: 'Leave Without Pay', paid: false },
];

function empIsoDay(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

const attendanceRows: AttendanceRow[] = (() => {
  const rows: AttendanceRow[] = [];
  let seq = 1;
  for (let dayOffset = -3; dayOffset <= -1; dayOffset++) {
    const dateStr = empIsoDay(dayOffset);
    employees.forEach((emp, i) => {
      const sh = shifts[i % shifts.length];
      const isAbsent = (i + Math.abs(dayOffset)) % 12 === 0;
      const isLate = !isAbsent && (i + Math.abs(dayOffset)) % 7 === 0;
      rows.push({
        _id: `att-${seq++}`,
        employeeId: emp._id,
        date: dateStr,
        checkIn: isAbsent ? null : isLate ? '06:22' : sh.startTime,
        checkOut: isAbsent ? null : sh.endTime,
        notes: isAbsent ? 'On approved leave' : isLate ? 'Traffic delay' : '',
        status: isAbsent ? 'absent' : isLate ? 'late' : 'present',
        shift: { name: sh.name, startTime: sh.startTime, endTime: sh.endTime, graceMinutes: sh.graceMinutes },
      });
    });
  }
  return rows;
})();

const leaveBalances: LeaveBalance[] = employees.flatMap((emp, idx) =>
  leaveTypes.slice(0, 2).map((lt) => {
    const allocatedDays = lt.code === 'CL' ? 12 : 8;
    const usedDays = (idx + (lt.code === 'CL' ? 1 : 0)) % 4;
    return {
      _id: `lb-${emp._id}-${lt.code.toLowerCase()}`,
      employeeId: emp._id,
      leaveTypeId: lt._id,
      allocatedDays,
      usedDays,
      remainingDays: allocatedDays - usedDays,
    };
  }),
);

const leaveRequests: LeaveRequest[] = Array.from({ length: 16 }, (_, idx) => {
  const i = idx + 1;
  const emp = employees[(i - 1) % employees.length];
  const lt = leaveTypes[(i - 1) % leaveTypes.length];
  const day = empIsoDay(i);
  const status: LeaveRequest['status'] = i % 3 === 0 ? 'approved' : i % 5 === 0 ? 'rejected' : 'pending';
  return {
    _id: `lr-${i}`,
    employeeId: emp._id,
    leaveTypeId: lt._id,
    firstDay: day,
    lastDay: day,
    reason: ['Family function', 'Medical checkup', 'Personal errand', 'Outstation travel'][i % 4],
    workDates: [day],
    paid: lt.paid,
    status,
    reviewNote: status === 'pending' ? '' : `Reviewed by HR (${status})`,
    reviewedAt: status === 'pending' ? null : new Date().toISOString(),
    reviewedBy: status === 'pending' ? null : 'HR Admin',
  };
});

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
      const code =
        resource === 'directory' && !String(body['code'] ?? '').trim()
          ? `EMP-${String(employees.length + 1).padStart(4, '0')}`
          : body['code'];
      const created = {
        ...body,
        ...(code !== undefined ? { code } : {}),
        ...(resource === 'directory' ? { erpAccountCreated: false } : {}),
        _id: nextId(resource.replace('/', '-')),
      };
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

  const erpUserMatch = /^\/api\/employees\/directory\/([^/]+)\/erp-user$/.exec(path);
  if (erpUserMatch && method === 'POST') {
    const emp = employees.find((e) => e._id === erpUserMatch[1]);
    if (!emp) return fail(404, 'Employee not found');
    if (emp.status !== 'active') return fail(400, 'Inactive employees cannot receive ERP accounts.');
    if (emp.erpAccountCreated) return fail(409, 'This employee already has an ERP user account');
    emp.erpAccountCreated = true;
    return ok({ _id: nextId('usr') });
  }

  if (path === '/api/employees/attendance/bulk' && method === 'GET') {
    const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');
    const date = query.get('date') ?? empIsoDay(0);
    const recordedIds = new Set(attendanceRows.filter((r) => r.date === date).map((r) => r.employeeId));
    const leaveIds = new Set(
      leaveRequests
        .filter((r) => r.status === 'approved' && r.firstDay <= date && date <= r.lastDay)
        .map((r) => r.employeeId),
    );
    const eligible = employees
      .filter((emp) => emp.status === 'active' && !recordedIds.has(emp._id) && !leaveIds.has(emp._id))
      .map((emp) => ({
        employeeId: emp._id,
        name: emp.name,
        code: emp.code,
        shiftName: shifts.find((s) => s._id === emp.shiftId)?.name ?? 'General Shift',
      }));
    const preview: BulkAttendancePreview = {
      employees: eligible,
      alreadyRecorded: recordedIds.size,
      onLeave: leaveIds.size,
    };
    return ok(preview);
  }

  if (path === '/api/employees/attendance/bulk' && method === 'POST') {
    const date = String(body['date'] ?? empIsoDay(0));
    const employeeIds = Array.isArray(body['employeeIds']) ? (body['employeeIds'] as string[]) : [];
    const absentIds = new Set(
      Array.isArray(body['absentEmployeeIds']) ? (body['absentEmployeeIds'] as string[]) : [],
    );
    const checkIn = (body['checkIn'] as string | null) ?? null;
    const checkOut = (body['checkOut'] as string | null) ?? null;
    const notes = String(body['notes'] ?? '');
    let worked = 0;
    let absent = 0;
    let skipped = 0;
    for (const empId of employeeIds) {
      if (attendanceRows.some((r) => r.employeeId === empId && r.date === date)) {
        skipped += 1;
        continue;
      }
      const emp = employees.find((e) => e._id === empId);
      const shift = shifts.find((s) => s._id === emp?.shiftId) ?? shifts[0];
      const isAbsent = absentIds.has(empId) || !checkIn;
      const status: AttendanceRow['status'] = isAbsent ? 'absent' : checkIn > shift.startTime ? 'late' : 'present';
      attendanceRows.unshift({
        _id: nextId('att'),
        employeeId: empId,
        date,
        checkIn: isAbsent ? null : checkIn,
        checkOut: isAbsent ? null : checkOut,
        mark: isAbsent ? 'absent' : 'worked',
        notes,
        status,
        shift: { name: shift.name, startTime: shift.startTime, endTime: shift.endTime, graceMinutes: shift.graceMinutes },
      });
      if (isAbsent) absent += 1;
      else worked += 1;
    }
    const result: BulkAttendanceResult = {
      recorded: worked + absent,
      worked,
      absent,
      skipped,
    };
    return ok(result);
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
