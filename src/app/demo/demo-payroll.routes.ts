import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  PayLine,
  PaymentBatch,
  PaymentDetails,
  PayrollChecklist,
  PayrollComparison,
  PayrollDeduction,
  PayrollEmployee,
  PayrollLoan,
  PayrollRun,
  RunDetails,
  SalaryAssignment,
  SalaryPaymentMode,
  SalarySlip,
  SalaryStructure,
  SlipSummary,
} from '../interface/payroll';
import { demoEmployees } from './demo-employees.routes';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';

const currentDate = new Date();
const CURRENT_MONTH = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
const PREV_MONTH = (() => {
  const [y, m] = CURRENT_MONTH.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
})();

const structures: SalaryStructure[] = [
  {
    _id: 'str-1',
    name: 'Kettle Operator & Plant Technician',
    components: [
      { label: 'Basic Pay', kind: 'earning', amountMinor: 2200000 },
      { label: 'HRA', kind: 'earning', amountMinor: 880000 },
      { label: 'Shift & Chemical Handling Allowance', kind: 'earning', amountMinor: 420000 },
      { label: 'EPF (Employee)', kind: 'statutory', amountMinor: 180000 },
      { label: 'ESI', kind: 'statutory', amountMinor: 26300 },
    ],
  },
  {
    _id: 'str-2',
    name: 'Shift Supervisor & Senior QC Chemist',
    components: [
      { label: 'Basic Pay', kind: 'earning', amountMinor: 3400000 },
      { label: 'HRA', kind: 'earning', amountMinor: 1360000 },
      { label: 'Lab & Process Responsibility Allowance', kind: 'earning', amountMinor: 640000 },
      { label: 'EPF (Employee)', kind: 'statutory', amountMinor: 180000 },
      { label: 'Professional Tax', kind: 'statutory', amountMinor: 20000 },
    ],
  },
  {
    _id: 'str-3',
    name: 'Stores & Material Handling',
    components: [
      { label: 'Basic Pay', kind: 'earning', amountMinor: 1900000 },
      { label: 'HRA', kind: 'earning', amountMinor: 760000 },
      { label: 'Safety Gear & Conveyance Allowance', kind: 'earning', amountMinor: 340000 },
      { label: 'EPF (Employee)', kind: 'statutory', amountMinor: 180000 },
      { label: 'ESI', kind: 'statutory', amountMinor: 22500 },
    ],
  },
  {
    _id: 'str-4',
    name: 'Accounts, Admin & Dispatch Staff',
    components: [
      { label: 'Basic Pay', kind: 'earning', amountMinor: 2800000 },
      { label: 'HRA', kind: 'earning', amountMinor: 1120000 },
      { label: 'Special Allowance', kind: 'earning', amountMinor: 480000 },
      { label: 'EPF (Employee)', kind: 'statutory', amountMinor: 180000 },
      { label: 'Professional Tax', kind: 'statutory', amountMinor: 20000 },
    ],
  },
];

const assignments: SalaryAssignment[] = demoEmployees.map((emp, idx) => {
  const st =
    emp.departmentId === 'dept-1'
      ? idx % 3 === 0
        ? structures[1]
        : structures[0]
      : emp.departmentId === 'dept-2'
        ? structures[1]
        : emp.departmentId === 'dept-3'
          ? structures[2]
          : structures[3];
  return {
    _id: `asg-${emp._id}`,
    employeeId: emp._id,
    structureId: st._id,
    effectiveMonth: '2026-04',
    structureName: st.name,
    components: st.components.map((c) => ({ ...c })),
  };
});

