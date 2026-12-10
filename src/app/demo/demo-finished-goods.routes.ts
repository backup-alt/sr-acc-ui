import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  FinishedGoodsStockItem,
  FinishedGoodsStockSummary,
  PackagingRecord,
  ProductCatalogueItem,
  ProductCostingRecord,
  QualityControlRecord,
} from '../interface/finished-goods';
import { round2 } from '../utils/gst';
import { mfgFgStore } from './demo-manufacturing-fg.store';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';

function computeStockStatus(item: FinishedGoodsStockItem): FinishedGoodsStockItem['status'] {
  if (item.availableQty <= 0 && item.pendingQcQty > 0) return 'qc_hold';
  if (item.availableQty <= 0) return 'out_of_stock';
  if (item.availableQty <= item.reorderLevel) return 'low_stock';
  return 'in_stock';
}

export function handleFinishedGoodsDemoRoute(
  path: string,
  method: string,
  urlWithParams: string,
  body: Record<string, unknown>,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  const { ok, fail, nextId, nextCode, actorName } = h;
  if (!path.startsWith('/api/finished-goods/')) return null;

  const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');
  const search = (query.get('search') ?? '').trim().toLowerCase();
  const status = query.get('status') ?? '';

  // ── Product Catalogue ───────────────────────────────────────────────────────
  if (path === '/api/finished-goods/product-catalogue' && method === 'GET') {
    return ok(
      mfgFgStore.catalogue.filter(
        (c) =>
          (!status || status === 'all' || c.status === status) &&
          (!search || `${c.sku} ${c.productName} ${c.category} ${c.gradeCode}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/finished-goods/product-catalogue' && method === 'POST') {
    const created: ProductCatalogueItem = {
      _id: nextId('fg-cat'),
      sku: String(body['sku'] ?? '').toUpperCase(),
      productName: String(body['productName'] ?? ''),
      category: String(body['category'] ?? 'Resin'),
      gradeCode: String(body['gradeCode'] ?? ''),
      specifications: String(body['specifications'] ?? ''),
      unit: String(body['unit'] ?? 'kg'),
      standardPrice: Number(body['standardPrice'] ?? 0),
      packagingSpec: String(body['packagingSpec'] ?? ''),
      status: (body['status'] as ProductCatalogueItem['status']) ?? 'active',
      notes: String(body['notes'] ?? ''),
      createdAt: new Date().toISOString(),
    };
    mfgFgStore.catalogue.unshift(created);
    return ok(created);
  }
  if (/^\/api\/finished-goods\/product-catalogue\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.catalogue.find((c) => c._id === id);
    if (!item) return fail(404, 'Product catalogue item not found');
    Object.assign(item, body);
    return ok({ ...item });
  }
  if (/^\/api\/finished-goods\/product-catalogue\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.catalogue = mfgFgStore.catalogue.filter((c) => c._id !== id);
    return ok({ deleted: true });
  }

  // ── Finished Goods Stock ────────────────────────────────────────────────────
  if (path === '/api/finished-goods/stock/summary' && method === 'GET') {
    const items = mfgFgStore.stocks;
    const summary: FinishedGoodsStockSummary = {
      totalSkus: items.length,
      inStockCount: items.filter((s) => s.status === 'in_stock').length,
      lowStockCount: items.filter((s) => s.status === 'low_stock').length,
      outOfStockCount: items.filter((s) => s.status === 'out_of_stock').length,
      qcHoldCount: items.filter((s) => s.status === 'qc_hold').length,
      totalPendingQcQty: round2(items.reduce((acc, s) => acc + s.pendingQcQty, 0)),
      totalAvailableQty: round2(items.reduce((acc, s) => acc + s.availableQty, 0)),
      totalPackedQty: round2(items.reduce((acc, s) => acc + s.packedQty, 0)),
      totalRejectedQty: round2(items.reduce((acc, s) => acc + s.rejectedQty, 0)),
      totalStockValue: round2(items.reduce((acc, s) => acc + (s.availableQty + s.packedQty) * s.unitCost, 0)),
    };
    return ok(summary);
  }
  if (path === '/api/finished-goods/stock' && method === 'GET') {
    return ok(
      mfgFgStore.stocks.filter(
        (s) =>
          (!status || status === 'all' || s.status === status) &&
          (!search || `${s.sku} ${s.productName} ${s.location}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (/^\/api\/finished-goods\/stock\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.stocks.find((s) => s._id === id);
    return item ? ok(item) : fail(404, 'Stock record not found');
  }
  if (path === '/api/finished-goods/stock' && method === 'POST') {
    const created: FinishedGoodsStockItem = {
      _id: nextId('fg-stk'),
      productId: body['productId'] as string | undefined,
      sku: String(body['sku'] ?? '').toUpperCase(),
      productName: String(body['productName'] ?? ''),
      unit: String(body['unit'] ?? 'kg'),
      pendingQcQty: 0,
      availableQty: 0,
      packedQty: 0,
      rejectedQty: 0,
      reorderLevel: Number(body['reorderLevel'] ?? 0),
      unitCost: Number(body['unitCost'] ?? 0),
      location: String(body['location'] ?? 'FG Store'),
      status: 'out_of_stock',
      batches: [],
      movements: [],
    };
    mfgFgStore.stocks.unshift(created);
    return ok(created);
  }
  if (/^\/api\/finished-goods\/stock\/[^/]+\/adjust$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const item = mfgFgStore.stocks.find((s) => s._id === id);
    if (!item) return fail(404, 'Stock item not found');
    const type = String(body['type'] ?? '');
    if (type !== 'manual_in' && type !== 'manual_out') {
      return fail(400, 'Unapproved stock releases are prevented; complete Quality Control release first.');
    }
    const qty = Number(body['qty'] ?? 0);
    if (qty <= 0) return fail(400, 'Quantity must be positive.');
    if (type === 'manual_out' && item.availableQty < qty) return fail(400, 'Insufficient available stock.');
    item.availableQty = round2(type === 'manual_in' ? item.availableQty + qty : item.availableQty - qty);
    item.status = computeStockStatus(item);
    item.movements.unshift({
      _id: nextId('mov'),
      type,
      qty,
      batchNumber: String(body['batchNumber'] ?? ''),
      referenceNumber: String(body['referenceNumber'] ?? ''),
      notes: String(body['notes'] ?? ''),
      recordedBy: actorName(),
      recordedAt: new Date().toISOString(),
    });
    return ok({ ...item });
  }
  if (/^\/api\/finished-goods\/stock\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const item = mfgFgStore.stocks.find((s) => s._id === id);
    if (!item) return fail(404, 'Stock item not found');
    Object.assign(item, body);
    item.status = computeStockStatus(item);
    return ok({ ...item });
  }
  if (/^\/api\/finished-goods\/stock\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.stocks = mfgFgStore.stocks.filter((s) => s._id !== id);
    return ok({ deleted: true });
  }

  // ── Quality Control ─────────────────────────────────────────────────────────
  if (path === '/api/finished-goods/quality-control' && method === 'GET') {
    const releaseStatus = query.get('releaseStatus') ?? '';
    return ok(
      mfgFgStore.qcs.filter(
        (q) =>
          (!status || status === 'all' || q.status === status) &&
          (!releaseStatus || releaseStatus === 'all' || q.releaseStatus === releaseStatus) &&
          (!search || `${q.qcNumber} ${q.sku} ${q.productName} ${q.batchNumber}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/finished-goods/quality-control' && method === 'POST') {
    const inspectedQty = Number(body['inspectedQty'] ?? 0);
    const approvedQty = Number(body['approvedQty'] ?? 0);
    const rejectedQty = Number(body['rejectedQty'] ?? 0);
    if (inspectedQty <= 0 || approvedQty < 0 || rejectedQty < 0 || approvedQty + rejectedQty > inspectedQty) {
      return fail(400, 'Approved + rejected quantity cannot exceed inspected quantity.');
    }
    const created: QualityControlRecord = {
      _id: nextId('qc'),
      qcNumber: nextCode('QC', false),
      sku: String(body['sku'] ?? '').toUpperCase(),
      productName: String(body['productName'] ?? ''),
      batchNumber: String(body['batchNumber'] ?? '').toUpperCase(),
      unit: String(body['unit'] ?? 'kg'),
      inspectedQty,
      approvedQty,
      rejectedQty,
      checklist: (body['checklist'] as QualityControlRecord['checklist']) ?? [],
      status: (body['status'] as QualityControlRecord['status']) ?? 'pending',
      releaseStatus: 'held',
      inspectorName: String(body['inspectorName'] ?? actorName()),
      inspectionDate: String(body['inspectionDate'] ?? new Date().toISOString().slice(0, 10)),
      remarks: String(body['remarks'] ?? ''),
    };
    mfgFgStore.qcs.unshift(created);
    return ok(created);
  }
  if (/^\/api\/finished-goods\/quality-control\/[^/]+\/release$/.test(path) && method === 'POST') {
    const id = path.split('/')[4];
    const qc = mfgFgStore.qcs.find((q) => q._id === id);
    if (!qc) return fail(404, 'Quality control record not found');
    if (qc.status !== 'passed' || qc.approvedQty <= 0) {
      return fail(400, 'Cannot release stock: Quality Control inspection must pass with approved quantity > 0.');
    }
    if (qc.releaseStatus === 'released') return fail(409, 'Quality control batch is already released.');
    qc.releaseStatus = 'released';
    qc.releasedAt = new Date().toISOString();
    qc.releasedBy = String(body['releasedBy'] ?? actorName());

    const stock = mfgFgStore.stocks.find((s) => s.sku === qc.sku);
    if (stock) {
      stock.pendingQcQty = round2(Math.max(0, stock.pendingQcQty - (qc.approvedQty + qc.rejectedQty)));
      stock.availableQty = round2(stock.availableQty + qc.approvedQty);
      stock.rejectedQty = round2(stock.rejectedQty + qc.rejectedQty);
      stock.status = computeStockStatus(stock);
      const batch = stock.batches.find((b) => b.batchNumber === qc.batchNumber);
      if (batch) {
        batch.qcStatus = 'released';
        batch.pendingQcQty = 0;
        batch.availableQty = round2(batch.availableQty + qc.approvedQty);
        batch.rejectedQty = round2(batch.rejectedQty + qc.rejectedQty);
      }
      stock.movements.unshift({
        _id: nextId('mov'),
        type: 'qc_release',
        qty: qc.approvedQty,
        batchNumber: qc.batchNumber,
        referenceNumber: qc.qcNumber,
        notes: 'Cleared by Quality Control',
        recordedBy: qc.releasedBy,
        recordedAt: qc.releasedAt,
      });
    }
    const receipt = mfgFgStore.receipts.find((r) => r._id === qc.productionReceiptId);
    if (receipt) receipt.handoffStatus = 'qc_released';
    return ok({ ...qc });
  }
  if (/^\/api\/finished-goods\/quality-control\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const qc = mfgFgStore.qcs.find((q) => q._id === id);
    if (!qc) return fail(404, 'Quality control record not found');
    Object.assign(qc, body);
    return ok({ ...qc });
  }
  if (/^\/api\/finished-goods\/quality-control\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.qcs = mfgFgStore.qcs.filter((q) => q._id !== id);
    return ok({ deleted: true });
  }

  // ── Packaging ───────────────────────────────────────────────────────────────
  if (path === '/api/finished-goods/packaging' && method === 'GET') {
    return ok(
      mfgFgStore.packagings.filter(
        (p) =>
          (!status || status === 'all' || p.status === status) &&
          (!search || `${p.packagingNumber} ${p.sku} ${p.batchNumber} ${p.containerType}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (path === '/api/finished-goods/packaging' && method === 'POST') {
    const qc = mfgFgStore.qcs.find((q) => q._id === body['qcInspectionId']);
    if (!qc || qc.releaseStatus !== 'released') {
      return fail(400, 'Packaging requires a released Quality Control batch.');
    }
    const unitsPerPack = Number(body['unitsPerPack'] ?? 0);
    const packCount = Number(body['packCount'] ?? 0);
    const totalPackedQty = round2(unitsPerPack * packCount);
    const stock = mfgFgStore.stocks.find((s) => s.sku === qc.sku);
    if (!stock || stock.availableQty < totalPackedQty) {
      return fail(400, 'Insufficient released available stock for packaging.');
    }
    stock.availableQty = round2(stock.availableQty - totalPackedQty);
    stock.packedQty = round2(stock.packedQty + totalPackedQty);
    stock.status = computeStockStatus(stock);
    const overheadPerUnit = Number(body['packagingOverheadPerUnit'] ?? 0);
    const created: PackagingRecord = {
      _id: nextId('pkg'),
      packagingNumber: nextCode('PKG', false),
      productId: qc.productId,
      sku: qc.sku,
      productName: qc.productName,
      batchNumber: qc.batchNumber,
      qcInspectionId: qc._id,
      qcNumber: qc.qcNumber,
      containerType: String(body['containerType'] ?? '200kg MS Drum'),
      packSpec: String(body['packSpec'] ?? ''),
      unitsPerPack,
      packCount,
      totalPackedQty,
      dispatchReadyUnits: Number(body['dispatchReadyUnits'] ?? packCount),
      packagingOverheadPerUnit: overheadPerUnit,
      totalPackagingOverhead: round2(totalPackedQty * overheadPerUnit),
      packedBy: String(body['packedBy'] ?? actorName()),
      packedDate: String(body['packedDate'] ?? new Date().toISOString().slice(0, 10)),
      status: (body['status'] as PackagingRecord['status']) ?? 'packed',
      notes: String(body['notes'] ?? ''),
    };
    mfgFgStore.packagings.unshift(created);
    return ok(created);
  }
  if (/^\/api\/finished-goods\/packaging\/[^/]+\/finalize$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const pkg = mfgFgStore.packagings.find((p) => p._id === id);
    if (!pkg) return fail(404, 'Packaging record not found');
    pkg.status = (body['status'] as PackagingRecord['status']) ?? 'dispatch_ready';
    if ('dispatchReadyUnits' in body) pkg.dispatchReadyUnits = Number(body['dispatchReadyUnits'] ?? pkg.packCount);
    return ok({ ...pkg });
  }
  if (/^\/api\/finished-goods\/packaging\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const pkg = mfgFgStore.packagings.find((p) => p._id === id);
    if (!pkg) return fail(404, 'Packaging record not found');
    Object.assign(pkg, body);
    return ok({ ...pkg });
  }
  if (/^\/api\/finished-goods\/packaging\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.packagings = mfgFgStore.packagings.filter((p) => p._id !== id);
    return ok({ deleted: true });
  }

  // ── Product Costing ─────────────────────────────────────────────────────────
  if (path === '/api/finished-goods/product-costing' && method === 'GET') {
    return ok(
      mfgFgStore.costings.filter(
        (c) =>
          (!status || status === 'all' || c.status === status) &&
          (!search || `${c.costingNumber} ${c.sku} ${c.productName} ${c.productionOrderNumber ?? ''}`.toLowerCase().includes(search)),
      ),
    );
  }
  if (/^\/api\/finished-goods\/product-costing\/calculate\/[^/]+$/.test(path) && method === 'POST') {
    const orderId = path.split('/').pop()!;
    const order = mfgFgStore.orders.find((o) => o._id === orderId);
    if (!order) return fail(404, 'Production order not found');
    const receipts = mfgFgStore.receipts.filter((r) => r.productionOrderId === orderId);
    const scraps = mfgFgStore.scraps.filter((s) => s.productionOrderId === orderId);
    const qcs = mfgFgStore.qcs.filter((q) => q.productionOrderId === orderId);
    const packs = mfgFgStore.packagings.filter((p) => qcs.some((q) => q._id === p.qcInspectionId));
    const grossProducedQty = round2(receipts.reduce((s, r) => s + r.producedQty, 0)) || order.targetQty;
    const wastageScrapQty = round2(scraps.reduce((s, sc) => s + sc.scrapQty, 0));
    const qcRejectedQty = round2(qcs.reduce((s, q) => s + q.rejectedQty, 0));
    const netApprovedQty = round2(qcs.reduce((s, q) => s + q.approvedQty, 0)) || Math.max(1, grossProducedQty - qcRejectedQty);
    const materialCost = order.issuedMaterialCost;
    const wastageCost = round2(scraps.reduce((s, sc) => s + sc.netLossCost, 0));
    const laborAndProcessingCost = Number(body['laborAndProcessingCost'] ?? 0);
    const packagingOverhead = Number(body['packagingOverhead'] ?? packs.reduce((s, p) => s + p.totalPackagingOverhead, 0));
    const totalBatchCost = round2(materialCost + wastageCost + laborAndProcessingCost + packagingOverhead);
    const created: ProductCostingRecord = {
      _id: nextId('cst'),
      costingNumber: nextCode('FG-CST', false),
      productionOrderId: order._id,
      productionOrderNumber: order.orderNumber,
      productionReceiptId: receipts[0]?._id,
      productionReceiptNumber: receipts[0]?.receiptNumber,
      sku: order.productSku,
      productName: order.productName,
      batchNumber: receipts[0]?.batchNumber ?? 'BATCH-01',
      unit: order.unit,
      grossProducedQty,
      wastageScrapQty,
      qcRejectedQty,
      netApprovedQty,
      materialCost,
      wastageCost,
      laborAndProcessingCost,
      packagingOverhead,
      totalBatchCost,
      unitCost: round2(totalBatchCost / Math.max(1, netApprovedQty)),
      status: (body['status'] as ProductCostingRecord['status']) ?? 'draft',
      calculatedAt: new Date().toISOString(),
      notes: String(body['notes'] ?? ''),
    };
    mfgFgStore.costings.unshift(created);
    return ok(created);
  }
  if (path === '/api/finished-goods/product-costing' && method === 'POST') {
    const netApprovedQty = Number(body['netApprovedQty'] ?? 1);
    const totalBatchCost = round2(
      Number(body['materialCost'] ?? 0) +
        Number(body['wastageCost'] ?? 0) +
        Number(body['laborAndProcessingCost'] ?? 0) +
        Number(body['packagingOverhead'] ?? 0),
    );
    const created: ProductCostingRecord = {
      _id: nextId('cst'),
      costingNumber: nextCode('FG-CST', false),
      sku: String(body['sku'] ?? '').toUpperCase(),
      productName: String(body['productName'] ?? ''),
      batchNumber: String(body['batchNumber'] ?? ''),
      unit: String(body['unit'] ?? 'kg'),
      grossProducedQty: Number(body['grossProducedQty'] ?? netApprovedQty),
      wastageScrapQty: Number(body['wastageScrapQty'] ?? 0),
      qcRejectedQty: Number(body['qcRejectedQty'] ?? 0),
      netApprovedQty,
      materialCost: Number(body['materialCost'] ?? 0),
      wastageCost: Number(body['wastageCost'] ?? 0),
      laborAndProcessingCost: Number(body['laborAndProcessingCost'] ?? 0),
      packagingOverhead: Number(body['packagingOverhead'] ?? 0),
      totalBatchCost,
      unitCost: round2(totalBatchCost / Math.max(1, netApprovedQty)),
      status: 'draft',
      calculatedAt: new Date().toISOString(),
      notes: String(body['notes'] ?? ''),
    };
    mfgFgStore.costings.unshift(created);
    return ok(created);
  }
  if (/^\/api\/finished-goods\/product-costing\/[^/]+\/finalize$/.test(path) && method === 'PATCH') {
    const id = path.split('/')[4];
    const cst = mfgFgStore.costings.find((c) => c._id === id);
    if (!cst) return fail(404, 'Product costing not found');
    cst.status = 'finalized';
    return ok({ ...cst });
  }
  if (/^\/api\/finished-goods\/product-costing\/[^/]+$/.test(path) && method === 'PUT') {
    const id = path.split('/').pop()!;
    const cst = mfgFgStore.costings.find((c) => c._id === id);
    if (!cst) return fail(404, 'Product costing not found');
    Object.assign(cst, body);
    cst.totalBatchCost = round2(cst.materialCost + cst.wastageCost + cst.laborAndProcessingCost + cst.packagingOverhead);
    cst.unitCost = round2(cst.totalBatchCost / Math.max(1, cst.netApprovedQty));
    return ok({ ...cst });
  }
  if (/^\/api\/finished-goods\/product-costing\/[^/]+$/.test(path) && method === 'DELETE') {
    const id = path.split('/').pop()!;
    mfgFgStore.costings = mfgFgStore.costings.filter((c) => c._id !== id);
    return ok({ deleted: true });
  }

  return null;
}
