import { HttpErrorResponse, HttpResponse, type HttpInterceptorFn } from '@angular/common/http';
import type { StockAdjustPayload, StockItemRecord, StockStatus } from '../interface/others';
import type {
  DebitNoteRecord,
  PurchaseInvoiceRecord,
  PurchaseOrderRecord,
  PurchaseReturnItem,
  PurchaseReturnItemInput,
  PurchaseReturnRecord,
  VendorRecord,
} from '../interface/purchase';
import type { TaxLineItemInput } from '../interface/sales';
import { computeGstPreview, resolveStateName, round2 } from '../utils/gst';
import { buildVendorSnapshot } from './demo-purchase-stocks-seed';
import type { DemoDatabase } from './demo-seed';

interface DemoRouteHelpers {
  ok: <T>(body: T) => ReturnType<HttpInterceptorFn>;
  fail: (status: number, message: string) => ReturnType<HttpInterceptorFn>;
  nextId: (prefix: string) => string;
  nextCode: (prefix: string, yearScoped?: boolean) => string;
  actorName: () => string;
}

export function deriveStockStatus(currentQty: number, reorderLevel: number): StockStatus {
  if (currentQty <= 0) return 'out_of_stock';
  if (reorderLevel > 0 && currentQty <= reorderLevel) return 'low_stock';
  return 'in_stock';
}

export function enrichVendor(v: VendorRecord, db: DemoDatabase): VendorRecord {
  const activeBills = db.purchaseInvoices.filter(
    (i) => i.vendorId === v._id && i.status !== 'cancelled',
  );
  const totalBilled = round2(activeBills.reduce((s, i) => s + i.totals.grandTotal, 0));
  const totalPaid = round2(activeBills.reduce((s, i) => s + i.amountPaid, 0));
  const totalDebited = round2(activeBills.reduce((s, i) => s + i.debitedAmount, 0));
  const outstandingPayable = round2(
    (v.openingBalance ?? 0) + activeBills.reduce((s, i) => s + i.balanceDue, 0),
  );
  const creditUtilizationPercent =
    v.creditLimit > 0 ? round2((outstandingPayable / v.creditLimit) * 100) : 0;
  const openOrdersCount = db.purchaseOrders.filter(
    (po) => po.vendorId === v._id && (po.status === 'ordered' || po.status === 'partially_received'),
  ).length;
  return {
    ...v,
    totalBilled,
    totalPaid,
    totalDebited,
    outstandingPayable,
    creditUtilizationPercent,
    openOrdersCount,
  };
}