const loans: PayrollLoan[] = [
  {
    _id: 'loan-1',
    reference: 'LN-2026-0001',
    employeeId: 'emp-1',
    kind: 'loan',
    principalMinor: 3000000,
    installmentMinor: 300000,
    disbursedOn: '2026-08-05',
    firstMonth: '2026-09',
    notes: 'Festival & family medical advance — 10 monthly installments',
    recoveredMinor: 900000,
    pendingMinor: 0,
    remainingMinor: 2100000,
    installmentsRemaining: 7,
  },
  {
    _id: 'loan-2',
    reference: 'ADV-2026-0002',
    employeeId: 'emp-4',
    kind: 'advance',
    principalMinor: 1200000,
    installmentMinor: 400000,
    disbursedOn: '2026-10-12',
    firstMonth: PREV_MONTH,
    notes: 'Two-wheeler repair salary advance',
    recoveredMinor: 400000,
    pendingMinor: 0,
    remainingMinor: 800000,
    installmentsRemaining: 2,
  },
  {
    _id: 'loan-3',
    reference: 'LN-2026-0003',
    employeeId: 'emp-9',
    kind: 'loan',
    principalMinor: 2500000,
    installmentMinor: 250000,
    disbursedOn: '2026-09-18',
    firstMonth: '2026-10',
    notes: 'Education fee loan recovered via payroll',
    recoveredMinor: 500000,
    pendingMinor: 0,
    remainingMinor: 2000000,
    installmentsRemaining: 8,
  },
];

const deductions: PayrollDeduction[] = [
  {
    _id: 'ded-1',
    employeeId: 'emp-2',
    name: 'Plant Canteen Meal Plan',
    kind: 'recurring',
    firstMonth: '2026-04',
    lastMonth: null,
    amountMinor: 120000,
  },
  {
    _id: 'ded-2',
    employeeId: 'emp-5',
    name: 'Safety Boot Replacement',
    kind: 'one_time',
    firstMonth: CURRENT_MONTH,
    lastMonth: null,
    amountMinor: 85000,
  },
  {
    _id: 'ded-3',
    employeeId: 'emp-11',
    name: 'Transport Shuttle Share',
    kind: 'recurring',
    firstMonth: '2026-06',
    lastMonth: null,
    amountMinor: 90000,
  },
];

const slipPayments = new Map<string, PaymentDetails>();
const runs: PayrollRun[] = [];
const runSlips = new Map<string, SalarySlip[]>();

function activeForMonth(ded: PayrollDeduction, month: string): boolean {
  return ded.kind === 'one_time'
    ? ded.firstMonth === month
    : ded.firstMonth <= month && (!ded.lastMonth || month <= ded.lastMonth);
}

function buildSlipsForMonth(month: string, runIdx: number): SalarySlip[] {
  return demoEmployees
    .filter((e) => e.status === 'active')
    .map((emp, idx) => {
      const asg = assignments.find((a) => a.employeeId === emp._id) ?? assignments[0];
      const st = structures.find((s) => s._id === asg.structureId) ?? structures[0];
      const lines: PayLine[] = st.components.map((c) => ({
        kind: c.kind,
        label: c.label,
        amountMinor: c.amountMinor,
      }));
      const empDeds = deductions.filter((d) => d.employeeId === emp._id && activeForMonth(d, month));
      for (const d of empDeds) {
        lines.push({ kind: 'deduction', label: d.name, amountMinor: d.amountMinor });
      }
      const empLoans = loans.filter((l) => l.employeeId === emp._id && l.firstMonth <= month && l.remainingMinor > 0);
      for (const l of empLoans) {
        const inst = Math.min(l.installmentMinor, l.remainingMinor);
        lines.push({ kind: 'loan', label: `${l.reference} recovery`, amountMinor: inst });
      }
      const absent = (idx + runIdx) % 9 === 0 ? 1 : 0;
      if (absent > 0) {
        lines.push({ kind: 'unpaid', label: 'Unpaid absence (1 day)', amountMinor: 95000 });
      }
      const grossMinor = lines
        .filter((l) => l.kind === 'earning')
        .reduce((sum, l) => sum + l.amountMinor, 0);
      const deductionsMinor = lines
        .filter((l) => l.kind !== 'earning')
        .reduce((sum, l) => sum + l.amountMinor, 0);
      const netMinor = Math.max(0, grossMinor - deductionsMinor);
      return {
        _id: `slip-${month}-${emp._id}`,
        month,
        employeeId: emp._id,
        employeeCode: emp.code,
        employeeName: emp.name,
        structureName: st.name,
        grossMinor,
        deductionsMinor,
        netMinor,
        attendance: {
          scheduled: 26,
          beforeJoining: 0,
          outsideEmployment: 0,
          present: 26 - absent - (idx % 4 === 0 ? 1 : 0),
          late: idx % 5 === 0 ? 1 : 0,
          absent,
          paidLeave: idx % 4 === 0 ? 1 : 0,
          unpaidLeave: 0,
          missingDates: [],
          conflictingDates: [],
        },
        lines,
      };
    });
}

