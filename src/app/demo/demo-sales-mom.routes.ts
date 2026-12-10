import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  CreditClearanceStatus,
  CreditNoteHistoryResponse,
  CustomerActivityLogEntry,
  CustomerCreditSummary,
  CustomerPaymentHistoryItem,
  CustomerRecord,
  CustomerRemarkCategory,
  CustomerRemarkRecord,
  QuotationCreditReviewResponse,
  QuotationRecord,
} from '../interface/sales';
import { round2 } from '../utils/gst';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';
import type { DemoDatabase } from './demo-seed';

const remarksStore: CustomerRemarkRecord[] = [];
let initializedDefaults = false;

function ensureDefaults(db: DemoDatabase): void {
  if (initializedDefaults) return;
  initializedDefaults = true;
  db.customers.forEach((c, idx) => {
    if (!c.creditClearanceStatus) {
      c.creditClearanceStatus = idx === 0 ? 'cleared' : 'pending';
      c.creditClearedBy = idx === 0 ? 'Thakshiny (MD)' : '';
      c.creditClearedAt = idx === 0 ? '2026-12-08T10:30:00.000Z' : undefined;
      c.creditClearanceRemarks = idx === 0 ? 'Cleared for Q4 orders within sanctioned limit' : '';
    }
  });
  db.quotations.forEach((q) => {
    if (!q.creditClearanceStatus) {
      q.creditClearanceStatus = q.status === 'converted' ? 'cleared' : 'pending';
      if (q.creditClearanceStatus === 'cleared') {
        q.creditClearedBy = 'Thakshiny (MD)';
        q.creditClearedAt = '2026-12-08T10:30:00.000Z';
      }
    }
  });
  const firstCustomer = db.customers[0];
  const firstCn = db.creditNotes[0];
  if (firstCustomer) {
    remarksStore.push({
      _id: 'rem-demo-1',
      customerId: firstCustomer._id,
      creditNoteId: firstCn?._id,
      creditNoteNumber: firstCn?.creditNoteNumber ?? '',
      quotationNumber: '',
      category: 'payment_followup',
      remark: 'Customer committed to settle remaining balance on the next billing cycle.',
      followUpDate: '2026-12-15',
      createdBy: 'Thakshiny (MD)',
      createdByRole: 'Management',
      createdAt: '2026-12-09T11:15:00.000Z',
    });
  }
}

export function buildCustomerCreditSummary(
  cust: CustomerRecord,
  db: DemoDatabase,
): CustomerCreditSummary {
  const openInvoices = db.invoices.filter(
    (inv) =>
      inv.customerId === cust._id &&
      ['unpaid', 'issued', 'partially_paid', 'overdue'].includes(inv.status),
  );
  const now = Date.now();
  const invBal = round2(openInvoices.reduce((s, inv) => s + (inv.balanceDue ?? 0), 0));
  const overdue = openInvoices.filter(
    (inv) =>
      inv.balanceDue > 0 &&
      (inv.status === 'overdue' || (inv.dueDate && new Date(inv.dueDate).getTime() < now)),
  );
  const overdueAmount = round2(overdue.reduce((s, inv) => s + (inv.balanceDue ?? 0), 0));
  const outstandingBalance = round2((cust.openingBalance ?? 0) + invBal);
  const creditUtilizationPercent =
    cust.creditLimit > 0 ? round2((outstandingBalance / cust.creditLimit) * 100) : 0;

  return {
    customerId: cust._id,
    customerName: cust.companyName || cust.name,
    customerStatus: cust.status,
    creditLimit: cust.creditLimit ?? 0,
    outstandingBalance,
    creditUtilizationPercent,
    openInvoicesCount: openInvoices.length,
    overdueInvoicesCount: overdue.length,
    overdueAmount,
    creditClearanceStatus: cust.creditClearanceStatus ?? 'pending',
    creditClearedBy: cust.creditClearedBy ?? '',
    creditClearedAt: cust.creditClearedAt,
    creditClearanceRemarks: cust.creditClearanceRemarks ?? '',
  };
}