export function handlePurchaseAndStocksDemoRoute(
  path: string,
  method: string,
  body: Record<string, unknown>,
  db: DemoDatabase,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  const { ok, fail, nextId, nextCode, actorName } = h;

  // ── Purchase: Vendors ──────────────────────────────────────────────────────
  if (path === '/api/purchase/vendors' && method === 'GET') {
    return ok(db.vendors.map((v) => enrichVendor(v, db)));
  }
  if (path.startsWith('/api/purchase/vendors/') && method === 'GET') {
    const id = path.split('/').pop()!;
    const v = db.vendors.find((row) => row._id === id);
    if (!v) return fail(404, 'Vendor not found');
    return ok({
      vendor: enrichVendor(v, db),
      orders: db.purchaseOrders.filter((po) => po.vendorId === id),
      invoices: db.purchaseInvoices.filter((inv) => inv.vendorId === id),
      returns: db.purchaseReturns.filter((ret) => ret.vendorId === id),
      debitNotes: db.debitNotes.filter((dn) => dn.vendorId === id),
    });
  }
  if (path === '/api/purchase/vendors' && method === 'POST') {
    const created: VendorRecord = {
      ...(body as unknown as VendorRecord),
      _id: nextId('vend'),
      vendorCode: nextCode('VEND', false),
      totalBilled: 0,
      totalPaid: 0,
      totalDebited: 0,
      outstandingPayable: Number(body['openingBalance'] ?? 0),
      creditUtilizationPercent: 0,
      openOrdersCount: 0,
    };
    db.vendors.unshift(created);
    return ok(enrichVendor(created, db));
  }
  if (path.startsWith('/api/purchase/vendors/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = db.vendors.findIndex((row) => row._id === id);
    if (idx === -1) return fail(404, 'Vendor not found');
    db.vendors[idx] = { ...db.vendors[idx], ...(body as Partial<VendorRecord>) };
    return ok(enrichVendor(db.vendors[idx], db));
  }
  if (path.startsWith('/api/purchase/vendors/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const linked =
      db.purchaseOrders.some((o) => o.vendorId === id) ||
      db.purchaseInvoices.some((i) => i.vendorId === id) ||
      db.purchaseReturns.some((r) => r.vendorId === id) ||
      db.debitNotes.some((n) => n.vendorId === id);
    if (linked) {
      return fail(400, 'Vendor has linked purchase documents. Set status to Inactive instead of deleting.');
    }
    db.vendors = db.vendors.filter((row) => row._id !== id);
    return ok({ deleted: true });
  }

  // ── Purchase: Orders ───────────────────────────────────────────────────────
  if (path === '/api/purchase/orders' && method === 'GET') {
    return ok(db.purchaseOrders);
  }
  if (path === '/api/purchase/orders' && method === 'POST') {
    const v = db.vendors.find((row) => row._id === body['vendorId']);
    if (!v) return fail(404, 'Vendor not found');
    const placeCode = String(body['placeOfSupplyCode'] || v.billingAddress.stateCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const status = (body['status'] as PurchaseOrderRecord['status']) || 'ordered';
    const created: PurchaseOrderRecord = {
      _id: nextId('po'),
      orderNumber: nextCode('PO'),
      vendorId: v._id,
      vendorSnapshot: buildVendorSnapshot(v),
      vendorQuoteRef: String(body['vendorQuoteRef'] ?? ''),
      orderDate: String(body['orderDate'] ?? new Date().toISOString()),
      expectedDeliveryDate: body['expectedDeliveryDate'] ? String(body['expectedDeliveryDate']) : undefined,
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      priority: (body['priority'] as PurchaseOrderRecord['priority']) || 'normal',
      status,
      items: calc.items.map((i) => ({
        ...i,
        receivedQty: status === 'received' ? i.quantity : 0,
        invoicedQty: 0,
      })),
      totals: calc.totals,
      paymentTermsDays: Number(body['paymentTermsDays'] ?? v.paymentTermsDays ?? 30),
      deliveryTerms: String(body['deliveryTerms'] ?? ''),
      notes: String(body['notes'] ?? ''),
    };
    db.purchaseOrders.unshift(created);
    return ok(created);
  }
  if (/^\/api\/purchase\/orders\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const po = db.purchaseOrders.find((row) => row._id === id);
    if (!po) return fail(404, 'Purchase order not found');
    const nextStatus = body['status'] as PurchaseOrderRecord['status'];
    if (nextStatus === 'received') {
      po.items = po.items.map((item) => ({
        ...item,
        receivedQty: Math.max(item.receivedQty, item.quantity),
      }));
    }
    po.status = nextStatus;
    return ok({ ...po });
  }
  if (path.startsWith('/api/purchase/orders/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const po = db.purchaseOrders.find((row) => row._id === id);
    if (!po) return fail(404, 'Purchase order not found');
    const placeCode = String(body['placeOfSupplyCode'] || po.placeOfSupplyCode || '33');
    if (body['items']) {
      const calc = computeGstPreview(
        body['items'] as TaxLineItemInput[],
        placeCode,
        Number(body['freightCharges'] ?? po.totals.freightCharges),
        Number(body['packingCharges'] ?? po.totals.packingCharges),
      );
      po.items = calc.items.map((i, idx) => ({
        ...i,
        receivedQty: po.items[idx]?.receivedQty ?? 0,
        invoicedQty: po.items[idx]?.invoicedQty ?? 0,
      }));
      po.totals = calc.totals;
    }
    po.placeOfSupplyCode = placeCode;
    po.placeOfSupply = resolveStateName(placeCode);
    po.vendorQuoteRef = String(body['vendorQuoteRef'] ?? po.vendorQuoteRef);
    po.orderDate = String(body['orderDate'] ?? po.orderDate);
    po.expectedDeliveryDate = body['expectedDeliveryDate']
      ? String(body['expectedDeliveryDate'])
      : po.expectedDeliveryDate;
    po.priority = (body['priority'] as PurchaseOrderRecord['priority']) ?? po.priority;
    po.deliveryTerms = String(body['deliveryTerms'] ?? po.deliveryTerms);
    po.notes = String(body['notes'] ?? po.notes);
    return ok({ ...po });
  }
  if (path.startsWith('/api/purchase/orders/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    if (db.purchaseInvoices.some((inv) => inv.purchaseOrderId === id)) {
      return fail(400, 'Purchase order has linked purchase invoices and cannot be deleted.');
    }
    db.purchaseOrders = db.purchaseOrders.filter((row) => row._id !== id);
    return ok({ deleted: true });
  }

  // ── Purchase: Invoices ─────────────────────────────────────────────────────
  if (path === '/api/purchase/invoices' && method === 'GET') {
    return ok(db.purchaseInvoices);
  }
  if (path === '/api/purchase/invoices' && method === 'POST') {
    const v = db.vendors.find((row) => row._id === body['vendorId']);
    if (!v) return fail(404, 'Vendor not found');
    const placeCode = String(body['placeOfSupplyCode'] || v.billingAddress.stateCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const invDate = String(body['invoiceDate'] ?? new Date().toISOString());
    const termsDays = Number(body['paymentTermsDays'] ?? v.paymentTermsDays ?? 30);
    const due = body['dueDate']
      ? String(body['dueDate'])
      : new Date(new Date(invDate).getTime() + termsDays * 86400000).toISOString();
    const po = body['purchaseOrderId']
      ? db.purchaseOrders.find((o) => o._id === body['purchaseOrderId'])
      : undefined;
    if (po) {
      po.items = po.items.map((item) => {
        const match = calc.items.find(
          (ci) =>
            (ci.sku && item.sku && ci.sku.toUpperCase() === item.sku.toUpperCase()) ||
            ci.itemName.toLowerCase() === item.itemName.toLowerCase(),
        );
        return match ? { ...item, invoicedQty: round2(item.invoicedQty + match.quantity) } : item;
      });
      if (po.items.every((i) => i.invoicedQty >= i.quantity)) {
        po.status = 'invoiced';
      }
    }
    const created: PurchaseInvoiceRecord = {
      _id: nextId('pinv'),
      invoiceNumber: nextCode('PI'),
      vendorInvoiceNumber: String(body['vendorInvoiceNumber'] ?? ''),
      purchaseOrderId: po?._id,
      purchaseOrderNumber: po?.orderNumber ?? '',
      vendorId: v._id,
      vendorSnapshot: buildVendorSnapshot(v),
      invoiceDate: invDate,
      dueDate: due,
      paymentTermsDays: termsDays,
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      items: calc.items,
      totals: calc.totals,
      ewayBillNumber: String(body['ewayBillNumber'] ?? ''),
      amountPaid: 0,
      debitedAmount: 0,
      balanceDue: calc.totals.grandTotal,
      payments: [],
      status: 'unpaid',
      notes: String(body['notes'] ?? ''),
    };
    db.purchaseInvoices.unshift(created);
    return ok(created);
  }
  if (/^\/api\/purchase\/invoices\/[^/]+\/payments$/.test(path) && method === 'POST') {
    const id = path.split('/')[4];
    const inv = db.purchaseInvoices.find((row) => row._id === id);
    if (!inv) return fail(404, 'Purchase invoice not found');
    const amt = Number(body['amount'] ?? 0);
    if (amt <= 0 || amt > inv.balanceDue + 0.01) {
      return fail(400, 'Payment amount must be positive and within balance due.');
    }
    inv.payments.push({
      paymentDate: String(body['paymentDate'] ?? new Date().toISOString()),
      amount: amt,
      mode: (body['mode'] as PurchaseInvoiceRecord['payments'][number]['mode']) || 'neft',
      referenceNumber: String(body['referenceNumber'] ?? ''),
      notes: String(body['notes'] ?? ''),
      recordedBy: actorName(),
    });
    inv.amountPaid = round2(inv.amountPaid + amt);
    inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.debitedAmount));
    inv.status = inv.balanceDue <= 0.01 ? 'paid' : 'partially_paid';
    return ok({ ...inv });
  }
  if (path.startsWith('/api/purchase/invoices/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const inv = db.purchaseInvoices.find((row) => row._id === id);
    if (!inv) return fail(404, 'Purchase invoice not found');
    if (body['items'] && inv.amountPaid === 0 && inv.debitedAmount === 0) {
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
      inv.placeOfSupplyCode = placeCode;
      inv.placeOfSupply = resolveStateName(placeCode);
    }
    inv.vendorInvoiceNumber = String(body['vendorInvoiceNumber'] ?? inv.vendorInvoiceNumber);
    inv.dueDate = body['dueDate'] ? String(body['dueDate']) : inv.dueDate;
    inv.ewayBillNumber = String(body['ewayBillNumber'] ?? inv.ewayBillNumber);
    inv.notes = String(body['notes'] ?? inv.notes);
    return ok({ ...inv });
  }
  if (path.startsWith('/api/purchase/invoices/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const inv = db.purchaseInvoices.find((row) => row._id === id);
    if (inv && (inv.amountPaid > 0 || inv.debitedAmount > 0)) {
      return fail(400, 'Invoices with recorded payments or applied debit notes cannot be deleted.');
    }
    if (
      db.purchaseReturns.some((r) => r.purchaseInvoiceId === id) ||
      db.debitNotes.some((d) => d.purchaseInvoiceId === id)
    ) {
      return fail(400, 'Invoice has linked purchase returns or debit notes and cannot be deleted.');
    }
    db.purchaseInvoices = db.purchaseInvoices.filter((row) => row._id !== id);
    return ok({ deleted: true });
  }

  // ── Purchase: Returns ──────────────────────────────────────────────────────
  if (path === '/api/purchase/returns' && method === 'GET') {
    return ok(db.purchaseReturns);
  }
  if (path === '/api/purchase/returns' && method === 'POST') {
    const v = db.vendors.find((row) => row._id === body['vendorId']);
    if (!v) return fail(404, 'Vendor not found');
    const placeCode = String(body['placeOfSupplyCode'] || v.billingAddress.stateCode || '33');
    const rawItems = (body['items'] as PurchaseReturnItemInput[]) || [];
    const calc = computeGstPreview(
      rawItems,
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const items: PurchaseReturnItem[] = calc.items.map((item, idx) => ({
      ...item,
      batchNumber: rawItems[idx]?.batchNumber ?? '',
      condition: rawItems[idx]?.condition ?? 'damaged',
    }));
    const inv = body['purchaseInvoiceId']
      ? db.purchaseInvoices.find((i) => i._id === body['purchaseInvoiceId'])
      : undefined;
    const created: PurchaseReturnRecord = {
      _id: nextId('pr'),
      returnNumber: nextCode('PR'),
      purchaseInvoiceId: inv?._id,
      purchaseInvoiceNumber: inv?.invoiceNumber ?? '',
      vendorId: v._id,
      vendorSnapshot: buildVendorSnapshot(v),
      returnDate: String(body['returnDate'] ?? new Date().toISOString()),
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      reason: (body['reason'] as PurchaseReturnRecord['reason']) || 'quality_off_spec',
      reasonDetails: String(body['reasonDetails'] ?? ''),
      qcStatus: (body['qcStatus'] as PurchaseReturnRecord['qcStatus']) || 'pending',
      status: (body['status'] as PurchaseReturnRecord['status']) || 'initiated',
      items,
      totals: calc.totals,
      debitNoteNumber: '',
      notes: String(body['notes'] ?? ''),
    };
    db.purchaseReturns.unshift(created);
    return ok(created);
  }
  if (/^\/api\/purchase\/returns\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const ret = db.purchaseReturns.find((row) => row._id === id);
    if (!ret) return fail(404, 'Purchase return not found');
    if (body['status']) ret.status = body['status'] as PurchaseReturnRecord['status'];
    if (body['qcStatus']) ret.qcStatus = body['qcStatus'] as PurchaseReturnRecord['qcStatus'];
    return ok({ ...ret });
  }
  if (path.startsWith('/api/purchase/returns/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const ret = db.purchaseReturns.find((row) => row._id === id);
    if (!ret) return fail(404, 'Purchase return not found');
    if (body['items']) {
      const rawItems = body['items'] as PurchaseReturnItemInput[];
      const calc = computeGstPreview(
        rawItems,
        ret.placeOfSupplyCode,
        Number(body['freightCharges'] ?? ret.totals.freightCharges),
        Number(body['packingCharges'] ?? ret.totals.packingCharges),
      );
      ret.items = calc.items.map((item, idx) => ({
        ...item,
        batchNumber: rawItems[idx]?.batchNumber ?? '',
        condition: rawItems[idx]?.condition ?? 'damaged',
      }));
      ret.totals = calc.totals;
    }
    ret.reason = (body['reason'] as PurchaseReturnRecord['reason']) ?? ret.reason;
    ret.reasonDetails = String(body['reasonDetails'] ?? ret.reasonDetails);
    ret.qcStatus = (body['qcStatus'] as PurchaseReturnRecord['qcStatus']) ?? ret.qcStatus;
    ret.notes = String(body['notes'] ?? ret.notes);
    return ok({ ...ret });
  }
  if (path.startsWith('/api/purchase/returns/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const ret = db.purchaseReturns.find((row) => row._id === id);
    if (ret?.status === 'debited' || ret?.debitNoteId) {
      return fail(400, 'Purchase return with an issued debit note cannot be deleted.');
    }
    db.purchaseReturns = db.purchaseReturns.filter((row) => row._id !== id);
    return ok({ deleted: true });
  }

  // ── Purchase: Debit Notes ──────────────────────────────────────────────────
  if (path === '/api/purchase/debit-notes' && method === 'GET') {
    return ok(db.debitNotes);
  }
  if (path === '/api/purchase/debit-notes' && method === 'POST') {
    const v = db.vendors.find((row) => row._id === body['vendorId']);
    if (!v) return fail(404, 'Vendor not found');
    const placeCode = String(body['placeOfSupplyCode'] || v.billingAddress.stateCode || '33');
    const calc = computeGstPreview(
      (body['items'] as TaxLineItemInput[]) || [],
      placeCode,
      Number(body['freightCharges'] ?? 0),
      Number(body['packingCharges'] ?? 0),
    );
    const inv = body['purchaseInvoiceId']
      ? db.purchaseInvoices.find((i) => i._id === body['purchaseInvoiceId'])
      : undefined;
    const ret = body['purchaseReturnId']
      ? db.purchaseReturns.find((r) => r._id === body['purchaseReturnId'])
      : undefined;
    const isIssued = body['status'] === 'issued';
    let appliedAmount = 0;
    if (isIssued && inv && inv.balanceDue > 0) {
      appliedAmount = Math.min(calc.totals.grandTotal, inv.balanceDue);
      inv.debitedAmount = round2(inv.debitedAmount + appliedAmount);
      inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.debitedAmount));
      if (inv.balanceDue <= 0.01) inv.status = 'paid';
    }
    const created: DebitNoteRecord = {
      _id: nextId('dn'),
      debitNoteNumber: nextCode('DN'),
      purchaseInvoiceId: inv?._id,
      purchaseInvoiceNumber: inv?.invoiceNumber ?? '',
      purchaseReturnId: ret?._id,
      purchaseReturnNumber: ret?.returnNumber ?? '',
      vendorId: v._id,
      vendorSnapshot: buildVendorSnapshot(v),
      debitNoteDate: String(body['debitNoteDate'] ?? new Date().toISOString()),
      placeOfSupply: resolveStateName(placeCode),
      placeOfSupplyCode: placeCode,
      reason: (body['reason'] as DebitNoteRecord['reason']) || 'purchase_return',
      reasonDetails: String(body['reasonDetails'] ?? ''),
      items: calc.items,
      totals: calc.totals,
      status: isIssued && inv ? 'applied' : isIssued ? 'issued' : 'draft',
      appliedAmount,
      notes: String(body['notes'] ?? ''),
    };
    if (ret && isIssued) {
      ret.status = 'debited';
      ret.debitNoteId = created._id;
      ret.debitNoteNumber = created.debitNoteNumber;
    }
    db.debitNotes.unshift(created);
    return ok(created);
  }
  if (/^\/api\/purchase\/debit-notes\/[^/]+\/apply$/.test(path) && method === 'POST') {
    const id = path.split('/')[4];
    const dn = db.debitNotes.find((row) => row._id === id);
    if (!dn) return fail(404, 'Debit note not found');
    const inv = dn.purchaseInvoiceId
      ? db.purchaseInvoices.find((i) => i._id === dn.purchaseInvoiceId)
      : undefined;
    if (inv && inv.balanceDue > 0) {
      const amt = Math.min(dn.totals.grandTotal, inv.balanceDue);
      inv.debitedAmount = round2(inv.debitedAmount + amt);
      inv.balanceDue = Math.max(0, round2(inv.totals.grandTotal - inv.amountPaid - inv.debitedAmount));
      if (inv.balanceDue <= 0.01) inv.status = 'paid';
      dn.appliedAmount = amt;
      dn.status = 'applied';
    } else {
      dn.status = 'issued';
    }
    return ok({ ...dn });
  }
  if (/^\/api\/purchase\/debit-notes\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const dn = db.debitNotes.find((row) => row._id === id);
    if (!dn) return fail(404, 'Debit note not found');
    dn.status = body['status'] as DebitNoteRecord['status'];
    return ok({ ...dn });
  }
  if (path.startsWith('/api/purchase/debit-notes/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const dn = db.debitNotes.find((row) => row._id === id);
    if (!dn) return fail(404, 'Debit note not found');
    if (body['items']) {
      const calc = computeGstPreview(
        body['items'] as TaxLineItemInput[],
        dn.placeOfSupplyCode,
        Number(body['freightCharges'] ?? dn.totals.freightCharges),
        Number(body['packingCharges'] ?? dn.totals.packingCharges),
      );
      dn.items = calc.items;
      dn.totals = calc.totals;
    }
    dn.reason = (body['reason'] as DebitNoteRecord['reason']) ?? dn.reason;
    dn.reasonDetails = String(body['reasonDetails'] ?? dn.reasonDetails);
    dn.notes = String(body['notes'] ?? dn.notes);
    return ok({ ...dn });
  }
  if (path.startsWith('/api/purchase/debit-notes/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    const dn = db.debitNotes.find((row) => row._id === id);
    if (dn?.status === 'applied') return fail(400, 'Applied debit notes cannot be deleted.');
    db.debitNotes = db.debitNotes.filter((row) => row._id !== id);
    return ok({ deleted: true });
  }

  // ── Others: Stocks ─────────────────────────────────────────────────────────
  if (path === '/api/others/stocks' && method === 'GET') {
    return ok(db.stocks);
  }
  if (path === '/api/others/stocks' && method === 'POST') {
    const sku = String(body['sku'] ?? '').trim().toUpperCase();
    if (db.stocks.some((s) => s.sku.toUpperCase() === sku)) {
      return fail(409, `Stock SKU ${sku} already exists`);
    }
    const qty = Math.max(0, Number(body['currentQty'] ?? 0));
    const reorderLevel = Math.max(0, Number(body['reorderLevel'] ?? 0));
    const unitCost = Math.max(0, Number(body['unitCost'] ?? 0));
    const created: StockItemRecord = {
      ...(body as unknown as StockItemRecord),
      _id: nextId('stk'),
      sku,
      currentQty: qty,
      reorderLevel,
      unitCost,
      status: deriveStockStatus(qty, reorderLevel),
      stockValue: round2(qty * unitCost),
    };
    db.stocks.unshift(created);
    return ok(created);
  }
  if (/^\/api\/others\/stocks\/[^/]+\/adjust$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const stock = db.stocks.find((row) => row._id === id);
    if (!stock) return fail(404, 'Stock item not found');
    const adj = body as unknown as StockAdjustPayload;
    let nextQty = stock.currentQty;
    if (adj.mode === 'in') {
      nextQty = round2(stock.currentQty + Number(adj.quantity));
      stock.lastPurchaseDate = new Date().toISOString();
    } else if (adj.mode === 'out') {
      if (Number(adj.quantity) > stock.currentQty) {
        return fail(400, `Cannot deduct ${adj.quantity} ${stock.unit}; only ${stock.currentQty} available`);
      }
      nextQty = round2(stock.currentQty - Number(adj.quantity));
    } else {
      nextQty = round2(Number(adj.quantity));
    }
    stock.currentQty = nextQty;
    stock.status = deriveStockStatus(nextQty, stock.reorderLevel);
    stock.stockValue = round2(nextQty * stock.unitCost);
    if (adj.batchNumber !== undefined) stock.batchNumber = adj.batchNumber;
    if (adj.supplierName !== undefined) stock.supplierName = adj.supplierName;
    if (adj.notes !== undefined) stock.notes = adj.notes;
    return ok({ ...stock });
  }
  if (path.startsWith('/api/others/stocks/') && method === 'PUT') {
    const id = path.split('/').pop()!;
    const idx = db.stocks.findIndex((row) => row._id === id);
    if (idx === -1) return fail(404, 'Stock item not found');
    const merged = { ...db.stocks[idx], ...(body as Partial<StockItemRecord>) };
    merged.sku = merged.sku.toUpperCase();
    merged.status = deriveStockStatus(merged.currentQty, merged.reorderLevel);
    merged.stockValue = round2(merged.currentQty * merged.unitCost);
    db.stocks[idx] = merged;
    return ok(merged);
  }
  if (path.startsWith('/api/others/stocks/') && method === 'DELETE') {
    const id = path.split('/').pop()!;
    db.stocks = db.stocks.filter((row) => row._id !== id);
    return ok({ deleted: true });
  }

  return null;
}