function summarizeRun(id: string, month: string, status: 'draft' | 'finalized', revision: number, slips: SalarySlip[]): PayrollRun {
  return {
    _id: id,
    month,
    status,
    revision,
    employeeCount: slips.length,
    issues: [],
    grossMinor: slips.reduce((s, r) => s + r.grossMinor, 0),
    deductionsMinor: slips.reduce((s, r) => s + r.deductionsMinor, 0),
    netMinor: slips.reduce((s, r) => s + r.netMinor, 0),
    finalizedAt: status === 'finalized' ? `${month}-28T18:00:00.000Z` : null,
  };
}

// Seed previous month (finalized & paid) + current month (draft)
(() => {
  const prevSlips = buildSlipsForMonth(PREV_MONTH, 0);
  const prevRun = summarizeRun('run-prev', PREV_MONTH, 'finalized', 1, prevSlips);
  runs.push(prevRun);
  runSlips.set(prevRun._id, prevSlips);
  prevSlips.forEach((s, idx) => {
    slipPayments.set(s._id, {
      paidOn: `${PREV_MONTH}-30`,
      reference: `UTR-${PREV_MONTH.replace('-', '')}-${String(idx + 101)}`,
      mode: 'bank_transfer',
    });
  });

  const curSlips = buildSlipsForMonth(CURRENT_MONTH, 1);
  const curRun = summarizeRun('run-cur', CURRENT_MONTH, 'draft', 1, curSlips);
  runs.unshift(curRun);
  runSlips.set(curRun._id, curSlips);
})();

function buildComparison(run: PayrollRun, slips: SalarySlip[]): PayrollComparison {
  const prev = runs.find((r) => r.month < run.month && r.status === 'finalized');
  if (!prev) return { month: PREV_MONTH, status: 'not_found' };
  const prevSlips = runSlips.get(prev._id) ?? [];
  const prevByEmp = new Map(prevSlips.map((s) => [s.employeeId, s]));
  return {
    month: prev.month,
    status: 'available',
    previousNetMinor: prev.netMinor,
    netChangeMinor: run.netMinor - prev.netMinor,
    employees: slips
      .filter((s) => {
        const p = prevByEmp.get(s.employeeId);
        return !p || p.netMinor !== s.netMinor || p.structureName !== s.structureName;
      })
      .map((s) => {
        const p = prevByEmp.get(s.employeeId);
        return {
          employeeId: s.employeeId,
          previousNetMinor: p ? p.netMinor : null,
          netChangeMinor: p ? s.netMinor - p.netMinor : null,
          previousStructure: p ? p.structureName : null,
          changes: p
            ? [
                {
                  kind: 'unpaid',
                  label: 'Attendance & deduction delta',
                  previousMinor: p.deductionsMinor,
                  currentMinor: s.deductionsMinor,
                  impactMinor: p.deductionsMinor - s.deductionsMinor,
                },
              ]
            : [],
          unpaidDays: null,
        };
      }),
    priorOnly: [],
  };
}

