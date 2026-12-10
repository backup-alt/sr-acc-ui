import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  BillOfMaterialRecord,
  MaterialIssueRecord,
  ProductionOrderRecord,
  ProductionReceiptRecord,
  WastageScrapRecord,
  WorkInProgressRecord,
} from '../interface/manufacturing';
import { round2 } from '../utils/gst';
import { mfgFgStore } from './demo-manufacturing-fg.store';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';

export function handleManufacturingDemoRoute(
  path: string,
  method: string,
  urlWithParams: string,
  body: Record<string, unknown>,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  const { ok, fail, nextId, nextCode, actorName } = h;
  if (!path.startsWith('/api/manufacturing/')) return null;

  const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');
  const search = (query.get('search') ?? '').trim().toLowerCase();
  const status = query.get('status') ?? '';

  // ── Bill of Materials ───────────────────────────────────────────────────────
  if (path === '/api/manufacturing/bill-of-materials' && method === 'GET') {
    return ok(
      mfgFgStore.boms.filter(
        (b) =>
          (!status || status === 'all' || b.status === status) &&
          (!search || `${b.bomCode} ${b.productSku} ${b.productName}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (/^\/api\/manufacturing\/bill-of-materials\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.boms.find((b) => b._id === id);
    return item ? ok(item) : fail(404, 'Bill of Materials not found');
  }
  if (path === '/api/manufacturing/bill-of-materials' && method === 'POST') {
    const outputQty = Number(body['outputQty'] ?? 0);
    const components = Array.isArray(body['components']) ? (body['components'] as BillOfMaterialRecord['components']) : [];
    if (outputQty <= 0 || components.length === 0) return fail(400, 'Output qty > 0 and at least one component are required.');
    const standardMaterialCost = round2(components.reduce((sum, c) => sum + Number(c.qtyPerBatch) * Number(c.unitCost || 0), 0));
    const created: BillOfMaterialRecord = {
      _id: nextId('bom'),
      bomCode: String(body['bomCode'] ?? nextCode('BOM', false)).toUpperCase(),
      version: Number(body['version'] ?? 1),
      productSku: String(body['productSku'] ?? '').toUpperCase(),
      productName: String(body['productName'] ?? ''),
      productCategory: String(body['productCategory'] ?? 'Resin'),
      outputQty,
      outputUnit: String(body['outputUnit'] ?? 'kg'),
      status: (body['status'] as BillOfMaterialRecord['status']) ?? 'draft',
      components: components.map((c) => ({ ...c, notes: c.notes ?? '' })),
      standardMaterialCost,
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    mfgFgStore.boms.unshift(created);
    return ok(created);
  }
  if (/^\/api\/manufacturing\/bill-of-materials\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const item = mfgFgStore.boms.find((b) => b._id === id);
    if (!item) return fail(404, 'Bill of Materials not found');
    item.status = body['status'] as BillOfMaterialRecord['status'];
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/bill-of-materials\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.boms.find((b) => b._id === id);
    if (!item) return fail(404, 'Bill of Materials not found');
    Object.assign(item, body);
    item.standardMaterialCost = round2(item.components.reduce((sum, c) => sum + c.qtyPerBatch * c.unitCost, 0));
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/bill-of-materials\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    if (mfgFgStore.orders.some((o) => o.bomId === id)) return fail(409, 'Referenced by a Production Order.');
    mfgFgStore.boms = mfgFgStore.boms.filter((b) => b._id !== id);
    return ok({ deleted: true });
  }

  // ── Production Orders ───────────────────────────────────────────────────────
  if (path === '/api/manufacturing/production-orders' && method === 'GET') {
    const bomId = query.get('bomId') ?? '';
    return ok(
      mfgFgStore.orders.filter(
        (o) =>
          (!status || status === 'all' || o.status === status) &&
          (!bomId || o.bomId === bomId) &&
          (!search || `${o.orderNumber} ${o.productSku} ${o.productName} ${o.bomCode}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (/^\/api\/manufacturing\/production-orders\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.orders.find((o) => o._id === id);
    return item ? ok(item) : fail(404, 'Production order not found');
  }
  if (path === '/api/manufacturing/production-orders' && method === 'POST') {
    const bom = mfgFgStore.boms.find((b) => b._id === body['bomId']);
    if (!bom || bom.status !== 'active') return fail(400, 'An active Bill of Materials is required.');
    const targetQty = Number(body['targetQty'] ?? 0);
    if (targetQty <= 0) return fail(400, 'Target quantity must be greater than zero.');
    const created: ProductionOrderRecord = {
      _id: nextId('mfg-po'),
      orderNumber: nextCode('MFG-PO', false),
      bomId: bom._id,
      bomCode: bom.bomCode,
      bomVersion: bom.version,
      productSku: bom.productSku,
      productName: bom.productName,
      targetQty,
      unit: String(body['unit'] ?? bom.outputUnit),
      scheduledStartDate: body['scheduledStartDate'] as string | undefined,
      scheduledEndDate: body['scheduledEndDate'] as string | undefined,
      kettleOrLine: String(body['kettleOrLine'] ?? '12 MT Kettle - K1'),
      supervisorName: String(body['supervisorName'] ?? ''),
      status: 'planned',
      issuedMaterialCost: 0,
      completedQty: 0,
      scrapQty: 0,
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    mfgFgStore.orders.unshift(created);
    return ok(created);
  }
  if (/^\/api\/manufacturing\/production-orders\/[^/]+\/status$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const item = mfgFgStore.orders.find((o) => o._id === id);
    if (!item) return fail(404, 'Production order not found');
    item.status = body['status'] as ProductionOrderRecord['status'];
    if (item.status === 'in_progress' && !item.actualStartDate) item.actualStartDate = new Date().toISOString().slice(0, 10);
    if (item.status === 'completed') item.actualEndDate = new Date().toISOString().slice(0, 10);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/production-orders\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.orders.find((o) => o._id === id);
    if (!item) return fail(404, 'Production order not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/production-orders\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.orders = mfgFgStore.orders.filter((o) => o._id !== id);
    return ok({ deleted: true });
  }

  // ── Material Issues ─────────────────────────────────────────────────────────
  if (path === '/api/manufacturing/material-issues' && method === 'GET') {
    const productionOrderId = query.get('productionOrderId') ?? '';
    return ok(
      mfgFgStore.issues.filter(
        (i) =>
          (!status || status === 'all' || i.status === status) &&
          (!productionOrderId || i.productionOrderId === productionOrderId) &&
          (!search || `${i.issueNumber} ${i.productionOrderNumber}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/manufacturing/material-issues' && method === 'POST') {
    const order = mfgFgStore.orders.find((o) => o._id === body['productionOrderId']);
    if (!order || ['cancelled', 'completed'].includes(order.status)) {
      return fail(400, 'Material issues require an active or planned production order.');
    }
    const rawLines = Array.isArray(body['lines']) ? (body['lines'] as MaterialIssueRecord['lines']) : [];
    if (rawLines.length === 0 || rawLines.some((l) => Number(l.issuedQty) <= 0)) {
      return fail(400, 'Issued quantities must be positive.');
    }
    const lines = rawLines.map((l) => ({
      ...l,
      lineCost: round2(Number(l.issuedQty) * Number(l.unitCost || 0)),
      batchLot: l.batchLot ?? '',
      notes: l.notes ?? '',
    }));
    const totalIssueCost = round2(lines.reduce((s, l) => s + l.lineCost, 0));
    const issueStatus = (body['status'] as MaterialIssueRecord['status']) ?? 'draft';
    const created: MaterialIssueRecord = {
      _id: nextId('iss'),
      issueNumber: nextCode('ISS', false),
      productionOrderId: order._id,
      productionOrderNumber: order.orderNumber,
      issueDate: String(body['issueDate'] ?? new Date().toISOString().slice(0, 10)),
      issuedBy: String(body['issuedBy'] ?? actorName()),
      status: issueStatus,
      lines,
      totalIssueCost,
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    if (issueStatus === 'issued') order.issuedMaterialCost = round2(order.issuedMaterialCost + totalIssueCost);
    mfgFgStore.issues.unshift(created);
    return ok(created);
  }
  if (/^\/api\/manufacturing\/material-issues\/[^/]+\/issue$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const item = mfgFgStore.issues.find((i) => i._id === id);
    if (!item) return fail(404, 'Material issue not found');
    if (item.status !== 'issued') {
      item.status = 'issued';
      const order = mfgFgStore.orders.find((o) => o._id === item.productionOrderId);
      if (order) order.issuedMaterialCost = round2(order.issuedMaterialCost + item.totalIssueCost);
    }
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/material-issues\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.issues.find((i) => i._id === id);
    if (!item) return fail(404, 'Material issue not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/material-issues\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.issues = mfgFgStore.issues.filter((i) => i._id !== id);
    return ok({ deleted: true });
  }

  // ── Work in Progress ────────────────────────────────────────────────────────
  if (path === '/api/manufacturing/work-in-progress' && method === 'GET') {
    return ok(
      mfgFgStore.wips.filter(
        (w) =>
          (!status || status === 'all' || w.status === status) &&
          (!search || `${w.wipNumber} ${w.productionOrderNumber} ${w.stageName}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/manufacturing/work-in-progress' && method === 'POST') {
    const order = mfgFgStore.orders.find((o) => o._id === body['productionOrderId']);
    if (!order || order.status === 'cancelled') return fail(400, 'Active production order required.');
    const created: WorkInProgressRecord = {
      _id: nextId('wip'),
      wipNumber: nextCode('WIP', false),
      productionOrderId: order._id,
      productionOrderNumber: order.orderNumber,
      stageName: String(body['stageName'] ?? 'Processing'),
      stageSequence: Number(body['stageSequence'] ?? 1),
      status: (body['status'] as WorkInProgressRecord['status']) ?? 'in_progress',
      completionPct: Number(body['completionPct'] ?? 0),
      consumedMaterials: (body['consumedMaterials'] as WorkInProgressRecord['consumedMaterials']) ?? [],
      plannedHours: Number(body['plannedHours'] ?? 0),
      actualHours: Number(body['actualHours'] ?? 0),
      operatorName: String(body['operatorName'] ?? ''),
      startedAt: body['startedAt'] as string | undefined,
      completedAt: body['completedAt'] as string | undefined,
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    if (order.status === 'planned') order.status = 'in_progress';
    mfgFgStore.wips.unshift(created);
    return ok(created);
  }
  if (/^\/api\/manufacturing\/work-in-progress\/[^/]+\/stage$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const item = mfgFgStore.wips.find((w) => w._id === id);
    if (!item) return fail(404, 'WIP stage not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/work-in-progress\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.wips.find((w) => w._id === id);
    if (!item) return fail(404, 'WIP stage not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/work-in-progress\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.wips = mfgFgStore.wips.filter((w) => w._id !== id);
    return ok({ deleted: true });
  }

  // ── Production Receipts ─────────────────────────────────────────────────────
  if (path === '/api/manufacturing/production-receipts' && method === 'GET') {
    return ok(
      mfgFgStore.receipts.filter(
        (r) =>
          (!status || status === 'all' || r.handoffStatus === status) &&
          (!search || `${r.receiptNumber} ${r.productionOrderNumber} ${r.batchNumber} ${r.productSku}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/manufacturing/production-receipts' && method === 'POST') {
    const order = mfgFgStore.orders.find((o) => o._id === body['productionOrderId']);
    if (!order || order.status === 'cancelled') return fail(400, 'Active production order required.');
    const producedQty = Number(body['producedQty'] ?? 0);
    if (producedQty <= 0) return fail(400, 'Produced quantity must be positive.');
    const batchNumber = String(body['batchNumber'] ?? '').toUpperCase();
    const receiptId = nextId('rcp');
    const receiptNumber = nextCode('RCP', false);
    const qcId = nextId('qc');
    const qcNumber = nextCode('QC', false);

    const created: ProductionReceiptRecord = {
      _id: receiptId,
      receiptNumber,
      productionOrderId: order._id,
      productionOrderNumber: order.orderNumber,
      productId: body['productId'] as string | undefined,
      productSku: order.productSku,
      productName: order.productName,
      batchNumber,
      producedQty,
      unit: String(body['unit'] ?? order.unit),
      receiptDate: String(body['receiptDate'] ?? new Date().toISOString().slice(0, 10)),
      receivedBy: String(body['receivedBy'] ?? actorName()),
      qcInspectionId: qcId,
      qcNumber,
      handoffStatus: 'pending_qc',
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    mfgFgStore.receipts.unshift(created);
    order.completedQty = round2(order.completedQty + producedQty);
    if (order.completedQty >= order.targetQty) order.status = 'completed';

    // Hand off to Pending QC + FG Stock (pendingQcQty only!)
    mfgFgStore.qcs.unshift({
      _id: qcId,
      qcNumber,
      productionOrderId: order._id,
      productionOrderNumber: order.orderNumber,
      productionReceiptId: receiptId,
      productionReceiptNumber: receiptNumber,
      productId: created.productId,
      sku: created.productSku,
      productName: created.productName,
      batchNumber,
      unit: created.unit,
      inspectedQty: producedQty,
      approvedQty: 0,
      rejectedQty: 0,
      checklist: [{ parameter: 'Visual & Viscosity Check', specification: 'Within standard', actualResult: 'Pending', passed: true }],
      status: 'pending',
      releaseStatus: 'held',
      inspectorName: '',
      inspectionDate: created.receiptDate,
      remarks: 'Auto-created from Production Receipt',
    });

    let stock = mfgFgStore.stocks.find((s) => s.sku === created.productSku);
    if (!stock) {
      stock = {
        _id: nextId('fg-stk'),
        productId: created.productId,
        sku: created.productSku,
        productName: created.productName,
        unit: created.unit,
        pendingQcQty: 0,
        availableQty: 0,
        packedQty: 0,
        rejectedQty: 0,
        reorderLevel: 100,
        unitCost: 0,
        location: 'FG Quarantine Bay',
        status: 'qc_hold',
        batches: [],
        movements: [],
      };
      mfgFgStore.stocks.unshift(stock);
    }
    stock.pendingQcQty = round2(stock.pendingQcQty + producedQty);
    stock.batches.unshift({
      _id: nextId('fg-bat'),
      batchNumber,
      receiptId,
      receiptNumber,
      productionOrderNumber: order.orderNumber,
      qcStatus: 'pending',
      pendingQcQty: producedQty,
      availableQty: 0,
      packedQty: 0,
      rejectedQty: 0,
      unitCost: stock.unitCost,
      receivedDate: created.receiptDate,
    });
    stock.movements.unshift({
      _id: nextId('mov'),
      type: 'receipt_pending_qc',
      qty: producedQty,
      batchNumber,
      referenceNumber: receiptNumber,
      notes: 'Held in Pending QC pending lab release',
      recordedBy: created.receivedBy,
      recordedAt: new Date().toISOString(),
    });
    return ok(created);
  }
  if (/^\/api\/manufacturing\/production-receipts\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.receipts.find((r) => r._id === id);
    if (!item) return fail(404, 'Production receipt not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/production-receipts\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.receipts = mfgFgStore.receipts.filter((r) => r._id !== id);
    return ok({ deleted: true });
  }

  // ── Wastage & Scrap ─────────────────────────────────────────────────────────
  if (path === '/api/manufacturing/wastage-scrap' && method === 'GET') {
    const reason = query.get('reason') ?? '';
    return ok(
      mfgFgStore.scraps.filter(
        (s) =>
          (!reason || reason === 'all' || s.reason === reason) &&
          (!search || `${s.scrapNumber} ${s.productionOrderNumber} ${s.materialOrProductCode}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/manufacturing/wastage-scrap' && method === 'POST') {
    const order = mfgFgStore.orders.find((o) => o._id === body['productionOrderId']);
    if (!order) return fail(404, 'Production order not found');
    const scrapQty = Number(body['scrapQty'] ?? 0);
    if (scrapQty <= 0) return fail(400, 'Scrap quantity must be positive.');
    const unitCost = Number(body['unitCost'] ?? 0);
    const scrapCost = round2(scrapQty * unitCost);
    const recoveryValue = Number(body['recoveryValue'] ?? 0);
    const created: WastageScrapRecord = {
      _id: nextId('scr'),
      scrapNumber: nextCode('SCR', false),
      productionOrderId: order._id,
      productionOrderNumber: order.orderNumber,
      productionReceiptId: body['productionReceiptId'] as string | undefined,
      materialOrProductCode: String(body['materialOrProductCode'] ?? '').toUpperCase(),
      materialOrProductName: String(body['materialOrProductName'] ?? ''),
      scrapQty,
      unit: String(body['unit'] ?? order.unit),
      reason: (body['reason'] as WastageScrapRecord['reason']) ?? 'process_loss',
      disposition: (body['disposition'] as WastageScrapRecord['disposition']) ?? 'disposed',
      unitCost,
      scrapCost,
      recoveryValue,
      netLossCost: round2(Math.max(0, scrapCost - recoveryValue)),
      recordedBy: String(body['recordedBy'] ?? actorName()),
      recordedDate: String(body['recordedDate'] ?? new Date().toISOString().slice(0, 10)),
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    order.scrapQty = round2(order.scrapQty + scrapQty);
    mfgFgStore.scraps.unshift(created);
    return ok(created);
  }
  if (/^\/api\/manufacturing\/wastage-scrap\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.scraps.find((s) => s._id === id);
    if (!item) return fail(404, 'Scrap record not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/manufacturing\/wastage-scrap\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.scraps = mfgFgStore.scraps.filter((s) => s._id !== id);
    return ok({ deleted: true });
  }

  return null;
}