export function buildCustomerPaymentHistory(
  customerId: string,
  db: DemoDatabase,
): CustomerPaymentHistoryItem[] {
  const items: CustomerPaymentHistoryItem[] = [];
  for (const inv of db.invoices) {
    if (inv.customerId !== customerId || inv.status === 'cancelled') continue;
    (inv.payments ?? []).forEach((p, idx) => {
      items.push({
        id: `si:${inv._id}:${idx}`,
        sourceType: 'sales_invoice',
        paymentNumber: `${inv.invoiceNumber}-P${idx + 1}`,
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        invoiceStatus: inv.status,
        invoiceTotal: round2(inv.totals.grandTotal),
        invoiceBalanceDue: round2(inv.balanceDue),
        paymentDate: p.paymentDate,
        amount: round2(p.amount),
        mode: p.mode,
        referenceNumber: p.referenceNumber ?? '',
        notes: p.notes ?? '',
        recordedBy: p.recordedBy ?? 'Administrator',
      });
    });
  }
  items.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
  return items;
}

export function buildCustomerActivityLog(
  customerId: string,
  db: DemoDatabase,
): { remarks: CustomerRemarkRecord[]; paymentHistory: CustomerPaymentHistoryItem[]; activityLog: CustomerActivityLogEntry[] } {
  const remarks = remarksStore
    .filter((r) => r.customerId === customerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const paymentHistory = buildCustomerPaymentHistory(customerId, db);
  const activityLog: CustomerActivityLogEntry[] = [
    ...remarks.map((r) => ({
      id: `rem:${r._id}`,
      kind: 'remark' as const,
      timestamp: r.createdAt,
      title:
        r.category === 'payment_followup'
          ? 'Payment follow-up remark'
          : r.category === 'credit_clearance'
            ? 'Credit clearance decision'
            : 'Management remark',
      subtitle: r.creditNoteNumber
        ? `Credit Note ${r.creditNoteNumber}`
        : r.quotationNumber
          ? `Quotation ${r.quotationNumber}`
          : 'Customer Profile',
      category: r.category,
      remark: r.remark,
      followUpDate: r.followUpDate,
      linkedNumber: r.creditNoteNumber || r.quotationNumber || undefined,
      actor: r.createdBy,
      actorRole: r.createdByRole,
    })),
    ...paymentHistory.map((p) => ({
      id: `pay:${p.id}`,
      kind: 'payment' as const,
      timestamp: p.paymentDate,
      title: `Payment received (${p.paymentNumber})`,
      subtitle: `Against ${p.invoiceNumber}`,
      category: p.sourceType,
      amount: p.amount,
      mode: p.mode,
      referenceNumber: p.referenceNumber,
      linkedNumber: p.invoiceNumber,
      remark: p.notes || undefined,
      actor: p.recordedBy,
    })),
  ];
  activityLog.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return { remarks, paymentHistory, activityLog };
}

export function handleSalesMomDemoRoute(
  path: string,
  method: string,
  body: Record<string, unknown>,
  db: DemoDatabase,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  ensureDefaults(db);
  const { ok, fail, nextId, actorName } = h;

  const custClearMatch = /^\/api\/sales\/customers\/([^/]+)\/credit-clearance$/.exec(path);
  if (custClearMatch && method === 'POST') {
    const cust = db.customers.find((c) => c._id === custClearMatch[1]);
    if (!cust) return fail(404, 'Customer not found');
    const status = (body['status'] as CreditClearanceStatus) ?? 'pending';
    const remarks = String(body['remarks'] ?? '').trim();
    if (status === 'rejected' && !remarks) {
      return fail(400, 'Provide remarks explaining why credit clearance is held or rejected.');
    }
    const now = new Date().toISOString();
    cust.creditClearanceStatus = status;
    cust.creditClearedBy = status === 'pending' ? '' : actorName();
    cust.creditClearedAt = status === 'pending' ? undefined : now;
    cust.creditClearanceRemarks = remarks;
    remarksStore.unshift({
      _id: nextId('rem'),
      customerId: cust._id,
      creditNoteNumber: '',
      quotationNumber: '',
      category: 'credit_clearance',
      remark: remarks ? `Customer credit ${status}: ${remarks}` : `Customer credit ${status}`,
      createdBy: actorName(),
      createdByRole: 'Management',
      createdAt: now,
    });
    return ok({ ...cust });
  }

  const custRemarkMatch = /^\/api\/sales\/customers\/([^/]+)\/remarks$/.exec(path);
  if (custRemarkMatch && method === 'POST') {
    const cust = db.customers.find((c) => c._id === custRemarkMatch[1]);
    if (!cust) return fail(404, 'Customer not found');
    const remark = String(body['remark'] ?? '').trim();
    if (remark.length < 2) return fail(400, 'Enter a remark of at least 2 characters');
    const created: CustomerRemarkRecord = {
      _id: nextId('rem'),
      customerId: cust._id,
      creditNoteNumber: '',
      quotationNumber: '',
      category: (body['category'] as CustomerRemarkCategory) ?? 'general',
      remark,
      followUpDate: body['followUpDate'] ? String(body['followUpDate']) : undefined,
      createdBy: actorName(),
      createdByRole: 'Management',
      createdAt: new Date().toISOString(),
    };
    remarksStore.unshift(created);
    return ok(created);
  }

  const quoteReviewMatch = /^\/api\/sales\/quotations\/([^/]+)\/credit-review$/.exec(path);
  if (quoteReviewMatch && method === 'GET') {
    const q = db.quotations.find((x) => x._id === quoteReviewMatch[1]);
    if (!q) return fail(404, 'Quotation not found');
    const cust = db.customers.find((c) => c._id === q.customerId);
    if (!cust) return fail(404, 'Customer not found');
    const summary = buildCustomerCreditSummary(cust, db);
    const response: QuotationCreditReviewResponse = {
      quotationId: q._id,
      quotationNumber: q.quotationNumber,
      quotationTotal: q.totals.grandTotal,
      creditClearanceStatus: q.creditClearanceStatus ?? 'pending',
      creditClearedBy: q.creditClearedBy ?? '',
      creditClearedAt: q.creditClearedAt,
      creditClearanceRemarks: q.creditClearanceRemarks ?? '',
      customerSummary: summary,
      projectedOutstanding: round2(summary.outstandingBalance + q.totals.grandTotal),
    };
    return ok(response);
  }

  const quoteClearMatch = /^\/api\/sales\/quotations\/([^/]+)\/credit-clearance$/.exec(path);
  if (quoteClearMatch && method === 'POST') {
    const q: QuotationRecord | undefined = db.quotations.find((x) => x._id === quoteClearMatch[1]);
    if (!q) return fail(404, 'Quotation not found');
    const status = (body['status'] as CreditClearanceStatus) ?? 'pending';
    const remarks = String(body['remarks'] ?? '').trim();
    if (status === 'rejected' && !remarks) {
      return fail(400, 'Provide remarks explaining why credit clearance is held or rejected.');
    }
    const now = new Date().toISOString();
    q.creditClearanceStatus = status;
    q.creditClearedBy = status === 'pending' ? '' : actorName();
    q.creditClearedAt = status === 'pending' ? undefined : now;
    q.creditClearanceRemarks = remarks;
    remarksStore.unshift({
      _id: nextId('rem'),
      customerId: q.customerId,
      quotationId: q._id,
      quotationNumber: q.quotationNumber,
      creditNoteNumber: '',
      category: 'credit_clearance',
      remark: remarks
        ? `Credit ${status} for ${q.quotationNumber}: ${remarks}`
        : `Credit ${status} for ${q.quotationNumber}`,
      createdBy: actorName(),
      createdByRole: 'Management',
      createdAt: now,
    });
    return ok({ ...q });
  }

  const cnHistoryMatch = /^\/api\/sales\/credit-notes\/([^/]+)\/history$/.exec(path);
  if (cnHistoryMatch && method === 'GET') {
    const cn = db.creditNotes.find((x) => x._id === cnHistoryMatch[1]);
    if (!cn) return fail(404, 'Credit note not found');
    const { remarks, paymentHistory } = buildCustomerActivityLog(cn.customerId, db);
    const response: CreditNoteHistoryResponse = {
      creditNoteId: cn._id,
      creditNoteNumber: cn.creditNoteNumber,
      customerId: cn.customerId,
      paymentHistory,
      remarks,
    };
    return ok(response);
  }

  const cnRemarkMatch = /^\/api\/sales\/credit-notes\/([^/]+)\/remarks$/.exec(path);
  if (cnRemarkMatch && method === 'POST') {
    const cn = db.creditNotes.find((x) => x._id === cnRemarkMatch[1]);
    if (!cn) return fail(404, 'Credit note not found');
    const remark = String(body['remark'] ?? '').trim();
    if (remark.length < 2) return fail(400, 'Enter a follow-up remark of at least 2 characters');
    const created: CustomerRemarkRecord = {
      _id: nextId('rem'),
      customerId: cn.customerId,
      creditNoteId: cn._id,
      creditNoteNumber: cn.creditNoteNumber,
      quotationNumber: '',
      category: (body['category'] as CustomerRemarkCategory) ?? 'payment_followup',
      remark,
      followUpDate: body['followUpDate'] ? String(body['followUpDate']) : undefined,
      createdBy: actorName(),
      createdByRole: 'Management',
      createdAt: new Date().toISOString(),
    };
    remarksStore.unshift(created);
    return ok(created);
  }

  return null;
}