export function handlePayrollDemoRoute(
  path: string,
  method: string,
  urlWithParams: string,
  body: Record<string, unknown>,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  const { ok, fail, nextId, nextCode } = h;
  if (!path.startsWith('/api/payroll')) return null;

  if (path === '/api/payroll/salary-structures/employees' && method === 'GET') {
    const out: PayrollEmployee[] = demoEmployees.map((e) => ({
      _id: e._id,
      code: e.code,
      name: e.name,
      status: e.status,
      joinedOn: e.joinedOn,
    }));
    return ok(out);
  }

  if (path === '/api/payroll/salary-structures' && method === 'GET') {
    return ok([...structures]);
  }
  if (path === '/api/payroll/salary-structures' && method === 'POST') {
    const created: SalaryStructure = {
      _id: nextId('str'),
      name: String(body['name'] ?? 'Custom Structure'),
      components: (body['components'] as SalaryStructure['components']) ?? [],
    };
    structures.unshift(created);
    return ok(created);
  }
  if (/^\/api\/payroll\/salary-structures\/([^/]+)$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = structures.findIndex((s) => s._id === id);
    if (idx === -1) return fail(404, 'Salary structure not found');
    structures[idx] = {
      ...structures[idx],
      name: String(body['name'] ?? structures[idx].name),
      components: (body['components'] as SalaryStructure['components']) ?? structures[idx].components,
    };
    return ok(structures[idx]);
  }

  if (path === '/api/payroll/salary-structures/assignments' && method === 'GET') {
    return ok([...assignments]);
  }
  if (path === '/api/payroll/salary-structures/assignments' && method === 'PUT') {
    const employeeId = String(body['employeeId'] ?? '');
    const structureId = String(body['structureId'] ?? '');
    const effectiveMonth = String(body['effectiveMonth'] ?? CURRENT_MONTH);
    const st = structures.find((s) => s._id === structureId);
    if (!st) return fail(404, 'Salary structure not found');
    const existingIdx = assignments.findIndex((a) => a.employeeId === employeeId);
    const next: SalaryAssignment = {
      _id: existingIdx >= 0 ? assignments[existingIdx]._id : nextId('asg'),
      employeeId,
      structureId,
      effectiveMonth,
      structureName: st.name,
      components: st.components.map((c) => ({ ...c })),
    };
    if (existingIdx >= 0) assignments[existingIdx] = next;
    else assignments.unshift(next);
    return ok(next);
  }
  if (path === '/api/payroll/salary-structures/assignments/bulk' && method === 'POST') {
    const employeeIds = Array.isArray(body['employeeIds']) ? (body['employeeIds'] as string[]) : [];
    const structureId = String(body['structureId'] ?? '');
    const effectiveMonth = String(body['effectiveMonth'] ?? CURRENT_MONTH);
    const st = structures.find((s) => s._id === structureId);
    if (!st) return fail(404, 'Salary structure not found');
    for (const employeeId of employeeIds) {
      const idx = assignments.findIndex((a) => a.employeeId === employeeId);
      const next: SalaryAssignment = {
        _id: idx >= 0 ? assignments[idx]._id : nextId('asg'),
        employeeId,
        structureId,
        effectiveMonth,
        structureName: st.name,
        components: st.components.map((c) => ({ ...c })),
      };
      if (idx >= 0) assignments[idx] = next;
      else assignments.unshift(next);
    }
    return ok({ created: employeeIds.length });
  }

  if (path === '/api/payroll/loans' && method === 'GET') {
    return ok([...loans]);
  }
  if (path === '/api/payroll/loans' && method === 'POST') {
    const kind = (body['kind'] as PayrollLoan['kind']) || 'loan';
    const principalMinor = Number(body['principalMinor'] ?? 0);
    const installmentMinor = Number(body['installmentMinor'] ?? principalMinor);
    const created: PayrollLoan = {
      _id: nextId('loan'),
      reference: nextCode(kind === 'advance' ? 'ADV' : 'LN'),
      employeeId: String(body['employeeId'] ?? ''),
      kind,
      principalMinor,
      installmentMinor,
      disbursedOn: String(body['disbursedOn'] ?? new Date().toISOString().slice(0, 10)),
      firstMonth: String(body['firstMonth'] ?? CURRENT_MONTH),
      notes: String(body['notes'] ?? ''),
      recoveredMinor: 0,
      pendingMinor: 0,
      remainingMinor: principalMinor,
      installmentsRemaining: installmentMinor > 0 ? Math.ceil(principalMinor / installmentMinor) : 1,
    };
    loans.unshift(created);
    return ok({ _id: created._id, reference: created.reference });
  }
  const loanInstMatch = /^\/api\/payroll\/loans\/([^/]+)\/installment$/.exec(path);
  if (loanInstMatch && method === 'PUT') {
    const loan = loans.find((l) => l._id === loanInstMatch[1]);
    if (!loan) return fail(404, 'Loan not found');
    const installmentMinor = Number(body['installmentMinor'] ?? loan.installmentMinor);
    loan.installmentMinor = installmentMinor;
    loan.installmentsRemaining =
      installmentMinor > 0 ? Math.ceil(loan.remainingMinor / installmentMinor) : 0;
    return ok({ ...loan });
  }

  if (path === '/api/payroll/deductions' && method === 'GET') {
    return ok([...deductions]);
  }
  if (path === '/api/payroll/deductions' && method === 'POST') {
    const created: PayrollDeduction = {
      _id: nextId('ded'),
      employeeId: String(body['employeeId'] ?? ''),
      name: String(body['name'] ?? ''),
      kind: (body['kind'] as PayrollDeduction['kind']) || 'one_time',
      firstMonth: String(body['firstMonth'] ?? CURRENT_MONTH),
      lastMonth: body['lastMonth'] ? String(body['lastMonth']) : null,
      amountMinor: Number(body['amountMinor'] ?? 0),
    };
    deductions.unshift(created);
    return ok(created);
  }
  if (path === '/api/payroll/deductions/bulk' && method === 'POST') {
    const employeeIds = Array.isArray(body['employeeIds']) ? (body['employeeIds'] as string[]) : [];
    for (const employeeId of employeeIds) {
      deductions.unshift({
        _id: nextId('ded'),
        employeeId,
        name: String(body['name'] ?? ''),
        kind: (body['kind'] as PayrollDeduction['kind']) || 'one_time',
        firstMonth: String(body['firstMonth'] ?? CURRENT_MONTH),
        lastMonth: body['lastMonth'] ? String(body['lastMonth']) : null,
        amountMinor: Number(body['amountMinor'] ?? 0),
      });
    }
    return ok({ created: employeeIds.length });
  }
  if (/^\/api\/payroll\/deductions\/([^/]+)$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = deductions.findIndex((d) => d._id === id);
    if (idx === -1) return fail(404, 'Deduction not found');
    deductions[idx] = {
      ...deductions[idx],
      employeeId: String(body['employeeId'] ?? deductions[idx].employeeId),
      name: String(body['name'] ?? deductions[idx].name),
      kind: (body['kind'] as PayrollDeduction['kind']) ?? deductions[idx].kind,
      firstMonth: String(body['firstMonth'] ?? deductions[idx].firstMonth),
      lastMonth: body['lastMonth'] ? String(body['lastMonth']) : null,
      amountMinor: Number(body['amountMinor'] ?? deductions[idx].amountMinor),
    };
    return ok(deductions[idx]);
  }

  if (path === '/api/payroll/processing/checklist' && method === 'GET') {
    const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');
    const month = query.get('month') ?? CURRENT_MONTH;
    const run = runs.find((r) => r.month === month);
    const checklist: PayrollChecklist = {
      month,
      finalized: run?.status === 'finalized',
      hasDraft: run?.status === 'draft',
      needsRecalculation: false,
      employeeCount: demoEmployees.filter((e) => e.status === 'active').length,
      issues: [],
    };
    return ok(checklist);
  }

  if (path === '/api/payroll/processing' && method === 'GET') {
    return ok([...runs]);
  }
  if (path === '/api/payroll/processing' && method === 'POST') {
    const month = String(body['month'] ?? CURRENT_MONTH);
    const existingIdx = runs.findIndex((r) => r.month === month);
    if (existingIdx >= 0 && runs[existingIdx].status === 'finalized') {
      return fail(409, 'Payroll run for this month is already finalized.');
    }
    const slips = buildSlipsForMonth(month, runs.length + 1);
    const rev = existingIdx >= 0 ? runs[existingIdx].revision + 1 : 1;
    const id = existingIdx >= 0 ? runs[existingIdx]._id : nextId('run');
    const created = summarizeRun(id, month, 'draft', rev, slips);
    if (existingIdx >= 0) runs[existingIdx] = created;
    else runs.unshift(created);
    runSlips.set(created._id, slips);
    return ok(created);
  }
  const runDetailMatch = /^\/api\/payroll\/processing\/([^/]+)$/.exec(path);
  if (runDetailMatch && method === 'GET') {
    const run = runs.find((r) => r._id === runDetailMatch[1]);
    if (!run) return fail(404, 'Payroll run not found');
    const slips = runSlips.get(run._id) ?? [];
    const details: RunDetails = {
      ...run,
      slips,
      comparison: buildComparison(run, slips),
      finalizationIssues: [],
      needsRecalculation: false,
    };
    return ok(details);
  }
  const finalizeMatch = /^\/api\/payroll\/processing\/([^/]+)\/finalize$/.exec(path);
  if (finalizeMatch && method === 'PUT') {
    const run = runs.find((r) => r._id === finalizeMatch[1]);
    if (!run) return fail(404, 'Payroll run not found');
    run.status = 'finalized';
    run.finalizedAt = new Date().toISOString();
    return ok({ ...run });
  }
  const discardMatch = /^\/api\/payroll\/processing\/([^/]+)\/discard$/.exec(path);
  if (discardMatch && method === 'PUT') {
    const idx = runs.findIndex((r) => r._id === discardMatch[1]);
    if (idx === -1) return fail(404, 'Payroll run not found');
    if (runs[idx].status === 'finalized') return fail(409, 'Finalized runs cannot be discarded.');
    runSlips.delete(runs[idx]._id);
    runs.splice(idx, 1);
    return ok({ discarded: true });
  }

  if (path === '/api/payroll/salary-slips' && method === 'GET') {
    const finalizedRuns = runs.filter((r) => r.status === 'finalized');
    const allSlips: SlipSummary[] = finalizedRuns.flatMap((r) =>
      (runSlips.get(r._id) ?? []).map(({ _id, month, employeeId, employeeCode, employeeName, grossMinor, deductionsMinor, netMinor }) => ({
        _id,
        month,
        employeeId,
        employeeCode,
        employeeName,
        grossMinor,
        deductionsMinor,
        netMinor,
      })),
    );
    return ok(allSlips);
  }
  const slipMatch = /^\/api\/payroll\/salary-slips\/([^/]+)$/.exec(path);
  if (slipMatch && method === 'GET') {
    for (const list of runSlips.values()) {
      const found = list.find((s) => s._id === slipMatch[1]);
      if (found) return ok(found);
    }
    return fail(404, 'Salary slip not found');
  }

  if (path === '/api/payroll/salary-payments' && method === 'GET') {
    const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');
    const month = query.get('month') ?? PREV_MONTH;
    const run = runs.find((r) => r.month === month);
    if (!run || run.status !== 'finalized') {
      const batch: PaymentBatch = { month, status: 'not_finalized', paid: 0, remaining: 0, rows: [] };
      return ok(batch);
    }
    const slips = runSlips.get(run._id) ?? [];
    const rows = slips.map((s) => {
      const payment = slipPayments.get(s._id) ?? null;
      const status =
        s.netMinor <= 0 ? ('no_payment_due' as const) : payment ? ('paid' as const) : ('unpaid' as const);
      return {
        _id: s._id,
        employeeId: s.employeeId,
        employeeName: s.employeeName,
        employeeCode: s.employeeCode,
        netMinor: s.netMinor,
        status,
        payment,
      };
    });
    const paid = rows.filter((r) => r.status === 'paid').length;
    const remaining = rows.filter((r) => r.status === 'unpaid').length;
    const batch: PaymentBatch = {
      month,
      status: remaining === 0 ? 'complete' : paid > 0 ? 'partial' : 'pending',
      paid,
      remaining,
      rows,
    };
    return ok(batch);
  }
  if (path === '/api/payroll/salary-payments' && method === 'POST') {
    const slipIds = Array.isArray(body['slipIds']) ? (body['slipIds'] as string[]) : [];
    const payment: PaymentDetails = {
      paidOn: String(body['paidOn'] ?? new Date().toISOString().slice(0, 10)),
      reference: String(body['reference'] ?? nextCode('PAY')),
      mode: (body['mode'] as SalaryPaymentMode) || 'bank_transfer',
    };
    let recorded = 0;
    let alreadyRecorded = 0;
    for (const id of slipIds) {
      if (slipPayments.has(id)) {
        alreadyRecorded += 1;
      } else {
        slipPayments.set(id, { ...payment });
        recorded += 1;
      }
    }
    return ok({ recorded, alreadyRecorded });
  }

  return null;
}
