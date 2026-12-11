import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  CreatePaymentPayload,
  PaymentLedgerItem,
  PaymentLedgerResponse,
  PaymentOptionsResponse,
} from '../interface/payments';
import { round2 } from '../utils/gst';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';
import type { DemoDatabase } from './demo-seed';

const standalonePayments: PaymentLedgerItem[] = [];
let standaloneSeeded = false;

function ensureStandalonePaymentsSeeded(db: DemoDatabase): void {
  if (standaloneSeeded) return;
  standaloneSeeded = true;
  const modes: PaymentLedgerItem['mode'][] = ['neft', 'rtgs', 'imps', 'upi', 'cheque', 'bank_transfer'];
  for (let i = 1; i <= 32; i++) {
    const isIncoming = i % 2 === 1;
    const cust = db.customers.length ? db.customers[i % db.customers.length] : undefined;
    const vend = db.vendors.length ? db.vendors[i % db.vendors.length] : undefined;
    const d = new Date();
    d.setDate(d.getDate() - 32 + i);
    standalonePayments.push({
      id: `pay-seed-${i}`,
      paymentNumber: `PAY-2026-${String(i).padStart(4, '0')}`,
      direction: isIncoming ? 'in' : 'out',
      sourceType: 'standalone',
      paymentDate: d.toISOString(),
      amount: 15000 + i * 2750,
      mode: modes[i % modes.length],
      referenceNumber: `REF-2026-${4000 + i}`,
      partyKind: isIncoming ? 'customer' : 'vendor',
      partyId: isIncoming ? cust?._id : vend?._id,
      partyName: isIncoming ? cust?.name || 'Advance Customer Receipt' : vend?.name || 'Supplier Payment',
      notes: isIncoming ? 'On-account customer advance receipt' : 'Supplier / freight settlement',
      recordedBy: 'Finance Team',
      deletable: true,
    });
  }
}

