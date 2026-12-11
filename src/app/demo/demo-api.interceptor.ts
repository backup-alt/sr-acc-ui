import { HttpErrorResponse, HttpResponse, type HttpInterceptorFn } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import type { SessionUser } from '../interface/access';
import type {
  CreditNoteRecord,
  CustomerRecord,
  DeliveryChallanRecord,
  QuotationRecord,
  SalesInvoiceRecord,
  SalesOrderRecord,
  SalesReturnRecord,
  TaxLineItemInput,
  WorkOrderRecord,
} from '../interface/sales';
import { computeGstPreview, resolveStateName, round2 } from '../utils/gst';
import { handleEmployeesDemoRoute } from './demo-employees.routes';
import { handleFinishedGoodsDemoRoute } from './demo-finished-goods.routes';
import { handleManufacturingDemoRoute } from './demo-manufacturing.routes';
import { handlePaymentsDemoRoute } from './demo-payments.routes';
import { handlePayrollDemoRoute } from './demo-payroll.routes';
import { handlePurchaseAndStocksDemoRoute } from './demo-purchase-stocks.routes';
import {
  buildCustomerActivityLog,
  buildCustomerCreditSummary,
  handleSalesMomDemoRoute,
} from './demo-sales-mom.routes';
import {
  handlePublicQrDemoRoute,
  handlePublicQrItemDemoRoute,
  handleStockBatchDemoRoute,
} from './demo-stock-batches.routes';
import { buildCustomerSnapshot, createDemoDatabase } from './demo-seed';
import { handleWorkflowDemoRoute } from './demo-workflow.routes';

const db = createDemoDatabase();

const DEMO_SESSION_KEY = 'sr_resins_demo_session';

const DEMO_ACCOUNTS: Array<{
  identifiers: string[];
  password: string;
  user: SessionUser;
}> = [
  {
    identifiers: ['admin@srresins.in', '9840000000'],
    password: 'Admin@123',
    user: {
      _id: 'demo-admin',
      name: 'Administrator',
      mobile: '9840000000',
      email: 'admin@srresins.in',
      s: 'A',
      createdAt: new Date().toISOString(),
      role: {
        _id: 'role-admin',
        name: 'admin',
        label: 'Administrator',
        scopes: [
          'sales:read',
          'sales:write',
          'sales:update',
          'sales:delete',
          'purchase:read',
          'purchase:write',
          'purchase:update',
          'purchase:delete',
          'manufacturing:read',
          'manufacturing:write',
          'manufacturing:update',
          'manufacturing:delete',
          'finished_goods:read',
          'finished_goods:write',
          'finished_goods:update',
          'finished_goods:approve',
          'finished_goods:delete',
          'employees:read',
          'employees:write',
          'employees:update',
          'employees:approve',
          'payroll:read',
          'payroll:write',
          'payroll:update',
          'payroll:finalize',
          'payroll:pay',
          'management:credit_clear',
          'management:remarks',
          'user:read',
          'user:write',
          'role:read',
        ],
        s: 'A',
      },
    },
  },
];

const DEMO_ROLES = [
  DEMO_ACCOUNTS[0].user.role,
  {
    _id: 'role-hr',
    name: 'hr_payroll',
    label: 'HR & Payroll Officer',
    scopes: [
      'employees:read',
      'employees:write',
      'employees:update',
      'employees:approve',
      'payroll:read',
      'payroll:write',
      'payroll:update',
      'payroll:finalize',
      'payroll:pay',
    ],
    s: 'A' as const,
  },
  {
    _id: 'role-accounts',
    name: 'accounts',
    label: 'Accounts & Purchase',
    scopes: ['sales:read', 'purchase:read', 'purchase:write', 'purchase:update', 'employees:read'],
    s: 'A' as const,
  },
];