export function handlePaymentsDemoRoute(
  path: string,
  method: string,
  body: Record<string, unknown>,
  db: DemoDatabase,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  ensureStandalonePaymentsSeeded(db);
  const { ok, fail, nextId, nextCode, actorName } = h;

  if (path === '/api/payments' && method === 'GET') {
    const items: PaymentLedgerItem[] = [];

    for (const inv of db.invoices) {
      const partyName = inv.customerSnapshot.companyName || inv.customerSnapshot.name || 'Customer';
      (inv.payments ?? []).forEach((p, idx) => {
        items.push({
          id: `si:${inv._id}:${idx}`,
          paymentNumber: `${inv.invoiceNumber}-P${idx + 1}`,
          direction: 'in',
          sourceType: 'sales_invoice',
          paymentDate: p.paymentDate,
          amount: round2(p.amount),
          mode: p.mode,
          referenceNumber: p.referenceNumber ?? '',
          partyKind: 'customer',
          partyId: inv.customerId,
          partyName,
          invoiceId: inv._id,
          invoiceNumber: inv.invoiceNumber,
          invoiceStatus: inv.status,
          invoiceTotal: inv.totals.grandTotal,
          invoiceBalanceDue: inv.balanceDue,
          notes: p.notes ?? '',
          recordedBy: p.recordedBy ?? 'Administrator',
          deletable: false,
        });
      });
    }

    for (const inv of db.purchaseInvoices) {
      const partyName = inv.vendorSnapshot.companyName || inv.vendorSnapshot.name || 'Vendor';
      (inv.payments ?? []).forEach((p, idx) => {
        items.push({
          id: `pi:${inv._id}:${idx}`,
          paymentNumber: `${inv.invoiceNumber}-P${idx + 1}`,
          direction: 'out',
          sourceType: 'purchase_invoice',
          paymentDate: p.paymentDate,
          amount: round2(p.amount),
          mode: p.mode,
          referenceNumber: p.referenceNumber ?? '',
          partyKind: 'vendor',
          partyId: inv.vendorId,
          partyName,
          invoiceId: inv._id,
          invoiceNumber: inv.invoiceNumber,
          invoiceStatus: inv.status,
          invoiceTotal: inv.totals.grandTotal,
          invoiceBalanceDue: inv.balanceDue,
          notes: p.notes ?? '',
          recordedBy: p.recordedBy ?? 'Administrator',
          deletable: false,
        });
      });
    }

    items.push(...standalonePayments);
    items.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());

    const inRows = items.filter((r) => r.direction === 'in');
    const outRows = items.filter((r) => r.direction === 'out');
    const totalIn = round2(inRows.reduce((s, r) => s + r.amount, 0));
    const totalOut = round2(outRows.reduce((s, r) => s + r.amount, 0));

    const response: PaymentLedgerResponse = {
      items,
      summary: {
        totalIn,
        totalOut,
        netCashFlow: round2(totalIn - totalOut),
        countIn: inRows.length,
        countOut: outRows.length,
        totalCount: items.length,
      },
    };
    return ok(response);
  }

  if (path === '/api/payments/options' && method === 'GET') {
    const response: PaymentOptionsResponse = {
      salesInvoices: db.invoices
        .filter((inv) => inv.status !== 'cancelled' && inv.balanceDue > 0)
        .map((inv) => ({
          _id: inv._id,
          invoiceNumber: inv.invoiceNumber,
          partyId: inv.customerId,
          partyName: inv.customerSnapshot.companyName || inv.customerSnapshot.name,
          invoiceDate: inv.invoiceDate,
          dueDate: inv.dueDate,
          grandTotal: inv.totals.grandTotal,
          balanceDue: inv.balanceDue,
          status: inv.status,
        })),
      purchaseInvoices: db.purchaseInvoices
        .filter((inv) => inv.status !== 'cancelled' && inv.balanceDue > 0)
        .map((inv) => ({
          _id: inv._id,
          invoiceNumber: inv.invoiceNumber,
          vendorInvoiceNumber: inv.vendorInvoiceNumber,
          partyId: inv.vendorId,
          partyName: inv.vendorSnapshot.companyName || inv.vendorSnapshot.name,
          invoiceDate: inv.invoiceDate,
          dueDate: inv.dueDate,
          grandTotal: inv.totals.grandTotal,
          balanceDue: inv.balanceDue,
          status: inv.status,
        })),
      customers: db.customers
        .filter((c) => c.status === 'active')
        .map((c) => ({ _id: c._id, code: c.customerCode, name: c.companyName || c.name })),
      vendors: db.vendors
        .filter((v) => v.status === 'active')
        .map((v) => ({ _id: v._id, code: v.vendorCode, name: v.companyName || v.name })),
    };
    return ok(response);
  }

  if (path === '/api/payments' && method === 'POST') {
    const dto = body as unknown as CreatePaymentPayload;
    const amount = round2(Number(dto.amount ?? 0));
    if (!(amount > 0)) return fail(400, 'Payment amount must be positive.');
    const actor = actorName();

    if (dto.direction === 'in' && dto.invoiceId) {
      const inv = db.invoices.find((row) => row._id === dto.invoiceId);
      if (!inv) return fail(404, 'Sales invoice not found');
      if (amount > inv.balanceDue + 0.01) {
        return fail(400, 'Payment amount cannot exceed sales invoice balance due.');
      }
      const ref = (dto.referenceNumber ?? '').trim().toUpperCase();
      if (!ref) return fail(400, 'Payment reference is required for Sales Invoice payments.');
      inv.payments.push({
        paymentDate: dto.paymentDate,
        amount,
        mode: dto.mode,
        referenceNumber: ref,
        notes: dto.notes ?? '',
        recordedBy: actor,
      });
      inv.amountPaid = round2(inv.amountPaid + amount);
      inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.creditedAmount));
      inv.status = inv.balanceDue <= 0.01 ? 'paid' : 'partially_paid';
      const idx = inv.payments.length - 1;
      return ok<PaymentLedgerItem>({
        id: `si:${inv._id}:${idx}`,
        paymentNumber: `${inv.invoiceNumber}-P${idx + 1}`,
        direction: 'in',
        sourceType: 'sales_invoice',
        paymentDate: dto.paymentDate,
        amount,
        mode: dto.mode,
        referenceNumber: ref,
        partyKind: 'customer',
        partyId: inv.customerId,
        partyName: inv.customerSnapshot.companyName || inv.customerSnapshot.name,
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        invoiceStatus: inv.status,
        invoiceTotal: inv.totals.grandTotal,
        invoiceBalanceDue: inv.balanceDue,
        notes: dto.notes ?? '',
        recordedBy: actor,
        deletable: false,
      });
    }

    if (dto.direction === 'out' && dto.invoiceId) {
      const inv = db.purchaseInvoices.find((row) => row._id === dto.invoiceId);
      if (!inv) return fail(404, 'Purchase invoice not found');
      if (amount > inv.balanceDue + 0.01) {
        return fail(400, 'Payment amount cannot exceed purchase invoice balance due.');
      }
      const ref = (dto.referenceNumber ?? '').trim().toUpperCase();
      inv.payments.push({
        paymentDate: dto.paymentDate,
        amount,
        mode: dto.mode,
        referenceNumber: ref,
        notes: dto.notes ?? '',
        recordedBy: actor,
      });
      inv.amountPaid = round2(inv.amountPaid + amount);
      inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.debitedAmount));
      inv.status = inv.balanceDue <= 0.01 ? 'paid' : 'partially_paid';
      const idx = inv.payments.length - 1;
      return ok<PaymentLedgerItem>({
        id: `pi:${inv._id}:${idx}`,
        paymentNumber: `${inv.invoiceNumber}-P${idx + 1}`,
        direction: 'out',
        sourceType: 'purchase_invoice',
        paymentDate: dto.paymentDate,
        amount,
        mode: dto.mode,
        referenceNumber: ref,
        partyKind: 'vendor',
        partyId: inv.vendorId,
        partyName: inv.vendorSnapshot.companyName || inv.vendorSnapshot.name,
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        invoiceStatus: inv.status,
        invoiceTotal: inv.totals.grandTotal,
        invoiceBalanceDue: inv.balanceDue,
        notes: dto.notes ?? '',
        recordedBy: actor,
        deletable: false,
      });
    }

    let partyName = (dto.partyName ?? '').trim();
    let partyKind: PaymentLedgerItem['partyKind'] = 'other';
    if (dto.partyId) {
      if (dto.direction === 'in') {
        const cust = db.customers.find((c) => c._id === dto.partyId);
        if (!cust) return fail(404, 'Selected customer not found');
        partyName = cust.companyName || cust.name;
        partyKind = 'customer';
      } else {
        const vend = db.vendors.find((v) => v._id === dto.partyId);
        if (!vend) return fail(404, 'Selected vendor not found');
        partyName = vend.companyName || vend.name;
        partyKind = 'vendor';
      }
    }
    if (!partyName) return fail(400, 'Select a party or enter a payee/payer name.');

    const created: PaymentLedgerItem = {
      id: nextId('pay'),
      paymentNumber: nextCode(dto.direction === 'in' ? 'PAY-IN' : 'PAY-OUT'),
      direction: dto.direction,
      sourceType: 'standalone',
      paymentDate: dto.paymentDate,
      amount,
      mode: dto.mode,
      referenceNumber: (dto.referenceNumber ?? '').trim().toUpperCase(),
      partyKind,
      partyId: dto.partyId,
      partyName,
      notes: (dto.notes ?? '').trim(),
      recordedBy: actor,
      deletable: true,
    };
    standalonePayments.unshift(created);
    return ok(created);
  }

  if (path.startsWith('/api/payments/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const idx = standalonePayments.findIndex((p) => p.id === id);
    if (idx === -1) return fail(404, 'Standalone payment entry not found');
    standalonePayments.splice(idx, 1);
    return ok({ deleted: true });
  }

  return null;
}