function readSession(): SessionUser | null {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

function writeSession(user: SessionUser | null): void {
  try {
    if (user) {
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(DEMO_SESSION_KEY);
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function nextId(prefix: string): string {
  db.counters[prefix] = (db.counters[prefix] ?? 0) + 1;
  return `${prefix.toLowerCase()}-${db.counters[prefix]}-${Date.now().toString(36)}`;
}

function nextCode(prefix: string, yearScoped = true): string {
  db.counters[prefix] = (db.counters[prefix] ?? 0) + 1;
  const seq = String(db.counters[prefix]).padStart(4, '0');
  return yearScoped ? `${prefix}-2026-${seq}` : `${prefix}-${seq}`;
}

function ok<T>(body: T) {
  return of(new HttpResponse({ status: 200, body }));
}

function fail(status: number, message: string) {
  return throwError(() => new HttpErrorResponse({ status, error: { message } }));
}

function enrichCustomer(c: CustomerRecord): CustomerRecord {
  const activeInvoices = db.invoices.filter((i) => i.customerId === c._id && i.status !== 'cancelled');
  const totalInvoiced = round2(activeInvoices.reduce((s, i) => s + i.totals.grandTotal, 0));
  const totalCollected = round2(activeInvoices.reduce((s, i) => s + i.amountPaid, 0));
  const totalCredited = round2(activeInvoices.reduce((s, i) => s + i.creditedAmount, 0));
  const outstandingBalance = round2(
    (c.openingBalance ?? 0) + activeInvoices.reduce((s, i) => s + i.balanceDue, 0),
  );
  const creditUtilizationPercent =
    c.creditLimit > 0 ? round2((outstandingBalance / c.creditLimit) * 100) : 0;

  return {
    ...c,
    totalInvoiced,
    totalCollected,
    totalCredited,
    outstandingBalance,
    creditUtilizationPercent,
  };
}

export const demoApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) {
    return next(req);
  }

  const rawPath = req.url.split('?')[0];
  const path = rawPath
    .replace('/api/others/work-orders', '/api/sales/work-orders')
    .replace('/api/others/delivery-challans', '/api/sales/delivery-challans');
  const method = req.method.toUpperCase();
  const body = req.body instanceof FormData ? {} : ((req.body ?? {}) as Record<string, unknown>);

  // ── Session / Auth ─────────────────────────────────────────────────────────
  if (path === '/api/user/profile' && method === 'GET') {
    const session = readSession();
    if (!session) return fail(401, 'Authentication required');
    return ok(session);
  }
  if (path === '/api/auth/password/login' && method === 'POST') {
    const identifier = String(body['identifier'] ?? '').trim().toLowerCase();
    const password = String(body['password'] ?? '');
    const match = DEMO_ACCOUNTS.find(
      (acc) => acc.identifiers.includes(identifier) && acc.password === password,
    );
    if (!match) {
      return fail(401, 'Invalid credentials');
    }
    writeSession(match.user);
    return ok({ user: match.user });
  }
  if (path === '/api/security/logout' && method === 'POST') {
    writeSession(null);
    return ok({ ok: true });
  }

  const publicQrMatch = /^\/api\/others\/stocks\/qr\/([^/]+)$/.exec(path);
  if (publicQrMatch && method === 'GET') {
    const active = Boolean(readSession());
    return handlePublicQrDemoRoute(publicQrMatch[1], db, { ok, fail }, { authenticated: active, canUpdate: active });
  }

  const publicQrItemMatch = /^\/api\/others\/stocks\/qr-item\/([^/]+)$/.exec(path);
  if (publicQrItemMatch && method === 'GET') {
    const active = Boolean(readSession());
    return handlePublicQrItemDemoRoute(
      publicQrItemMatch[1],
      db,
      { ok, fail },
      { authenticated: active, canUpdate: active },
    );
  }

  if (!readSession()) {
    return fail(401, 'Authentication required');
  }

  if (path === '/api/role' && method === 'GET') {
    return ok({ data: DEMO_ROLES, total: DEMO_ROLES.length, page: 1, totalPages: 1 });
  }

  // ── Catalog ────────────────────────────────────────────────────────────────
  if (path === '/api/sales/catalog' && method === 'GET') {
    return ok(db.catalog);
  }

  const salesMomRoutes = handleSalesMomDemoRoute(path, method, body, db, {
    ok,
    fail,
    nextId,
    nextCode,
    actorName: () => readSession()?.name ?? 'Administrator',
  });
  if (salesMomRoutes) return salesMomRoutes;

  // ── Customers ──────────────────────────────────────────────────────────────
  if (path === '/api/sales/customers' && method === 'GET') {
    return ok(db.customers.map(enrichCustomer));
  }
  if (path.startsWith('/api/sales/customers/') && method === 'GET') {
    const id = path.split('/').pop()!;
    const cust = db.customers.find((c) => c._id === id);
    if (!cust) return fail(404, 'Customer not found');
    const { remarks, paymentHistory, activityLog } = buildCustomerActivityLog(id, db);
    return ok({
      customer: enrichCustomer(cust),
      quotations: db.quotations.filter((q) => q.customerId === id),
      orders: db.orders.filter((o) => o.customerId === id),
      invoices: db.invoices.filter((i) => i.customerId === id),
      creditNotes: db.creditNotes.filter((c) => c.customerId === id),
      paymentHistory,
      remarks,
      activityLog,
      creditSummary: buildCustomerCreditSummary(cust, db),
    });
  }
  if (path === '/api/sales/customers' && method === 'POST') {
    const created: CustomerRecord = {
      ...(body as unknown as CustomerRecord),
      _id: nextId('cust'),
      customerCode: nextCode('CUST', false),
    };
    db.customers.unshift(created);
    return ok(enrichCustomer(created));
  }
  if (path.startsWith('/api/sales/customers/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = db.customers.findIndex((c) => c._id === id);
    if (idx === -1) return fail(404, 'Customer not found');
    db.customers[idx] = { ...db.customers[idx], ...(body as Partial<CustomerRecord>) };
    return ok(enrichCustomer(db.customers[idx]));
  }
  if (path.startsWith('/api/sales/customers/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const hasDocs =
      db.quotations.some((q) => q.customerId === id) ||
      db.orders.some((o) => o.customerId === id) ||
      db.challans.some((c) => c.customerId === id) ||
      db.invoices.some((i) => i.customerId === id);
    if (hasDocs) {
      return fail(400, 'Customer has linked sales documents. Set status to Inactive instead of deleting.');
    }
    db.customers = db.customers.filter((c) => c._id !== id);
    return ok({ deleted: true });
  }

  // ── Quotations ─────────────────────────────────────────────────────────────
  if (path === '/api/sales/quotations' && method === 'GET') {
    return ok(db.quotations);
  }
  if (path === '/api/sales/quotations' && method === 'POST') {
    const cust = db.customers.find((c) => c._id === body['customerId']);
    if (!cust) return fail(404, 'Customer not found');
    const placeCode = String(body['placeOfSupplyCode'] || cust.billingAddress.stateCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const now = new Date().toISOString();
    const created: QuotationRecord = {
      _id: nextId('qt'),
      quotationNumber: nextCode('QT'),
      customerId: cust._id,
      customerSnapshot: buildCustomerSnapshot(cust),
      subject: String(body['subject'] ?? ''),
      enquiryRef: String(body['enquiryRef'] ?? ''),
      quotationDate: String(body['quotationDate'] ?? now),
      validUntil: body['validUntil'] ? String(body['validUntil']) : undefined,
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      currentVersion: 1,
      isRevised: false,
      status: (body['status'] as QuotationRecord['status']) || 'sent',
      lostReason: '',
      items: calc.items,
      totals: calc.totals,
      termsAndConditions: String(body['termsAndConditions'] ?? ''),
      notes: String(body['notes'] ?? ''),
      convertedSalesOrderNumber: '',
      updatedAt: now,
      versions: [
        {
          version: 1,
          savedAt: now,
          savedBy: readSession()?.name ?? 'Administrator',
          subject: String(body['subject'] ?? ''),
          validUntil: body['validUntil'] ? String(body['validUntil']) : undefined,
          placeOfSupply: resolveStateName(placeCode),
          placeOfSupplyCode: placeCode,
          items: calc.items,
          totals: calc.totals,
          freightCharges: calc.totals.freightCharges,
          packingCharges: calc.totals.packingCharges,
          termsAndConditions: String(body['termsAndConditions'] ?? ''),
          notes: String(body['notes'] ?? ''),
        },
      ],
    };
    db.quotations.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/quotations\/[^/]+\/revise$/.test(path) && method === 'PUT') {
    const id = path.split('/')[4];
    const q = db.quotations.find((x) => x._id === id);
    if (!q) return fail(404, 'Quotation not found');
    const placeCode = String(body['placeOfSupplyCode'] || q.placeOfSupplyCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const nextVer = q.currentVersion + 1;
    const now = new Date().toISOString();
    q.subject = String(body['subject'] ?? q.subject);
    q.validUntil = body['validUntil'] ? String(body['validUntil']) : undefined;
    q.placeOfSupplyCode = placeCode;
    q.placeOfSupply = resolveStateName(placeCode);
    q.items = calc.items;
    q.totals = calc.totals;
    q.termsAndConditions = String(body['termsAndConditions'] ?? '');
    q.notes = String(body['notes'] ?? '');
    q.currentVersion = nextVer;
    q.isRevised = true;
    q.status = 'revised';
    q.creditClearanceStatus = 'pending';
    q.creditClearedBy = '';
    q.creditClearedAt = undefined;
    q.creditClearanceRemarks = '';
    q.updatedAt = now;
    q.versions.push({
      version: nextVer,
      savedAt: now,
      savedBy: readSession()?.name ?? 'Administrator',
      subject: q.subject,
      validUntil: q.validUntil,
      placeOfSupply: q.placeOfSupply,
      placeOfSupplyCode: placeCode,
      items: calc.items,
      totals: calc.totals,
      freightCharges: calc.totals.freightCharges,
      packingCharges: calc.totals.packingCharges,
      termsAndConditions: q.termsAndConditions,
      notes: q.notes,
    });
    return ok({ ...q });
  }
  if (/^\/api\/sales\/quotations\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const q = db.quotations.find((x) => x._id === id);
    if (!q) return fail(404, 'Quotation not found');
    q.status = body['status'] as QuotationRecord['status'];
    q.lostReason = String(body['lostReason'] ?? '');
    return ok({ ...q });
  }
  if (/^\/api\/sales\/quotations\/[^/]+\/convert-to-order$/.test(path) && method === 'POST') {
    const id = path.split('/')[4];
    const q = db.quotations.find((x) => x._id === id);
    if (!q) return fail(404, 'Quotation not found');
    if (q.creditClearanceStatus !== 'cleared') {
      return fail(
        400,
        'Customer credit must be verified and cleared by Management before converting to a Sales Order.',
      );
    }
    const order: SalesOrderRecord = {
      _id: nextId('so'),
      orderNumber: nextCode('SO'),
      quotationId: q._id,
      quotationNumber: q.quotationNumber,
      quotationVersion: q.currentVersion,
      customerId: q.customerId,
      customerSnapshot: q.customerSnapshot,
      customerPoNumber: String(body['customerPoNumber'] ?? ''),
      orderDate: String(body['orderDate'] ?? new Date().toISOString()),
      placeOfSupply: q.placeOfSupply,
      placeOfSupplyCode: q.placeOfSupplyCode,
      priority: 'normal',
      status: 'in_production',
      items: q.items.map((i) => ({ ...i, producedQty: 0, dispatchedQty: 0, invoicedQty: 0 })),
      totals: q.totals,
      paymentTermsDays: 30,
      deliveryTerms: q.termsAndConditions,
      notes: q.notes,
      creditClearanceStatus: 'cleared',
      creditClearedBy: q.creditClearedBy || 'Management',
      creditClearedAt: q.creditClearedAt,
      creditClearanceRemarks: q.creditClearanceRemarks,
    };
    db.orders.unshift(order);
    q.status = 'converted';
    q.convertedSalesOrderId = order._id;
    q.convertedSalesOrderNumber = order.orderNumber;
    return ok({ quotation: { ...q }, salesOrder: order });
  }
  if (path.startsWith('/api/sales/quotations/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const q = db.quotations.find((x) => x._id === id);
    if (!q) return fail(404, 'Quotation not found');
    if (q.status === 'converted') return fail(400, 'Converted quotations cannot be deleted');
    db.quotations = db.quotations.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  // ── Sales Orders ───────────────────────────────────────────────────────────
  if (path === '/api/sales/orders' && method === 'GET') {
    return ok(db.orders);
  }
  if (path === '/api/sales/orders' && method === 'POST') {
    const cust = db.customers.find((c) => c._id === body['customerId']);
    if (!cust) return fail(404, 'Customer not found');
    if (cust.creditClearanceStatus !== 'cleared') {
      return fail(
        400,
        'Customer credit must be verified and cleared by Management before creating a Sales Order.',
      );
    }
    const placeCode = String(body['placeOfSupplyCode'] || cust.billingAddress.stateCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const created: SalesOrderRecord = {
      _id: nextId('so'),
      orderNumber: nextCode('SO'),
      quotationNumber: '',
      customerId: cust._id,
      customerSnapshot: buildCustomerSnapshot(cust),
      customerPoNumber: String(body['customerPoNumber'] ?? ''),
      orderDate: String(body['orderDate'] ?? new Date().toISOString()),
      expectedDeliveryDate: body['expectedDeliveryDate'] ? String(body['expectedDeliveryDate']) : undefined,
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      priority: (body['priority'] as SalesOrderRecord['priority']) || 'normal',
      status: 'in_production',
      items: calc.items.map((i) => ({ ...i, producedQty: 0, dispatchedQty: 0, invoicedQty: 0 })),
      totals: calc.totals,
      paymentTermsDays: cust.paymentTermsDays,
      deliveryTerms: String(body['deliveryTerms'] ?? ''),
      notes: String(body['notes'] ?? ''),
    };
    db.orders.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/orders\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const o = db.orders.find((x) => x._id === id);
    if (!o) return fail(404, 'Order not found');
    o.status = body['status'] as SalesOrderRecord['status'];
    return ok({ ...o });
  }
  if (path.startsWith('/api/sales/orders/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const o = db.orders.find((x) => x._id === id);
    if (!o) return fail(404, 'Order not found');
    const placeCode = String(body['placeOfSupplyCode'] || o.placeOfSupplyCode || '33');
    if (body['items']) {
      const calc = computeGstPreview(
        body['items'] as TaxLineItemInput[],
        placeCode,
        Number(body['freightCharges'] ?? o.totals.freightCharges),
        Number(body['packingCharges'] ?? o.totals.packingCharges),
      );
      o.items = calc.items.map((i, idx) => ({
        ...i,
        producedQty: o.items[idx]?.producedQty ?? 0,
        dispatchedQty: o.items[idx]?.dispatchedQty ?? 0,
        invoicedQty: o.items[idx]?.invoicedQty ?? 0,
      }));
      o.totals = calc.totals;
    }
    o.customerPoNumber = String(body['customerPoNumber'] ?? o.customerPoNumber);
    o.orderDate = String(body['orderDate'] ?? o.orderDate);
    o.expectedDeliveryDate = body['expectedDeliveryDate'] ? String(body['expectedDeliveryDate']) : undefined;
    o.priority = (body['priority'] as SalesOrderRecord['priority']) ?? o.priority;
    o.deliveryTerms = String(body['deliveryTerms'] ?? o.deliveryTerms);
    o.notes = String(body['notes'] ?? o.notes);
    return ok({ ...o });
  }
  if (path.startsWith('/api/sales/orders/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const linked =
      db.workOrders.some((w) => w.salesOrderId === id) ||
      db.challans.some((c) => c.salesOrderId === id) ||
      db.invoices.some((i) => i.salesOrderId === id);
    if (linked) return fail(400, 'Sales order has linked work orders, challans, or invoices and cannot be deleted.');
    db.orders = db.orders.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  // ── Work Orders ────────────────────────────────────────────────────────────
  if (path === '/api/sales/work-orders' && method === 'GET') {
    return ok(db.workOrders);
  }
  if (path === '/api/sales/work-orders' && method === 'POST') {
    const so = body['salesOrderId'] ? db.orders.find((o) => o._id === body['salesOrderId']) : undefined;
    const created: WorkOrderRecord = {
      _id: nextId('wo'),
      workOrderNumber: nextCode('WO'),
      salesOrderId: so?._id,
      salesOrderNumber: so?.orderNumber ?? '',
      customerId: so?.customerId,
      customerName: String(body['customerName'] || so?.customerSnapshot.name || 'Internal Stock'),
      orderType: (body['orderType'] as WorkOrderRecord['orderType']) || 'make_to_order',
      kettleOrLine: String(body['kettleOrLine'] ?? '12 MT Kettle - K1'),
      batchNumber: String(body['batchNumber'] || nextCode('BATCH')),
      supervisorName: String(body['supervisorName'] ?? ''),
      plannedStartDate: String(body['plannedStartDate'] ?? new Date().toISOString()),
      plannedEndDate: body['plannedEndDate'] ? String(body['plannedEndDate']) : undefined,
      priority: (body['priority'] as WorkOrderRecord['priority']) || 'normal',
      status: 'released',
      qcStatus: 'pending',
      items: (body['items'] as WorkOrderRecord['items']) || [],
      instructions: String(body['instructions'] ?? ''),
      delayReason: '',
      notes: String(body['notes'] ?? ''),
    };
    db.workOrders.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/work-orders\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const w = db.workOrders.find((x) => x._id === id);
    if (!w) return fail(404, 'Work order not found');
    w.status = body['status'] as WorkOrderRecord['status'];
    if (w.status === 'completed') {
      w.qcStatus = 'passed';
      w.items = w.items.map((i) => ({ ...i, completedQty: i.completedQty || i.plannedQty }));
    }
    return ok({ ...w });
  }
  if (/^\/api\/sales\/work-orders\/[^/]+\/qc$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const w = db.workOrders.find((x) => x._id === id);
    if (!w) return fail(404, 'Work order not found');
    w.qcStatus = body['qcStatus'] as WorkOrderRecord['qcStatus'];
    return ok({ ...w });
  }
  if (path.startsWith('/api/sales/work-orders/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = db.workOrders.findIndex((x) => x._id === id);
    if (idx === -1) return fail(404, 'Work order not found');
    db.workOrders[idx] = { ...db.workOrders[idx], ...(body as Partial<WorkOrderRecord>) };
    return ok(db.workOrders[idx]);
  }
  if (path.startsWith('/api/sales/work-orders/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const w = db.workOrders.find((x) => x._id === id);
    if (w?.status === 'completed') return fail(400, 'Completed work orders cannot be deleted');
    db.workOrders = db.workOrders.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  // ── Delivery Challans ──────────────────────────────────────────────────────
  if (path === '/api/sales/delivery-challans' && method === 'GET') {
    return ok(db.challans);
  }
  if (path === '/api/sales/delivery-challans' && method === 'POST') {
    const cust = db.customers.find((c) => c._id === body['customerId']);
    if (!cust) return fail(404, 'Customer not found');
    const so = body['salesOrderId'] ? db.orders.find((o) => o._id === body['salesOrderId']) : undefined;
    const created: DeliveryChallanRecord = {
      _id: nextId('dc'),
      challanNumber: nextCode('DC'),
      salesOrderId: so?._id,
      salesOrderNumber: so?.orderNumber ?? '',
      customerId: cust._id,
      customerSnapshot: buildCustomerSnapshot(cust),
      challanType: (body['challanType'] as DeliveryChallanRecord['challanType']) || 'supply',
      challanDate: String(body['challanDate'] ?? new Date().toISOString()),
      transporterName: String(body['transporterName'] ?? ''),
      vehicleNumber: String(body['vehicleNumber'] ?? '').toUpperCase(),
      driverName: String(body['driverName'] ?? ''),
      driverPhone: String(body['driverPhone'] ?? ''),
      lrNumber: String(body['lrNumber'] ?? ''),
      ewayBillNumber: String(body['ewayBillNumber'] ?? ''),
      totalPackages: Number(body['totalPackages'] ?? 0),
      grossWeightKg: Number(body['grossWeightKg'] ?? 0),
      tareWeightKg: Number(body['tareWeightKg'] ?? 0),
      netWeightKg: Number(body['netWeightKg'] ?? 0),
      status: 'dispatched',
      items: ((body['items'] as DeliveryChallanRecord['items']) || []).map((i) => ({ ...i, lineTotal: 0 })),
      linkedInvoiceNumber: '',
      deliveryAddress: String(body['deliveryAddress'] ?? ''),
      receiverName: String(body['receiverName'] ?? ''),
      remarks: String(body['remarks'] ?? ''),
    };
    db.challans.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/delivery-challans\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const dc = db.challans.find((x) => x._id === id);
    if (!dc) return fail(404, 'Delivery challan not found');
    dc.status = body['status'] as DeliveryChallanRecord['status'];
    return ok({ ...dc });
  }
  if (path.startsWith('/api/sales/delivery-challans/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = db.challans.findIndex((x) => x._id === id);
    if (idx === -1) return fail(404, 'Delivery challan not found');
    db.challans[idx] = { ...db.challans[idx], ...(body as Partial<DeliveryChallanRecord>) };
    return ok(db.challans[idx]);
  }
  if (path.startsWith('/api/sales/delivery-challans/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const dc = db.challans.find((x) => x._id === id);
    if (dc?.status === 'invoiced') return fail(400, 'Invoiced delivery challans cannot be deleted');
    db.challans = db.challans.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  // ── Sales Invoices ─────────────────────────────────────────────────────────
  if (path === '/api/sales/invoices' && method === 'GET') {
    return ok(db.invoices);
  }
  if (path === '/api/sales/invoices' && method === 'POST') {
    const cust = db.customers.find((c) => c._id === body['customerId']);
    if (!cust) return fail(404, 'Customer not found');
    const placeCode = String(body['placeOfSupplyCode'] || cust.billingAddress.stateCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const invDate = String(body['invoiceDate'] ?? new Date().toISOString());
    const due = body['dueDate']
      ? String(body['dueDate'])
      : new Date(new Date(invDate).getTime() + cust.paymentTermsDays * 86400000).toISOString();
    const dcIds = (body['deliveryChallanIds'] as string[]) || [];
    const created: SalesInvoiceRecord = {
      _id: nextId('inv'),
      invoiceNumber: nextCode('INV'),
      salesOrderId: body['salesOrderId'] ? String(body['salesOrderId']) : undefined,
      salesOrderNumber: db.orders.find((o) => o._id === body['salesOrderId'])?.orderNumber ?? '',
      deliveryChallanIds: dcIds,
      deliveryChallanNumbers: db.challans.filter((c) => dcIds.includes(c._id)).map((c) => c.challanNumber),
      customerId: cust._id,
      customerSnapshot: buildCustomerSnapshot(cust),
      invoiceDate: invDate,
      dueDate: due,
      paymentTermsDays: cust.paymentTermsDays,
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      customerPoNumber: String(body['customerPoNumber'] ?? ''),
      items: calc.items,
      totals: calc.totals,
      irn: String(body['irn'] ?? ''),
      ackNumber: String(body['ackNumber'] ?? ''),
      ewayBillNumber: String(body['ewayBillNumber'] ?? ''),
      amountPaid: 0,
      creditedAmount: 0,
      balanceDue: calc.totals.grandTotal,
      payments: [],
      status: 'unpaid',
      notes: String(body['notes'] ?? ''),
    };
    db.invoices.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/invoices\/[^/]+\/payments$/.test(path) && method === 'POST') {
    const id = path.split('/')[4];
    const inv = db.invoices.find((x) => x._id === id);
    if (!inv) return fail(404, 'Invoice not found');
    const amt = Number(body['amount'] ?? 0);
    if (amt <= 0 || amt > inv.balanceDue + 0.01) {
      return fail(400, 'Payment amount must be positive and within balance due.');
    }
    inv.payments.push({
      paymentDate: String(body['paymentDate'] ?? new Date().toISOString()),
      amount: amt,
      mode: (body['mode'] as SalesInvoiceRecord['payments'][number]['mode']) || 'neft',
      referenceNumber: String(body['referenceNumber'] ?? ''),
      notes: String(body['notes'] ?? ''),
      recordedBy: readSession()?.name ?? 'Administrator',
    });
    inv.amountPaid = round2(inv.amountPaid + amt);
    inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.creditedAmount));
    inv.status = inv.balanceDue <= 0.01 ? 'paid' : 'partially_paid';
    return ok({ ...inv });
  }
  if (path.startsWith('/api/sales/invoices/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const inv = db.invoices.find((x) => x._id === id);
    if (!inv) return fail(404, 'Invoice not found');
    if (body['items'] && inv.amountPaid === 0 && inv.creditedAmount === 0) {
      const placeCode = String(body['placeOfSupplyCode'] || inv.placeOfSupplyCode || '33');
      const calc = computeGstPreview(
        body['items'] as TaxLineItemInput[],
        placeCode,
        Number(body['freightCharges'] ?? inv.totals.freightCharges),
        Number(body['packingCharges'] ?? inv.totals.packingCharges),
      );
      inv.items = calc.items;
      inv.totals = calc.totals;
      inv.balanceDue = calc.totals.grandTotal;
    }
    inv.dueDate = body['dueDate'] ? String(body['dueDate']) : inv.dueDate;
    inv.customerPoNumber = String(body['customerPoNumber'] ?? inv.customerPoNumber);
    inv.ewayBillNumber = String(body['ewayBillNumber'] ?? inv.ewayBillNumber);
    inv.irn = String(body['irn'] ?? inv.irn);
    inv.ackNumber = String(body['ackNumber'] ?? inv.ackNumber);
    inv.notes = String(body['notes'] ?? inv.notes);
    return ok({ ...inv });
  }
  if (path.startsWith('/api/sales/invoices/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const inv = db.invoices.find((x) => x._id === id);
    if (inv && (inv.amountPaid > 0 || inv.creditedAmount > 0)) {
      return fail(400, 'Invoices with payments or credit notes cannot be deleted.');
    }
    db.invoices = db.invoices.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  // ── Sales Returns ──────────────────────────────────────────────────────────
  if (path === '/api/sales/returns' && method === 'GET') {
    return ok(db.returns);
  }
  if (path === '/api/sales/returns' && method === 'POST') {
    const cust = db.customers.find((c) => c._id === body['customerId']);
    if (!cust) return fail(404, 'Customer not found');
    const placeCode = String(body['placeOfSupplyCode'] || cust.billingAddress.stateCode || '33');
    const calc = computeGstPreview((body['items'] as TaxLineItemInput[]) || [], placeCode, 0, 0);
    const created: SalesReturnRecord = {
      _id: nextId('sr'),
      returnNumber: nextCode('SR'),
      salesInvoiceId: body['salesInvoiceId'] ? String(body['salesInvoiceId']) : undefined,
      salesInvoiceNumber: db.invoices.find((i) => i._id === body['salesInvoiceId'])?.invoiceNumber ?? '',
      deliveryChallanNumber: '',
      customerId: cust._id,
      customerSnapshot: buildCustomerSnapshot(cust),
      returnDate: String(body['returnDate'] ?? new Date().toISOString()),
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      reason: (body['reason'] as SalesReturnRecord['reason']) || 'damaged_in_transit',
      reasonDetails: String(body['reasonDetails'] ?? ''),
      qcInspectionStatus: 'pending',
      status: 'received',
      items: calc.items.map((i) => ({ ...i, batchNumber: '', condition: 'damaged' })),
      totals: calc.totals,
      creditNoteNumber: '',
      notes: String(body['notes'] ?? ''),
    };
    db.returns.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/returns\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const sr = db.returns.find((x) => x._id === id);
    if (!sr) return fail(404, 'Sales return not found');
    if (body['status']) sr.status = body['status'] as SalesReturnRecord['status'];
    if (body['qcInspectionStatus']) {
      sr.qcInspectionStatus = body['qcInspectionStatus'] as SalesReturnRecord['qcInspectionStatus'];
    }
    return ok({ ...sr });
  }
  if (path.startsWith('/api/sales/returns/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const sr = db.returns.find((x) => x._id === id);
    if (!sr) return fail(404, 'Sales return not found');
    if (body['items']) {
      const calc = computeGstPreview(body['items'] as TaxLineItemInput[], sr.placeOfSupplyCode, 0, 0);
      sr.items = calc.items.map((i) => ({ ...i, batchNumber: '', condition: 'damaged' }));
      sr.totals = calc.totals;
    }
    sr.reason = (body['reason'] as SalesReturnRecord['reason']) ?? sr.reason;
    sr.reasonDetails = String(body['reasonDetails'] ?? sr.reasonDetails);
    sr.notes = String(body['notes'] ?? sr.notes);
    return ok({ ...sr });
  }
  if (path.startsWith('/api/sales/returns/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const sr = db.returns.find((x) => x._id === id);
    if (sr?.status === 'credited') return fail(400, 'Credited returns cannot be deleted.');
    db.returns = db.returns.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  // ── Credit Notes ───────────────────────────────────────────────────────────
  if (path === '/api/sales/credit-notes' && method === 'GET') {
    return ok(db.creditNotes);
  }
  if (path === '/api/sales/credit-notes' && method === 'POST') {
    const cust = db.customers.find((c) => c._id === body['customerId']);
    if (!cust) return fail(404, 'Customer not found');
    const placeCode = String(body['placeOfSupplyCode'] || cust.billingAddress.stateCode || '33');
    const calc = computeGstPreview((body['items'] as TaxLineItemInput[]) || [], placeCode, 0, 0);
    const inv = body['salesInvoiceId'] ? db.invoices.find((i) => i._id === body['salesInvoiceId']) : undefined;
    const sr = body['salesReturnId'] ? db.returns.find((r) => r._id === body['salesReturnId']) : undefined;
    const isIssued = body['status'] === 'issued';
    let appliedAmount = 0;
    if (isIssued && inv) {
      appliedAmount = Math.min(calc.totals.grandTotal, inv.balanceDue);
      inv.creditedAmount = round2(inv.creditedAmount + appliedAmount);
      inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.creditedAmount));
      if (inv.balanceDue <= 0.01) inv.status = 'paid';
    }
    const created: CreditNoteRecord = {
      _id: nextId('cn'),
      creditNoteNumber: nextCode('CN'),
      salesInvoiceId: inv?._id,
      salesInvoiceNumber: inv?.invoiceNumber ?? '',
      salesReturnId: sr?._id,
      salesReturnNumber: sr?.returnNumber ?? '',
      customerId: cust._id,
      customerSnapshot: buildCustomerSnapshot(cust),
      creditNoteDate: String(body['creditNoteDate'] ?? new Date().toISOString()),
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      reason: (body['reason'] as CreditNoteRecord['reason']) || 'sales_return',
      reasonDetails: String(body['reasonDetails'] ?? ''),
      items: calc.items,
      totals: calc.totals,
      status: isIssued && inv ? 'applied' : isIssued ? 'issued' : 'draft',
      appliedAmount,
      irn: String(body['irn'] ?? ''),
      notes: String(body['notes'] ?? ''),
    };
    if (sr && isIssued) {
      sr.status = 'credited';
      sr.creditNoteId = created._id;
      sr.creditNoteNumber = created.creditNoteNumber;
    }
    db.creditNotes.unshift(created);
    return ok(created);
  }
  if (/^\/api\/sales\/credit-notes\/[^/]+\/apply$/.test(path) && method === 'POST') {
    const id = path.split('/')[4];
    const cn = db.creditNotes.find((x) => x._id === id);
    if (!cn) return fail(404, 'Credit note not found');
    const inv = cn.salesInvoiceId ? db.invoices.find((i) => i._id === cn.salesInvoiceId) : undefined;
    if (inv) {
      const amt = Math.min(cn.totals.grandTotal, inv.balanceDue);
      inv.creditedAmount = round2(inv.creditedAmount + amt);
      inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.creditedAmount));
      cn.appliedAmount = amt;
      cn.status = 'applied';
    } else {
      cn.status = 'issued';
    }
    return ok({ ...cn });
  }
  if (/^\/api\/sales\/credit-notes\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const cn = db.creditNotes.find((x) => x._id === id);
    if (!cn) return fail(404, 'Credit note not found');
    cn.status = body['status'] as CreditNoteRecord['status'];
    return ok({ ...cn });
  }
  if (path.startsWith('/api/sales/credit-notes/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const cn = db.creditNotes.find((x) => x._id === id);
    if (!cn) return fail(404, 'Credit note not found');
    if (body['items']) {
      const calc = computeGstPreview(body['items'] as TaxLineItemInput[], cn.placeOfSupplyCode, 0, 0);
      cn.items = calc.items;
      cn.totals = calc.totals;
    }
    cn.reason = (body['reason'] as CreditNoteRecord['reason']) ?? cn.reason;
    cn.reasonDetails = String(body['reasonDetails'] ?? cn.reasonDetails);
    cn.notes = String(body['notes'] ?? cn.notes);
    return ok({ ...cn });
  }
  if (path.startsWith('/api/sales/credit-notes/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const cn = db.creditNotes.find((x) => x._id === id);
    if (cn?.status === 'applied') return fail(400, 'Applied credit notes cannot be deleted.');
    db.creditNotes = db.creditNotes.filter((x) => x._id !== id);
    return ok({ deleted: true });
  }

  const stockBatches = handleStockBatchDemoRoute(path, method, body, db, {
    ok,
    fail,
    nextId,
    nextCode,
    actorName: () => readSession()?.name ?? 'Administrator',
  });
  if (stockBatches) return stockBatches;

  const attachmentUploadMatch = /^\/api\/purchase\/invoices\/([^/]+)\/attachments$/.exec(path);
  if (attachmentUploadMatch && method === 'POST') {
    const inv = db.purchaseInvoices.find((row) => row._id === attachmentUploadMatch[1]);
    if (!inv) return fail(404, 'Purchase invoice not found');
    const file = req.body instanceof FormData ? req.body.get('file') : null;
    if (!(file instanceof File)) return fail(400, 'Select a PDF or Word (.doc, .docx) file');
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.doc') && !lower.endsWith('.docx')) {
      return fail(400, 'Only PDF (.pdf) and Word (.doc, .docx) documents are supported');
    }
    if (file.size > 10 * 1024 * 1024) {
      return fail(400, 'Document size must not exceed 10 MB');
    }
    const mimeType =
      file.type ||
      (lower.endsWith('.pdf')
        ? 'application/pdf'
        : lower.endsWith('.doc')
          ? 'application/msword'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    inv.attachments = [
      ...(inv.attachments ?? []),
      {
        _id: nextId('att'),
        provider: 'pcloud',
        fileId: String(Date.now()),
        originalName: file.name,
        storedName: `${inv.invoiceNumber}-${Date.now()}-${file.name}`,
        mimeType,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        uploadedBy: readSession()?.name ?? 'Administrator',
      },
    ];
    return ok({ ...inv });
  }
  const attachmentDeleteMatch = /^\/api\/purchase\/invoices\/([^/]+)\/attachments\/([^/]+)$/.exec(path);
  if (attachmentDeleteMatch && method === 'DELETE') {
    const inv = db.purchaseInvoices.find((row) => row._id === attachmentDeleteMatch[1]);
    if (!inv) return fail(404, 'Purchase invoice not found');
    inv.attachments = (inv.attachments ?? []).filter((a) => a._id !== attachmentDeleteMatch[2]);
    return ok({ ...inv });
  }

  const paymentRoutes = handlePaymentsDemoRoute(path, method, body, db, {
    ok,
    fail,
    nextId,
    nextCode,
    actorName: () => readSession()?.name ?? 'Administrator',
  });
  if (paymentRoutes) return paymentRoutes;

  const purchaseOrStocks = handlePurchaseAndStocksDemoRoute(path, method, body, db, {
    ok,
    fail,
    nextId,
    nextCode,
    actorName: () => readSession()?.name ?? 'Administrator',
  });
  if (purchaseOrStocks) return purchaseOrStocks;

  const helpers = {
    ok,
    fail,
    nextId,
    nextCode,
    actorName: () => readSession()?.name ?? 'Administrator',
  };

  const workflowRoutes = handleWorkflowDemoRoute(path, method, req.urlWithParams, body, helpers);
  if (workflowRoutes) return workflowRoutes;

  const manufacturingRoutes = handleManufacturingDemoRoute(path, method, req.urlWithParams, body, helpers);
  if (manufacturingRoutes) return manufacturingRoutes;

  const finishedGoodsRoutes = handleFinishedGoodsDemoRoute(path, method, req.urlWithParams, body, helpers);
  if (finishedGoodsRoutes) return finishedGoodsRoutes;

  const employeesRoutes = handleEmployeesDemoRoute(path, method, req.urlWithParams, body, helpers);
  if (employeesRoutes) return employeesRoutes;

  const payrollRoutes = handlePayrollDemoRoute(path, method, req.urlWithParams, body, helpers);
  if (payrollRoutes) return payrollRoutes;

  return fail(404, `Demo endpoint not implemented: ${method} ${path}`);
};
