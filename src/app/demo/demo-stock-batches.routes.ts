import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  BatchItemScanAction,
  CreateBatchQrItemsPayload,
  ExpiringQrItemAlert,
  StockAlertsResponse,
  StockBatchItemRecord,
  StockBatchItemsSummary,
  StockBatchPayload,
  StockBatchRecord,
  StockBatchUpdatePayload,
  StockItemRecord,
  StockOptionProduct,
  StockAdjustPayload,
  StockQrAdjustPayload,
  StockQrAnyDetailResponse,
  StockQrDetailResponse,
  StockQrItemDetailResponse,
} from '../interface/others';
import type {
  AddPurchaseToStockPayload,
  PurchaseReturnRecord,
  PurchaseReturnRefundPayload,
  PurchaseReturnReplacementPayload,
  PurchaseStockEntryPayload,
  PurchaseStockTransferRecord,
  PurchaseStockTransferResult,
} from '../interface/purchase';
import { round2 } from '../utils/gst';
import { SR_RESINS_PRODUCT_MASTER, SR_RESINS_STOCK_SHEET_DATE } from './demo-sr-resins-products.data';
import type { DemoDatabase } from './demo-seed';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';
import {
  addDemoBatchItems,
  buildDemo185BatchItems,
  computeBatchExpiry,
  deleteDemoBatchItemsForProduct,
  findDemoBatchItem,
  getAllDemoBatchItems,
  getDemoMovements,
  listDemoBatchItemsForBatch,
  nextBatchItemId,
  recalculateFromBatches,
  recordDemoMovement,
  refreshBatchItemView,
  refreshStockView,
  replaceDemoBatchItemsForBatch,
} from './demo-stock-model';

const MS_PER_DAY = 86_400_000;

type RouteResult = ReturnType<HttpInterceptorFn> | null;

interface StockSource {
  sourceType: NonNullable<StockBatchPayload['sourceType']>;
  sourceId: string;
  sourceNumber: string;
  supplierName: string;
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
}

class DemoRouteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function resolveDemoPoRef(
  db: DemoDatabase,
  poId?: string,
  poNum?: string,
): { purchaseOrderId?: string; purchaseOrderNumber: string } {
  if (poId) {
    const found = db.purchaseOrders.find((p) => p._id === poId);
    if (!found) throw new DemoRouteError(404, 'Linked purchase order not found');
    return { purchaseOrderId: found._id, purchaseOrderNumber: found.orderNumber };
  }
  if (poNum?.trim()) {
    const normalized = poNum.trim().toUpperCase();
    const found = db.purchaseOrders.find((p) => p.orderNumber.toUpperCase() === normalized);
    return found
      ? { purchaseOrderId: found._id, purchaseOrderNumber: found.orderNumber }
      : { purchaseOrderNumber: normalized };
  }
  return { purchaseOrderNumber: '' };
}

function buildBatch(
  payload: StockBatchPayload,
  fallbackSupplier: string,
  nextId: DemoRouteHelpers['nextId'],
  poRef?: { purchaseOrderId?: string; purchaseOrderNumber?: string },
): StockBatchRecord {
  const batchId = nextId('batch');
  const poNumber = poRef?.purchaseOrderNumber || payload.purchaseOrderNumber || '';
  return {
    _id: batchId,
    sku: payload.sku.trim().toUpperCase(),
    expiryDate: payload.expiryDate ?? null,
    purchasePrice: round2(Number(payload.purchasePrice ?? 0)),
    quantity: round2(Number(payload.quantity ?? 0)),
    packSize: payload.packSize ?? '',
    supplierName: payload.supplierName || fallbackSupplier,
    receivedDate: payload.receivedDate ?? new Date().toISOString(),
    sourceType: payload.sourceType ?? 'manual',
    sourceId: payload.sourceId ?? '',
    sourceNumber: payload.sourceNumber ?? '',
    purchaseOrderId: poRef?.purchaseOrderId || payload.purchaseOrderId || undefined,
    purchaseOrderNumber: poNumber,
    qrCode: `SRB:${batchId}`,
    qrPath: `/qr/${batchId}`,
    qrPrintCount: 0,
    notes: payload.notes ?? '',
    expiryStatus: 'no_expiry',
    daysToExpiry: null,
    batchValue: 0,
  };
}

function generateProductSku(itemName: string): string {
  const slug = itemName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 8);
  const suffix = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .toUpperCase()
    .padStart(4, '0');
  return `PRD-${slug || 'ITEM'}-${suffix}`;
}

function assertBatchSkuUnique(db: DemoDatabase, sku: string, excludeBatchId?: string): void {
  const normalized = sku.trim().toUpperCase();
  const clash = db.stocks.some((product) =>
    product.batches.some((batch) => batch.sku.toUpperCase() === normalized && batch._id !== excludeBatchId),
  );
  if (clash) throw new DemoRouteError(409, `Batch SKU ${normalized} already exists`);
}

function toOption(product: StockItemRecord): StockOptionProduct {
  return {
    _id: product._id,
    sku: product.sku,
    itemName: product.itemName,
    itemType: product.itemType,
    category: product.category,
    hsnCode: product.hsnCode ?? '',
    unit: product.unit,
    currentQty: product.currentQty,
    reorderLevel: product.reorderLevel,
    status: product.status,
    batches: product.batches.map((b) => ({
      _id: b._id,
      sku: b.sku,
      expiryDate: b.expiryDate ?? null,
      purchasePrice: b.purchasePrice,
      quantity: b.quantity,
      packSize: b.packSize ?? '',
      expiryStatus: b.expiryStatus,
      daysToExpiry: b.daysToExpiry,
    })),
  };
}

function buildAlerts(db: DemoDatabase): StockAlertsResponse {
  const products = db.stocks.map(refreshStockView);
  const lowStockProducts = products
    .filter((p) => p.lowStockAlert)
    .map((p) => ({
      productId: p._id,
      sku: p.sku,
      itemName: p.itemName,
      category: p.category,
      unit: p.unit,
      currentQty: p.currentQty,
      reorderLevel: p.reorderLevel,
      status: p.status,
      batchCount: p.batchCount,
    }));
  const expiringBatches = products
    .flatMap((p) =>
      p.batches
        .filter((b) => b.quantity > 0 && (b.expiryStatus === 'expired' || b.expiryStatus === 'expiring_soon'))
        .map((b) => ({
          productId: p._id,
          productName: p.itemName,
          unit: p.unit,
          batchId: b._id,
          batchSku: b.sku,
          packSize: b.packSize ?? '',
          quantity: b.quantity,
          purchasePrice: b.purchasePrice,
          expiryDate: b.expiryDate ?? null,
          daysToExpiry: b.daysToExpiry,
          expiryStatus: b.expiryStatus,
          expiryAlertDays: p.expiryAlertDays,
        })),
    )
    .sort((a, b) => (a.daysToExpiry ?? 9999) - (b.daysToExpiry ?? 9999));
  const productById = new Map(products.map((p) => [p._id, p]));
  const expiringQrItems: ExpiringQrItemAlert[] = getAllDemoBatchItems()
    .filter((item) => item.status === 'stored')
    .flatMap((item) => {
      const product = productById.get(item.productId);
      if (!product) return [];
      const alertDays = product.expiryAlertDays ?? 30;
      const { expiryStatus, daysToExpiry } = computeBatchExpiry(item.expiryDate, alertDays);
      if (expiryStatus !== 'expired' && expiryStatus !== 'expiring_soon') return [];
      const batch = product.batches.find((b) => b._id === item.batchId);
      return [
        {
          productId: product._id,
          productName: product.itemName,
          unit: product.unit,
          unitLabel: item.unitLabel || 'One drum',
          batchId: item.batchId,
          batchSku: item.productSku || batch?.sku || '',
          itemId: item._id,
          drumId: item.drumId,
          materialName: item.materialName,
          location: item.location || '',
          expiryDate: item.expiryDate ?? null,
          daysToExpiry,
          expiryStatus,
          status: item.status,
        },
      ];
    })
    .sort((a, b) => (a.daysToExpiry ?? 9999) - (b.daysToExpiry ?? 9999));

  const outOfStockCount = lowStockProducts.filter((p) => p.status === 'out_of_stock').length;
  const expiredBatchCount = expiringBatches.filter((b) => b.expiryStatus === 'expired').length;
  const expiredQrItemCount = expiringQrItems.filter((i) => i.expiryStatus === 'expired').length;
  return {
    lowStockProducts,
    expiringBatches,
    expiringQrItems,
    summary: {
      lowStockCount: lowStockProducts.length - outOfStockCount,
      outOfStockCount,
      expiredBatchCount,
      expiringSoonBatchCount: expiringBatches.length - expiredBatchCount,
      expiredQrItemCount,
      expiringSoonQrItemCount: expiringQrItems.length - expiredQrItemCount,
      totalAlerts: lowStockProducts.length + expiringBatches.length + expiringQrItems.length,
    },
  };
}

function ingestStockEntry(
  db: DemoDatabase,
  entry: PurchaseStockEntryPayload,
  source: StockSource,
  purchasePrice: number,
  nextId: DemoRouteHelpers['nextId'],
): PurchaseStockTransferResult {
  const quantity = Number(entry.quantity);
  if (!(quantity > 0)) {
    throw new DemoRouteError(400, 'Quantity to add to stock must be greater than zero');
  }

  if (entry.mode === 'existing_batch') {
    if (!entry.productId || !entry.batchId) {
      throw new DemoRouteError(400, 'Select both a product and an existing batch to add stock');
    }
    const product = db.stocks.find((p) => p._id === entry.productId);
    if (!product) throw new DemoRouteError(404, 'Selected stock product not found');
    const batch = product.batches.find((b) => b._id === entry.batchId);
    if (!batch) throw new DemoRouteError(404, 'Selected stock batch not found');

    const prevQty = round2(batch.quantity ?? 0);
    batch.quantity = round2(prevQty + quantity);
    if (purchasePrice >= 0) batch.purchasePrice = round2(purchasePrice);
    if (entry.expiryDate) batch.expiryDate = entry.expiryDate;
    if (source.supplierName) batch.supplierName = source.supplierName;
    if (source.purchaseOrderNumber && !batch.purchaseOrderNumber) {
      batch.purchaseOrderId = source.purchaseOrderId;
      batch.purchaseOrderNumber = source.purchaseOrderNumber;
    }
    if (entry.notes) batch.notes = batch.notes ? `${batch.notes} | ${entry.notes}` : entry.notes;
    recalculateFromBatches(product);
    product.lastPurchaseDate = new Date().toISOString();
    if (source.supplierName) product.supplierName = source.supplierName;
    if (source.purchaseOrderNumber && !product.purchaseOrderNumber) {
      product.purchaseOrderId = source.purchaseOrderId;
      product.purchaseOrderNumber = source.purchaseOrderNumber;
    }
    recordDemoMovement(batch._id, {
      type: 'purchase_in',
      deltaQty: round2(quantity),
      previousQty: prevQty,
      newQty: batch.quantity,
      sourceNumber: source.sourceNumber,
      notes: entry.notes || `Stocked from ${source.sourceNumber}`,
    });
    refreshStockView(product);
    return {
      productId: product._id,
      productName: product.itemName,
      batchId: batch._id,
      batchSku: batch.sku,
      quantityAdded: round2(quantity),
      newBatchQty: batch.quantity,
      newProductQty: product.currentQty,
    };
  }

  const batchSku = entry.batchSku?.trim().toUpperCase();
  if (!batchSku || batchSku.length < 2) {
    throw new DemoRouteError(400, 'Provide a valid batch SKU (at least 2 characters) for the new batch');
  }
  assertBatchSkuUnique(db, batchSku);

  let product: StockItemRecord | undefined;
  if (entry.productId) {
    product = db.stocks.find((p) => p._id === entry.productId);
    if (!product) throw new DemoRouteError(404, 'Selected stock product not found');
  } else if (entry.newProduct?.itemName?.trim()) {
    const np = entry.newProduct;
    product = refreshStockView({
      _id: nextId('stk'),
      sku: generateProductSku(np.itemName),
      itemName: np.itemName.trim(),
      itemType: np.itemType ?? 'raw_material',
      category: np.category?.trim() || 'Resin',
      hsnCode: np.hsnCode?.trim() || '',
      unit: np.unit?.trim() || 'kg',
      currentQty: 0,
      reorderLevel: round2(np.reorderLevel ?? 0),
      expiryAlertDays: np.expiryAlertDays ?? 30,
      unitCost: round2(purchasePrice),
      location: np.location?.trim() || 'Main Store',
      supplierName: source.supplierName,
      purchaseOrderId: source.purchaseOrderId,
      purchaseOrderNumber: source.purchaseOrderNumber ?? '',
      batches: [],
      batchCount: 0,
      status: 'out_of_stock',
      stockValue: 0,
      lowStockAlert: true,
      expiredBatchCount: 0,
      expiringSoonBatchCount: 0,
    });
    db.stocks.unshift(product);
  } else {
    throw new DemoRouteError(400, 'Select an existing product or enter new product details');
  }

  const batch = buildBatch(
    {
      sku: batchSku,
      expiryDate: entry.expiryDate ?? null,
      purchasePrice: purchasePrice ?? product.unitCost ?? 0,
      quantity,
      packSize: entry.packSize,
      supplierName: source.supplierName,
      sourceType: source.sourceType,
      sourceId: source.sourceId,
      sourceNumber: source.sourceNumber,
      purchaseOrderId: source.purchaseOrderId,
      purchaseOrderNumber: source.purchaseOrderNumber,
      notes: entry.notes ?? '',
    },
    product.supplierName ?? '',
    nextId,
  );
  product.batches.push(batch);
  recalculateFromBatches(product);
  product.lastPurchaseDate = batch.receivedDate ?? new Date().toISOString();
  if (source.supplierName) product.supplierName = source.supplierName;
  if (source.purchaseOrderNumber && !product.purchaseOrderNumber) {
    product.purchaseOrderId = source.purchaseOrderId;
    product.purchaseOrderNumber = source.purchaseOrderNumber;
  }
  refreshStockView(product);
  const stored = product.batches.find((b) => b._id === batch._id) ?? batch;
  recordDemoMovement(stored._id, {
    type: 'purchase_in',
    deltaQty: round2(quantity),
    previousQty: 0,
    newQty: stored.quantity,
    sourceNumber: source.sourceNumber,
    notes: entry.notes || `Stocked from ${source.sourceNumber}`,
  });
  return {
    productId: product._id,
    productName: product.itemName,
    batchId: stored._id,
    batchSku: stored.sku,
    quantityAdded: round2(quantity),
    newBatchQty: stored.quantity,
    newProductQty: product.currentQty,
  };
}

interface StockableLine {
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  stockedQty?: number;
}

/** Applies add-to-stock entries atomically: any failure restores the stock list and the document. */
function addLinesToStock(
  db: DemoDatabase,
  lines: StockableLine[],
  entries: PurchaseStockEntryPayload[],
  source: Omit<StockSource, 'sourceType'> & { sourceType: StockSource['sourceType'] },
  actor: string,
  nextId: DemoRouteHelpers['nextId'],
): { transfers: PurchaseStockTransferResult[]; records: PurchaseStockTransferRecord[]; lines: StockableLine[] } {
  const stockSnapshot = structuredClone(db.stocks);
  const draftLines = structuredClone(lines);
  const transfers: PurchaseStockTransferResult[] = [];
  const records: PurchaseStockTransferRecord[] = [];
  try {
    for (const entry of entries) {
      const line = draftLines[entry.lineIndex];
      if (!line) {
        throw new DemoRouteError(400, `Item at row ${entry.lineIndex + 1} was not found`);
      }
      const alreadyStocked = line.stockedQty ?? 0;
      const remaining = round2(line.quantity - alreadyStocked);
      if (Number(entry.quantity) > remaining + 1e-6) {
        throw new DemoRouteError(
          400,
          `Cannot add ${entry.quantity} ${line.unit} for ${line.itemName}; only ${remaining} ${line.unit} remaining to stock`,
        );
      }
      const purchasePrice = entry.purchasePrice ?? line.unitPrice;
      const ingested = ingestStockEntry(
        db,
        entry,
        {
          ...source,
        },
        purchasePrice,
        nextId,
      );
      line.stockedQty = round2(alreadyStocked + Number(entry.quantity));
      transfers.push(ingested);
      records.push({
        transferredAt: new Date().toISOString(),
        lineIndex: entry.lineIndex,
        itemName: line.itemName,
        mode: entry.mode,
        productId: ingested.productId,
        productName: ingested.productName,
        batchId: ingested.batchId,
        batchSku: ingested.batchSku,
        quantity: ingested.quantityAdded,
        purchasePrice: round2(purchasePrice),
        expiryDate: entry.expiryDate ?? undefined,
        recordedBy: actor,
      });
    }
  } catch (error) {
    db.stocks = stockSnapshot;
    throw error;
  }
  return { transfers, records, lines: draftLines };
}

function isOrderInvoicedAndReceived(items: Array<{ quantity: number; receivedQty?: number; invoicedQty?: number }>, status: string): boolean {
  if (status === 'cancelled' || items.length === 0) return false;
  return items.every((l) => (l.receivedQty ?? 0) >= l.quantity && (l.invoicedQty ?? 0) >= l.quantity);
}

function summarizeBatchItems(items: StockBatchItemRecord[]): StockBatchItemsSummary {
  let stored = 0;
  let taken = 0;
  let expiringSoon = 0;
  let expired = 0;
  for (const item of items) {
    if (item.status === 'taken') {
      taken += 1;
    } else {
      stored += 1;
      if (item.expiryStatus === 'expiring_soon') expiringSoon += 1;
      if (item.expiryStatus === 'expired') expired += 1;
    }
  }
  return { total: items.length, stored, taken, expiringSoon, expired };
}

export function buildDemoQrItemDetail(
  db: DemoDatabase,
  itemId: string,
  options: { authenticated: boolean; canUpdate: boolean },
): StockQrItemDetailResponse | null {
  const itemDoc = findDemoBatchItem(itemId);
  if (!itemDoc) return null;
  const rawProduct = db.stocks.find((s) => s._id === itemDoc.productId);
  if (!rawProduct) return null;
  const product = refreshStockView(rawProduct);
  const batch = product.batches.find((b) => b._id === itemDoc.batchId);
  if (!batch) return null;
  const mappedItem = refreshBatchItemView(itemDoc, product.expiryAlertDays);
  return {
    qrId: mappedItem._id,
    qrCode: mappedItem.qrCode,
    qrPath: mappedItem.qrPath,
    qrBaseUrl: '',
    kind: 'batch_item',
    fetchedAt: new Date().toISOString(),
    authenticated: options.authenticated,
    canUpdate: options.canUpdate,
    product: {
      _id: product._id,
      sku: product.sku,
      itemName: product.itemName,
      itemType: product.itemType,
      category: product.category,
      hsnCode: product.hsnCode ?? '',
      unit: product.unit,
      currentQty: product.currentQty,
      reorderLevel: product.reorderLevel,
      status: product.status,
      location: product.location,
      purchaseOrderNumber: product.purchaseOrderNumber ?? '',
      linkedPurchaseOrderNumbers: product.linkedPurchaseOrderNumbers ?? [],
      supplierName: product.supplierName ?? '',
      batchCount: product.batchCount,
      lowStockAlert: product.lowStockAlert,
      ...(options.authenticated ? { unitCost: product.unitCost, stockValue: product.stockValue } : {}),
    },
    batch: {
      _id: batch._id,
      sku: batch.sku,
      quantity: batch.quantity,
      packSize: batch.packSize ?? '',
      expiryDate: batch.expiryDate ?? null,
      expiryStatus: batch.expiryStatus,
      daysToExpiry: batch.daysToExpiry,
      receivedDate: batch.receivedDate ?? null,
      supplierName: batch.supplierName ?? '',
      sourceType: batch.sourceType ?? 'manual',
      sourceNumber: batch.sourceNumber ?? '',
      purchaseOrderNumber: batch.purchaseOrderNumber || product.purchaseOrderNumber || '',
      qrCode: batch.qrCode || `SRB:${batch._id}`,
      qrPrintCount: batch.qrPrintCount ?? 0,
      lastQrPrintedAt: batch.lastQrPrintedAt ?? null,
      lastQrPrintedBy: batch.lastQrPrintedBy ?? '',
      notes: batch.notes ?? '',
      ...(options.authenticated ? { purchasePrice: batch.purchasePrice, batchValue: batch.batchValue } : {}),
    },
    item: mappedItem,
  };
}

export function buildDemoQrDetail(
  db: DemoDatabase,
  qrId: string,
  options: { authenticated: boolean; canUpdate: boolean },
): StockQrAnyDetailResponse | null {
  const itemDetail = buildDemoQrItemDetail(db, qrId, options);
  if (itemDetail) return itemDetail;
  for (const rawProduct of db.stocks) {
    const product = refreshStockView(rawProduct);
    const batch = product.batches.find((b) => b._id === qrId);
    if (batch) {
      return {
        qrId,
        qrCode: batch.qrCode || `SRB:${batch._id}`,
        qrPath: `/qr/${batch._id}`,
        qrBaseUrl: '',
        kind: 'batch',
        fetchedAt: new Date().toISOString(),
        authenticated: options.authenticated,
        canUpdate: options.canUpdate,
        product: {
          _id: product._id,
          sku: product.sku,
          itemName: product.itemName,
          itemType: product.itemType,
          category: product.category,
          hsnCode: product.hsnCode ?? '',
          unit: product.unit,
          currentQty: product.currentQty,
          reorderLevel: product.reorderLevel,
          status: product.status,
          location: product.location,
          purchaseOrderNumber: product.purchaseOrderNumber ?? '',
          linkedPurchaseOrderNumbers: product.linkedPurchaseOrderNumbers ?? [],
          supplierName: product.supplierName ?? '',
          batchCount: product.batchCount,
          lowStockAlert: product.lowStockAlert,
          ...(options.authenticated ? { unitCost: product.unitCost, stockValue: product.stockValue } : {}),
        },
        batch: {
          _id: batch._id,
          sku: batch.sku,
          quantity: batch.quantity,
          packSize: batch.packSize ?? '',
          expiryDate: batch.expiryDate ?? null,
          expiryStatus: batch.expiryStatus,
          daysToExpiry: batch.daysToExpiry,
          receivedDate: batch.receivedDate ?? null,
          supplierName: batch.supplierName ?? '',
          sourceType: batch.sourceType ?? 'manual',
          sourceNumber: batch.sourceNumber ?? '',
          purchaseOrderNumber: batch.purchaseOrderNumber || product.purchaseOrderNumber || '',
          qrCode: batch.qrCode || `SRB:${batch._id}`,
          qrPrintCount: batch.qrPrintCount ?? 0,
          lastQrPrintedAt: batch.lastQrPrintedAt ?? null,
          lastQrPrintedBy: batch.lastQrPrintedBy ?? '',
          notes: batch.notes ?? '',
          ...(options.authenticated
            ? { purchasePrice: batch.purchasePrice, batchValue: batch.batchValue }
            : {}),
        },
        batchesSummary: [],
        movements: getDemoMovements(batch._id),
      };
    }

    if (product._id === qrId) {
      const movements =
        product.batches.length === 0
          ? getDemoMovements(product._id)
          : product.batches
              .flatMap((b) =>
                getDemoMovements(b._id).map((m) => ({
                  ...m,
                  notes: m.notes ? `[${b.sku}] ${m.notes}` : `Batch ${b.sku}`,
                })),
              )
              .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
              .slice(0, 50);

      return {
        qrId,
        qrCode: product.qrCode || `SRI:${product._id}`,
        qrPath: `/qr/${product._id}`,
        qrBaseUrl: '',
        kind: 'stock',
        fetchedAt: new Date().toISOString(),
        authenticated: options.authenticated,
        canUpdate: options.canUpdate,
        product: {
          _id: product._id,
          sku: product.sku,
          itemName: product.itemName,
          itemType: product.itemType,
          category: product.category,
          hsnCode: product.hsnCode ?? '',
          unit: product.unit,
          currentQty: product.currentQty,
          reorderLevel: product.reorderLevel,
          status: product.status,
          location: product.location,
          batchNumber: product.batchNumber ?? '',
          purchaseOrderNumber: product.purchaseOrderNumber ?? '',
          linkedPurchaseOrderNumbers: product.linkedPurchaseOrderNumbers ?? [],
          supplierName: product.supplierName ?? '',
          lastPurchaseDate: product.lastPurchaseDate ?? null,
          batchCount: product.batchCount,
          lowStockAlert: product.lowStockAlert,
          qrPrintCount: product.qrPrintCount ?? 0,
          lastQrPrintedAt: product.lastQrPrintedAt ?? null,
          lastQrPrintedBy: product.lastQrPrintedBy ?? '',
          notes: product.notes ?? '',
          ...(options.authenticated ? { unitCost: product.unitCost, stockValue: product.stockValue } : {}),
        },
        batch: null,
        batchesSummary: product.batches.map((b) => ({
          _id: b._id,
          sku: b.sku,
          quantity: b.quantity,
          packSize: b.packSize ?? '',
          purchaseOrderNumber: b.purchaseOrderNumber ?? '',
          expiryStatus: b.expiryStatus,
          qrPath: `/qr/${b._id}`,
        })),
        movements,
      };
    }
  }
  return null;
}

export function handlePublicQrDemoRoute(
  qrId: string,
  db: DemoDatabase,
  h: Pick<DemoRouteHelpers, 'ok' | 'fail'>,
  options: { authenticated: boolean; canUpdate: boolean },
): ReturnType<HttpInterceptorFn> {
  const detail = buildDemoQrDetail(db, qrId, options);
  return detail ? h.ok(detail) : h.fail(404, 'QR stock record not found');
}

export function handlePublicQrItemDemoRoute(
  itemId: string,
  db: DemoDatabase,
  h: Pick<DemoRouteHelpers, 'ok' | 'fail'>,
  options: { authenticated: boolean; canUpdate: boolean },
): ReturnType<HttpInterceptorFn> {
  const detail = buildDemoQrItemDetail(db, itemId, options);
  return detail ? h.ok(detail) : h.fail(404, 'QR stock item not found');
}

export function handleStockBatchDemoRoute(
  path: string,
  method: string,
  body: Record<string, unknown>,
  db: DemoDatabase,
  h: DemoRouteHelpers,
): RouteResult {
  const { ok, fail, nextId, actorName } = h;
  try {
    return routeStockBatch(path, method, body, db, h);
  } catch (error) {
    if (error instanceof DemoRouteError) return fail(error.status, error.message);
    throw error;
  }

  function routeStockBatch(
    p: string,
    m: string,
    b: Record<string, unknown>,
    database: DemoDatabase,
    helpers: DemoRouteHelpers,
  ): RouteResult {
    // ── Stock lookups ────────────────────────────────────────────────────────
    if (p === '/api/others/stocks/alerts' && m === 'GET') return ok(buildAlerts(database));
    if (p === '/api/others/stocks/purchase-order-options' && m === 'GET') {
      return ok(
        database.purchaseOrders
          .filter((po) => po.status !== 'cancelled')
          .map((po) => ({
            _id: po._id,
            orderNumber: po.orderNumber,
            vendorName: po.vendorSnapshot.companyName || po.vendorSnapshot.name,
            orderDate: po.orderDate,
            status: po.status,
          })),
      );
    }
    if ((p === '/api/others/stocks/options' || p === '/api/purchase/invoices/stock-options') && m === 'GET') {
      return ok(
        [...database.stocks]
          .map(refreshStockView)
          .sort((a, c) => a.itemName.localeCompare(c.itemName))
          .map(toOption),
      );
    }
    if (p === '/api/others/stocks/load-product-master' && m === 'POST') {
      let created = 0;
      let skipped = 0;
      for (const seed of SR_RESINS_PRODUCT_MASTER) {
        const exists = database.stocks.some((s) => s.sku === seed.productCode || s.itemName === seed.itemName);
        if (exists) {
          skipped++;
          continue;
        }
        const batches = seed.batches.map((sb) =>
          buildBatch(
            {
              sku: sb.sku,
              expiryDate: new Date(Date.now() + sb.expiryDaysOffset * MS_PER_DAY).toISOString(),
              purchasePrice: sb.purchasePrice,
              quantity: sb.quantity,
              packSize: sb.packSize,
              supplierName: 'SR Resins Daily Stock',
              receivedDate: SR_RESINS_STOCK_SHEET_DATE.toISOString(),
              sourceType: 'initial_master',
              sourceId: 'DAILY-STOCK-26-08-2026',
              sourceNumber: '26.08.2026',
              notes: sb.notes,
            },
            'SR Resins Daily Stock',
            nextId,
          ),
        );
        const product = refreshStockView({
          _id: nextId('stk'),
          sku: seed.productCode,
          itemName: seed.itemName,
          itemType: seed.itemType,
          category: seed.category,
          hsnCode: seed.hsnCode,
          unit: seed.unit,
          currentQty: 0,
          reorderLevel: seed.reorderLevel,
          expiryAlertDays: seed.expiryAlertDays,
          unitCost: 0,
          location: seed.location,
          supplierName: 'SR Resins Daily Stock',
          lastPurchaseDate: SR_RESINS_STOCK_SHEET_DATE.toISOString(),
          notes: seed.notes,
          batches,
          batchCount: batches.length,
          status: 'out_of_stock',
          stockValue: 0,
          lowStockAlert: false,
          expiredBatchCount: 0,
          expiringSoonBatchCount: 0,
        });
        recalculateFromBatches(product);
        refreshStockView(product);
        database.stocks.push(product);
        created++;
      }
      return ok({ created, skipped, total: SR_RESINS_PRODUCT_MASTER.length });
    }

    // ── Stock products ───────────────────────────────────────────────────────
    if (p === '/api/others/stocks' && m === 'GET') {
      return ok(
        [...database.stocks]
          .map(refreshStockView)
          .sort((a, c) => a.itemType.localeCompare(c.itemType) || a.itemName.localeCompare(c.itemName)),
      );
    }
    const productMatch = /^\/api\/others\/stocks\/([^/]+)$/.exec(p);
    if (productMatch && m === 'GET') {
      const product = database.stocks.find((s) => s._id === productMatch[1]);
      if (!product) return helpers.fail(404, 'Stock item not found');
      return ok({ ...refreshStockView(product) });
    }
    if (p === '/api/others/stocks' && m === 'POST') {
      const sku = String(b['sku'] ?? '').trim().toUpperCase() || generateProductSku(String(b['itemName'] ?? ''));
      if (database.stocks.some((s) => s.sku.toUpperCase() === sku)) {
        return helpers.fail(409, `Stock SKU ${sku} already exists`);
      }
      const rawBatches = (b['batches'] as StockBatchPayload[] | undefined) ?? [];
      const seen = new Set<string>();
      for (const rb of rawBatches) {
        const batchSku = rb.sku.trim().toUpperCase();
        if (seen.has(batchSku)) throw new DemoRouteError(409, `Duplicate batch SKU ${batchSku} in request`);
        seen.add(batchSku);
        assertBatchSkuUnique(database, batchSku);
      }
      const supplier = String(b['supplierName'] ?? '');
      const itemPoRef = resolveDemoPoRef(
        database,
        b['purchaseOrderId'] as string | undefined,
        b['purchaseOrderNumber'] as string | undefined,
      );
      const batches = rawBatches.map((rb) => {
        const batchPo =
          rb.purchaseOrderId || rb.purchaseOrderNumber
            ? resolveDemoPoRef(database, rb.purchaseOrderId, rb.purchaseOrderNumber)
            : itemPoRef;
        return buildBatch(rb, supplier, nextId, batchPo);
      });
      const created = refreshStockView({
        itemName: String(b['itemName'] ?? ''),
        itemType: b['itemType'] as StockItemRecord['itemType'],
        category: String(b['category'] ?? ''),
        hsnCode: String(b['hsnCode'] ?? ''),
        unit: String(b['unit'] ?? 'kg'),
        reorderLevel: round2(Number(b['reorderLevel'] ?? 0)),
        location: String(b['location'] ?? ''),
        supplierName: supplier,
        purchaseOrderId: itemPoRef.purchaseOrderId,
        purchaseOrderNumber: itemPoRef.purchaseOrderNumber,
        notes: String(b['notes'] ?? ''),
        lastPurchaseDate: (b['lastPurchaseDate'] as string | null | undefined) ?? undefined,
        _id: nextId('stk'),
        sku,
        currentQty: round2(Number(b['currentQty'] ?? 0)),
        unitCost: round2(Number(b['unitCost'] ?? 0)),
        expiryAlertDays: Number(b['expiryAlertDays'] ?? 30),
        batchNumber: String(b['batchNumber'] ?? ''),
        batches,
        batchCount: batches.length,
        status: 'out_of_stock',
        stockValue: 0,
        lowStockAlert: false,
        expiredBatchCount: 0,
        expiringSoonBatchCount: 0,
      });
      if (batches.length > 0) {
        recalculateFromBatches(created);
        created.lastPurchaseDate = created.lastPurchaseDate ?? new Date().toISOString();
        refreshStockView(created);
      }
      database.stocks.unshift(created);
      return ok({ ...created });
    }
    const configMatch = /^\/api\/others\/stocks\/([^/]+)\/config$/.exec(p);
    if (configMatch && m === 'PATCH') {
      const product = database.stocks.find((s) => s._id === configMatch[1]);
      if (!product) return helpers.fail(404, 'Stock item not found');
      product.reorderLevel = round2(Number(b['reorderLevel'] ?? product.reorderLevel));
      if (b['expiryAlertDays'] !== undefined) product.expiryAlertDays = Number(b['expiryAlertDays']);
      return ok({ ...refreshStockView(product) });
    }
    const adjustMatch = /^\/api\/others\/stocks\/([^/]+)\/adjust$/.exec(p);
    if (adjustMatch && m === 'PATCH') {
      const product = database.stocks.find((s) => s._id === adjustMatch[1]);
      if (!product) return helpers.fail(404, 'Stock item not found');
      if (product.batches.length > 0) {
        return helpers.fail(400, 'Use batch-level + Qty or Edit actions for products managed with batches');
      }
      const adj = b as unknown as StockAdjustPayload;
      const quantity = Number(adj.quantity);
      if (adj.mode === 'set' && adj.expectedCurrentQty !== product.currentQty) {
        return helpers.fail(409, 'Stock quantity changed. Refresh the item and verify the physical count again.');
      }
      if (adj.mode === 'out' && quantity > product.currentQty) {
        return helpers.fail(400, `Cannot deduct ${quantity} ${product.unit}; only ${product.currentQty} available`);
      }
      const prevQty = product.currentQty;
      product.currentQty = round2(
        adj.mode === 'in'
          ? prevQty + quantity
          : adj.mode === 'out'
            ? prevQty - quantity
            : quantity,
      );
      if (adj.mode === 'in') product.lastPurchaseDate = new Date().toISOString();
      if (adj.batchNumber !== undefined) product.batchNumber = adj.batchNumber;
      if (adj.supplierName !== undefined) product.supplierName = adj.supplierName;
      if (adj.notes !== undefined) product.notes = adj.notes;
      if (product.currentQty !== prevQty) {
        recordDemoMovement(product._id, {
          type: adj.mode,
          deltaQty: round2(product.currentQty - prevQty),
          previousQty: prevQty,
          newQty: product.currentQty,
          sourceNumber: product.purchaseOrderNumber || '',
          notes: adj.notes ?? '',
          recordedBy: actorName(),
        });
      }
      return ok({ ...refreshStockView(product) });
    }
    const qrAdjustMatch = /^\/api\/others\/stocks\/qr\/([^/]+)\/adjust$/.exec(p);
    if (qrAdjustMatch && m === 'PATCH') {
      const qrId = qrAdjustMatch[1];
      const dto = b as unknown as StockQrAdjustPayload;
      const qty = Number(dto.quantity);
      if (Number.isNaN(qty) || (dto.mode === 'set' ? qty < 0 : qty <= 0)) {
        return helpers.fail(400, 'Enter a valid adjustment quantity');
      }
      for (const product of database.stocks) {
        const batch = product.batches.find((x) => x._id === qrId);
        if (batch) {
          const prevQty = round2(batch.quantity ?? 0);
          const nextQty = round2(
            dto.mode === 'in' ? prevQty + qty : dto.mode === 'out' ? prevQty - qty : qty,
          );
          if (nextQty < 0) {
            return helpers.fail(
              400,
              `Cannot deduct ${qty} ${product.unit} from batch ${batch.sku}; only ${prevQty} available`,
            );
          }
          batch.quantity = nextQty;
          if (nextQty !== prevQty) {
            recordDemoMovement(batch._id, {
              type: dto.mode,
              deltaQty: round2(nextQty - prevQty),
              previousQty: prevQty,
              newQty: nextQty,
              sourceNumber: batch.purchaseOrderNumber || batch.sourceNumber || '',
              notes: dto.notes || `${dto.mode === 'in' ? 'Added' : dto.mode === 'out' ? 'Deducted' : 'Audit set'} via QR page`,
              recordedBy: actorName(),
            });
          }
          recalculateFromBatches(product);
          if (nextQty > prevQty) product.lastPurchaseDate = new Date().toISOString();
          refreshStockView(product);
          return ok(buildDemoQrDetail(database, qrId, { authenticated: true, canUpdate: true }));
        }
        if (product._id === qrId) {
          if (product.batches.length > 0) {
            return helpers.fail(
              400,
              'This product tracks inventory by batch. Scan a specific batch QR to update stock.',
            );
          }
          const prevQty = round2(product.currentQty);
          const nextQty = round2(
            dto.mode === 'in' ? prevQty + qty : dto.mode === 'out' ? prevQty - qty : qty,
          );
          if (nextQty < 0) {
            return helpers.fail(
              400,
              `Cannot deduct ${qty} ${product.unit}; only ${prevQty} available`,
            );
          }
          product.currentQty = nextQty;
          if (nextQty !== prevQty) {
            recordDemoMovement(product._id, {
              type: dto.mode,
              deltaQty: round2(nextQty - prevQty),
              previousQty: prevQty,
              newQty: nextQty,
              sourceNumber: product.purchaseOrderNumber || '',
              notes: dto.notes || `${dto.mode === 'in' ? 'Added' : dto.mode === 'out' ? 'Deducted' : 'Audit set'} via QR page`,
              recordedBy: actorName(),
            });
          }
          if (nextQty > prevQty) product.lastPurchaseDate = new Date().toISOString();
          refreshStockView(product);
          return ok(buildDemoQrDetail(database, qrId, { authenticated: true, canUpdate: true }));
        }
      }
      return helpers.fail(404, 'QR stock record not found');
    }
    const stockQrPrintMatch = /^\/api\/others\/stocks\/([^/]+)\/qr-print$/.exec(p);
    if (stockQrPrintMatch && m === 'POST') {
      const product = database.stocks.find((s) => s._id === stockQrPrintMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const copies = Math.max(1, Math.min(1000, Math.round(Number(b['copies'] ?? 1))));
      product.qrCode = product.qrCode || `SRI:${product._id}`;
      product.qrPrintCount = (product.qrPrintCount ?? 0) + copies;
      product.lastQrPrintedAt = new Date().toISOString();
      product.lastQrPrintedBy = actorName();
      return ok({ ...refreshStockView(product) });
    }
    if (productMatch && m === 'PUT') {
      const product = database.stocks.find((s) => s._id === productMatch[1]);
      if (!product) return helpers.fail(404, 'Stock item not found');
      if (b['sku'] !== undefined) {
        const nextSku = String(b['sku']).toUpperCase();
        if (database.stocks.some((s) => s._id !== product._id && s.sku.toUpperCase() === nextSku)) {
          return helpers.fail(409, `Stock SKU ${nextSku} already exists`);
        }
        product.sku = nextSku;
      }
      // Item details never write the stock quantity or the batch list.
      const { currentQty: _qty, batches: _batches, sku: _sku, clearPurchaseOrder, ...details } = b;
      void _qty;
      void _batches;
      void _sku;
      Object.assign(product, details);
      if (clearPurchaseOrder) {
        product.purchaseOrderId = undefined;
        product.purchaseOrderNumber = '';
      } else if (b['purchaseOrderId'] !== undefined || b['purchaseOrderNumber'] !== undefined) {
        const poRef = resolveDemoPoRef(
          database,
          b['purchaseOrderId'] as string | undefined,
          b['purchaseOrderNumber'] as string | undefined,
        );
        product.purchaseOrderId = poRef.purchaseOrderId;
        product.purchaseOrderNumber = poRef.purchaseOrderNumber;
      }
      return ok({ ...refreshStockView(product) });
    }
    if (productMatch && m === 'DELETE') {
      if (!database.stocks.some((s) => s._id === productMatch[1])) {
        return helpers.fail(404, 'Stock item not found');
      }
      database.stocks = database.stocks.filter((s) => s._id !== productMatch[1]);
      deleteDemoBatchItemsForProduct(productMatch[1]);
      return ok({ deleted: true });
    }

    // ── Individualized Batch QR Items ────────────────────────────────────────
    const qrItemDetailMatch = /^\/api\/others\/stocks\/qr-item\/([^/]+)$/.exec(p);
    if (qrItemDetailMatch && m === 'GET') {
      const detail = buildDemoQrItemDetail(database, qrItemDetailMatch[1], {
        authenticated: true,
        canUpdate: true,
      });
      return detail ? ok(detail) : helpers.fail(404, 'QR stock item not found');
    }

    const qrItemScanMatch = /^\/api\/others\/stocks\/qr-item\/([^/]+)\/scan$/.exec(p);
    if (qrItemScanMatch && m === 'POST') {
      const existing = findDemoBatchItem(qrItemScanMatch[1]);
      if (!existing) return helpers.fail(404, 'QR stock item not found');
      const action = String(b['action'] ?? '') as BatchItemScanAction;
      if (action !== 'used' && action !== 'not_used') {
        return helpers.fail(400, 'Invalid scan action');
      }
      const notes = String(b['notes'] ?? '').trim();
      const nowIso = new Date().toISOString();
      const actor = actorName();

      if (action === 'used') {
        if (existing.status === 'taken') {
          return helpers.fail(409, `Item ${existing.drumId} has already been marked as taken`);
        }
        existing.status = 'taken';
        existing.takenAt = nowIso;
        existing.takenBy = actor;
        existing.scanLogs.push({
          _id: nextBatchItemId('log'),
          action: 'used',
          resultingStatus: 'taken',
          scannedBy: actor,
          scannedAt: nowIso,
          notes,
        });

        const product = database.stocks.find((s) => s._id === existing.productId);
        const batch = product?.batches.find((x) => x._id === existing.batchId);
        if (product && batch) {
          const prevQty = round2(batch.quantity ?? 0);
          const nextQty = round2(Math.max(0, prevQty - 1));
          batch.quantity = nextQty;
          recordDemoMovement(batch._id, {
            type: 'out',
            deltaQty: round2(nextQty - prevQty),
            previousQty: prevQty,
            newQty: nextQty,
            sourceNumber: batch.purchaseOrderNumber || batch.sourceNumber || '',
            notes: notes ? `QR scan: Used ${existing.drumId} (${notes})` : `QR scan: Used ${existing.drumId}`,
            recordedBy: actor,
            recordedAt: nowIso,
          });
          recalculateFromBatches(product);
          refreshStockView(product);
        }
      } else {
        existing.scanLogs.push({
          _id: nextBatchItemId('log'),
          action: 'not_used',
          resultingStatus: existing.status,
          scannedBy: actor,
          scannedAt: nowIso,
          notes,
        });
      }

      const detail = buildDemoQrItemDetail(database, existing._id, {
        authenticated: true,
        canUpdate: true,
      });
      return detail ? ok(detail) : helpers.fail(404, 'QR stock item not found');
    }

    const batchQrItemsDemoMatch = /^\/api\/others\/stocks\/([^/]+)\/batches\/([^/]+)\/qr-items\/demo-185$/.exec(p);
    if (batchQrItemsDemoMatch && m === 'POST') {
      const product = database.stocks.find((s) => s._id === batchQrItemsDemoMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const batch = product.batches.find((x) => x._id === batchQrItemsDemoMatch[2]);
      if (!batch) return helpers.fail(404, 'Stock batch not found');

      const generated = buildDemo185BatchItems({
        productId: product._id,
        batchId: batch._id,
        materialName: product.itemName,
        productSku: batch.sku || product.sku,
        defaultLocation: product.location || 'Drum Yard',
        recordedDate: batch.receivedDate ?? new Date().toISOString(),
      });
      replaceDemoBatchItemsForBatch(product._id, batch._id, generated);
      const items = listDemoBatchItemsForBatch(product._id, batch._id, product.expiryAlertDays);
      return ok({
        productId: product._id,
        batchId: batch._id,
        batchSku: batch.sku,
        itemName: product.itemName,
        created: items.length,
        items,
        summary: summarizeBatchItems(items),
      });
    }

    const batchQrItemsPrintMatch = /^\/api\/others\/stocks\/([^/]+)\/batches\/([^/]+)\/qr-items\/print$/.exec(p);
    if (batchQrItemsPrintMatch && m === 'POST') {
      const product = database.stocks.find((s) => s._id === batchQrItemsPrintMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const batch = product.batches.find((x) => x._id === batchQrItemsPrintMatch[2]);
      if (!batch) return helpers.fail(404, 'Stock batch not found');

      const itemIds = Array.isArray(b['itemIds']) ? (b['itemIds'] as string[]) : [];
      const idSet = new Set(itemIds);
      const nowIso = new Date().toISOString();
      const actor = actorName();
      let printedCount = 0;

      for (const item of getAllDemoBatchItems()) {
        if (item.productId === product._id && item.batchId === batch._id && idSet.has(item._id)) {
          item.qrPrintCount = (item.qrPrintCount ?? 0) + 1;
          item.lastQrPrintedAt = nowIso;
          item.lastQrPrintedBy = actor;
          printedCount += 1;
        }
      }
      if (printedCount === 0) {
        return helpers.fail(404, 'No matching batch QR items found to print');
      }

      if (!batch.qrCode) batch.qrCode = `SRB:${batch._id}`;
      batch.qrPrintCount = (batch.qrPrintCount ?? 0) + printedCount;
      batch.lastQrPrintedAt = nowIso;
      batch.lastQrPrintedBy = actor;
      refreshStockView(product);

      const allItems = listDemoBatchItemsForBatch(product._id, batch._id, product.expiryAlertDays);
      return ok({
        printedCount,
        batchQrPrintCount: batch.qrPrintCount,
        items: allItems.filter((i) => idSet.has(i._id)),
        summary: summarizeBatchItems(allItems),
      });
    }

    const batchQrItemsMatch = /^\/api\/others\/stocks\/([^/]+)\/batches\/([^/]+)\/qr-items$/.exec(p);
    if (batchQrItemsMatch && m === 'GET') {
      const product = database.stocks.find((s) => s._id === batchQrItemsMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const batch = product.batches.find((x) => x._id === batchQrItemsMatch[2]);
      if (!batch) return helpers.fail(404, 'Stock batch not found');
      const items = listDemoBatchItemsForBatch(product._id, batch._id, product.expiryAlertDays);
      return ok({
        productId: product._id,
        batchId: batch._id,
        batchSku: batch.sku,
        itemName: product.itemName,
        items,
        summary: summarizeBatchItems(items),
      });
    }
    if (batchQrItemsMatch && m === 'POST') {
      const product = database.stocks.find((s) => s._id === batchQrItemsMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const batch = product.batches.find((x) => x._id === batchQrItemsMatch[2]);
      if (!batch) return helpers.fail(404, 'Stock batch not found');
      const payload = b as unknown as CreateBatchQrItemsPayload;
      const inputs = payload.items ?? [];
      if (inputs.length === 0) return helpers.fail(400, 'Add at least one QR item');

      const existing = listDemoBatchItemsForBatch(product._id, batch._id, product.expiryAlertDays);
      const usedDrumIds = new Set<string>();
      let maxNum = 0;
      for (const row of existing) {
        const norm = row.drumId.trim().toUpperCase();
        if (norm) usedDrumIds.add(norm);
        const match = /^DRM-(\d+)$/i.exec(norm);
        if (match) {
          const n = Number.parseInt(match[1], 10);
          if (Number.isFinite(n) && n > maxNum) maxNum = n;
        }
      }
      for (const inp of inputs) {
        const norm = inp.drumId?.trim().toUpperCase();
        if (norm) usedDrumIds.add(norm);
      }
      const nextSequentialDrumId = () => {
        do {
          maxNum += 1;
        } while (usedDrumIds.has(`DRM-${String(maxNum).padStart(3, '0')}`));
        const gen = `DRM-${String(maxNum).padStart(3, '0')}`;
        usedDrumIds.add(gen);
        return gen;
      };

      const nowIso = new Date().toISOString();
      const created: StockBatchItemRecord[] = inputs.map((inp) => {
        if (!inp.expiryDate) {
          throw new DemoRouteError(400, 'Expiry date is required for each QR item');
        }
        const id = nextBatchItemId('qritem');
        const drumId = inp.drumId?.trim() || nextSequentialDrumId();
        const { expiryStatus, daysToExpiry } = computeBatchExpiry(inp.expiryDate, product.expiryAlertDays);
        return {
          _id: id,
          productId: product._id,
          batchId: batch._id,
          itemQrId: id,
          qrCode: `SRU:${id}`,
          qrPath: `/qr/item/${id}`,
          qrBaseUrl: '',
          drumId,
          materialName: inp.materialName?.trim() || product.itemName,
          productSku: (inp.productSku?.trim() || batch.sku || product.sku).toUpperCase(),
          unitLabel: inp.unitLabel?.trim() || 'One drum',
          recordedDate: inp.recordedDate ?? nowIso,
          expiryDate: inp.expiryDate,
          location: inp.location?.trim() ?? '',
          status: 'stored',
          expiryStatus,
          daysToExpiry,
          qrPrintCount: 0,
          lastQrPrintedAt: null,
          lastQrPrintedBy: '',
          takenAt: null,
          takenBy: '',
          scanLogs: [],
        };
      });
      addDemoBatchItems(created);
      const allItems = listDemoBatchItemsForBatch(product._id, batch._id, product.expiryAlertDays);
      return ok({
        created,
        summary: summarizeBatchItems(allItems),
      });
    }

    // ── Stock batches ────────────────────────────────────────────────────────
    const batchesMatch = /^\/api\/others\/stocks\/([^/]+)\/batches$/.exec(p);
    if (batchesMatch && m === 'POST') {
      const product = database.stocks.find((s) => s._id === batchesMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const payload = b as unknown as StockBatchPayload;
      assertBatchSkuUnique(database, payload.sku);
      const poRef =
        payload.purchaseOrderId || payload.purchaseOrderNumber
          ? resolveDemoPoRef(database, payload.purchaseOrderId, payload.purchaseOrderNumber)
          : product.purchaseOrderNumber
            ? { purchaseOrderId: product.purchaseOrderId, purchaseOrderNumber: product.purchaseOrderNumber }
            : undefined;
      const batch = buildBatch(payload, product.supplierName ?? '', nextId, poRef);
      product.batches.push(batch);
      recalculateFromBatches(product);
      product.lastPurchaseDate = batch.receivedDate ?? new Date().toISOString();
      if (batch.supplierName) product.supplierName = batch.supplierName;
      if (!product.purchaseOrderNumber && poRef?.purchaseOrderNumber) {
        product.purchaseOrderId = poRef.purchaseOrderId;
        product.purchaseOrderNumber = poRef.purchaseOrderNumber;
      }
      return ok({ ...refreshStockView(product) });
    }
    const qrPrintMatch = /^\/api\/others\/stocks\/([^/]+)\/batches\/([^/]+)\/qr-print$/.exec(p);
    if (qrPrintMatch && m === 'POST') {
      const product = database.stocks.find((s) => s._id === qrPrintMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const batch = product.batches.find((x) => x._id === qrPrintMatch[2]);
      if (!batch) return helpers.fail(404, 'Stock batch not found');
      const copies = Math.max(1, Math.min(1000, Math.round(Number(b['copies'] ?? 1))));
      if (!batch.qrCode) batch.qrCode = `SRB:${batch._id}`;
      batch.qrPrintCount = (batch.qrPrintCount ?? 0) + copies;
      batch.lastQrPrintedAt = new Date().toISOString();
      batch.lastQrPrintedBy = actorName();
      return ok({ ...refreshStockView(product) });
    }
    const batchMatch = /^\/api\/others\/stocks\/([^/]+)\/batches\/([^/]+)$/.exec(p);
    if (batchMatch && m === 'PATCH') {
      const product = database.stocks.find((s) => s._id === batchMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const batch = product.batches.find((x) => x._id === batchMatch[2]);
      if (!batch) return helpers.fail(404, 'Stock batch not found');
      const dto = b as unknown as StockBatchUpdatePayload;
      if (dto.sku !== undefined) {
        const normalized = dto.sku.trim().toUpperCase();
        if (normalized !== batch.sku) {
          assertBatchSkuUnique(database, normalized, batch._id);
          batch.sku = normalized;
        }
      }
      if (dto.clearExpiryDate) batch.expiryDate = null;
      else if (dto.expiryDate !== undefined) batch.expiryDate = dto.expiryDate;
      if (dto.purchasePrice !== undefined) batch.purchasePrice = round2(dto.purchasePrice);
      if (dto.quantity !== undefined) {
        batch.quantity = round2(dto.quantity);
      } else if (dto.deltaQty !== undefined) {
        const next = round2((batch.quantity ?? 0) + dto.deltaQty);
        if (next < 0) {
          return helpers.fail(
            400,
            `Cannot deduct ${Math.abs(dto.deltaQty)} ${product.unit} from batch ${batch.sku}; only ${batch.quantity} available`,
          );
        }
        batch.quantity = next;
      }
      if (dto.packSize !== undefined) batch.packSize = dto.packSize;
      if (dto.supplierName !== undefined) batch.supplierName = dto.supplierName;
      if (dto.receivedDate !== undefined) batch.receivedDate = dto.receivedDate;
      if (dto.clearPurchaseOrder) {
        batch.purchaseOrderId = undefined;
        batch.purchaseOrderNumber = '';
      } else if (dto.purchaseOrderId !== undefined || dto.purchaseOrderNumber !== undefined) {
        const poRef = resolveDemoPoRef(database, dto.purchaseOrderId, dto.purchaseOrderNumber);
        batch.purchaseOrderId = poRef.purchaseOrderId;
        batch.purchaseOrderNumber = poRef.purchaseOrderNumber;
        if (!product.purchaseOrderNumber && poRef.purchaseOrderNumber) {
          product.purchaseOrderId = poRef.purchaseOrderId;
          product.purchaseOrderNumber = poRef.purchaseOrderNumber;
        }
      }
      if (dto.notes !== undefined) batch.notes = dto.notes;
      recalculateFromBatches(product);
      if (dto.deltaQty && dto.deltaQty > 0) product.lastPurchaseDate = new Date().toISOString();
      return ok({ ...refreshStockView(product) });
    }
    if (batchMatch && m === 'DELETE') {
      const product = database.stocks.find((s) => s._id === batchMatch[1]);
      if (!product) return helpers.fail(404, 'Stock product not found');
      const before = product.batches.length;
      product.batches = product.batches.filter((x) => x._id !== batchMatch[2]);
      if (product.batches.length === before) return helpers.fail(404, 'Stock batch not found');
      deleteDemoBatchItemsForProduct(product._id, batchMatch[2]);
      recalculateFromBatches(product);
      return ok({ ...refreshStockView(product) });
    }

    // ── Purchase documents → Stock ───────────────────────────────────────────
    const orderStockMatch = /^\/api\/purchase\/orders\/([^/]+)\/add-to-stock$/.exec(p);
    if (orderStockMatch && m === 'POST') {
      const po = database.purchaseOrders.find((row) => row._id === orderStockMatch[1]);
      if (!po) return helpers.fail(404, 'Purchase order not found');
      if (!isOrderInvoicedAndReceived(po.items, po.status)) {
        return helpers.fail(
          400,
          'Purchase order must be both Invoiced and Received before adding products to Stock',
        );
      }
      const dto = b as unknown as AddPurchaseToStockPayload;
      const outcome = addLinesToStock(
        database,
        po.items,
        dto.entries ?? [],
        {
          sourceType: 'purchase_order',
          sourceId: po._id,
          sourceNumber: po.orderNumber,
          purchaseOrderId: po._id,
          purchaseOrderNumber: po.orderNumber,
          supplierName: po.vendorSnapshot.companyName || po.vendorSnapshot.name,
        },
        actorName(),
        nextId,
      );
      po.items = po.items.map((item, idx) => ({ ...item, stockedQty: outcome.lines[idx].stockedQty }));
      po.stockTransfers = [...(po.stockTransfers ?? []), ...outcome.records];
      return ok({ order: { ...po }, transfers: outcome.transfers });
    }
    const invoiceStockMatch = /^\/api\/purchase\/invoices\/([^/]+)\/add-to-stock$/.exec(p);
    if (invoiceStockMatch && m === 'POST') {
      const inv = database.purchaseInvoices.find((row) => row._id === invoiceStockMatch[1]);
      if (!inv) return helpers.fail(404, 'Purchase invoice not found');
      if (inv.status === 'cancelled') {
        return helpers.fail(400, 'Cannot add products to Stock from a cancelled purchase invoice');
      }
      const dto = b as unknown as AddPurchaseToStockPayload;
      const outcome = addLinesToStock(
        database,
        inv.items,
        dto.entries ?? [],
        {
          sourceType: 'purchase_invoice',
          sourceId: inv._id,
          sourceNumber: inv.invoiceNumber,
          purchaseOrderId: inv.purchaseOrderId,
          purchaseOrderNumber: inv.purchaseOrderNumber,
          supplierName: inv.vendorSnapshot.companyName || inv.vendorSnapshot.name,
        },
        actorName(),
        nextId,
      );
      inv.items = inv.items.map((item, idx) => ({ ...item, stockedQty: outcome.lines[idx].stockedQty }));
      inv.stockTransfers = [...(inv.stockTransfers ?? []), ...outcome.records];
      return ok({ invoice: { ...inv }, transfers: outcome.transfers });
    }

    // ── Purchase returns: refund / replacement ───────────────────────────────
    const refundMatch = /^\/api\/purchase\/returns\/([^/]+)\/refund$/.exec(p);
    if (refundMatch && m === 'POST') {
      const ret = database.purchaseReturns.find((row) => row._id === refundMatch[1]);
      if (!ret) return helpers.fail(404, 'Purchase return not found');
      if (ret.status === 'rejected') return helpers.fail(409, 'Rejected purchase returns cannot receive a refund');
      if (ret.debitNoteId || ret.status === 'debited') {
        return helpers.fail(409, 'Return already settled via a debit note');
      }
      if (ret.replacement && ret.replacement.status !== 'pending') {
        return helpers.fail(409, 'Return already settled via supplier replacement');
      }
      const dto = b as unknown as PurchaseReturnRefundPayload;
      const amount = round2(Number(dto.amount));
      if (!(amount > 0)) return helpers.fail(400, 'Refund amount must be greater than zero');
      if (amount > ret.totals.grandTotal + 0.01) {
        return helpers.fail(
          400,
          `Refund amount (${amount}) cannot exceed the return total (${ret.totals.grandTotal})`,
        );
      }
      ret.settlementType = 'refund';
      ret.refund = {
        status: 'recorded',
        amount,
        refundDate: dto.refundDate,
        mode: dto.mode,
        referenceNumber: String(dto.referenceNumber ?? '').trim().toUpperCase(),
        notes: dto.notes ?? '',
        recordedBy: actorName(),
      };
      ret.status = 'refunded';
      return ok({ ...ret } as PurchaseReturnRecord);
    }
    const replacementMatch = /^\/api\/purchase\/returns\/([^/]+)\/replacement$/.exec(p);
    if (replacementMatch && m === 'POST') {
      const ret = database.purchaseReturns.find((row) => row._id === replacementMatch[1]);
      if (!ret) return helpers.fail(404, 'Purchase return not found');
      if (ret.status === 'rejected') {
        return helpers.fail(409, 'Rejected purchase returns cannot record a replacement');
      }
      if (ret.debitNoteId || ret.status === 'debited') {
        return helpers.fail(409, 'Return already settled via a debit note');
      }
      if (ret.refund?.status === 'recorded') {
        return helpers.fail(409, 'Return already settled via supplier refund');
      }
      if (ret.replacement?.stockTransfers?.length) {
        return helpers.fail(409, 'Replacement products have already been stocked and cannot be overwritten');
      }
      const dto = b as unknown as PurchaseReturnReplacementPayload;
      if (!dto.items?.length) return helpers.fail(400, 'Add at least one replacement product');
      ret.settlementType = 'replacement';
      ret.replacement = {
        status: 'received',
        receivedDate: dto.receivedDate,
        notes: dto.notes ?? '',
        recordedBy: actorName(),
        items: dto.items.map((item) => ({
          itemName: item.itemName,
          sku: item.sku ?? '',
          hsnCode: item.hsnCode ?? '',
          unit: item.unit,
          quantity: round2(item.quantity),
          unitPrice: round2(item.unitPrice),
          stockedQty: 0,
        })),
        stockTransfers: [],
      };
      ret.status = 'replaced';
      return ok({ ...ret } as PurchaseReturnRecord);
    }
    const replacementStockMatch = /^\/api\/purchase\/returns\/([^/]+)\/replacement\/add-to-stock$/.exec(p);
    if (replacementStockMatch && m === 'POST') {
      const ret = database.purchaseReturns.find((row) => row._id === replacementStockMatch[1]);
      if (!ret) return helpers.fail(404, 'Purchase return not found');
      if (ret.settlementType !== 'replacement' || !ret.replacement || ret.replacement.items.length === 0) {
        return helpers.fail(400, 'Record replacement products before adding them to Stock');
      }
      const dto = b as unknown as AddPurchaseToStockPayload;
      const linkedInv = ret.purchaseInvoiceId
        ? database.purchaseInvoices.find((i) => i._id === ret.purchaseInvoiceId)
        : undefined;
      const outcome = addLinesToStock(
        database,
        ret.replacement.items,
        dto.entries ?? [],
        {
          sourceType: 'purchase_return_replacement',
          sourceId: ret._id,
          sourceNumber: ret.returnNumber,
          purchaseOrderId: linkedInv?.purchaseOrderId,
          purchaseOrderNumber: linkedInv?.purchaseOrderNumber,
          supplierName: ret.vendorSnapshot.companyName || ret.vendorSnapshot.name,
        },
        actorName(),
        nextId,
      );
      ret.replacement.items = ret.replacement.items.map((item, idx) => ({
        ...item,
        stockedQty: outcome.lines[idx].stockedQty ?? 0,
      }));
      ret.replacement.stockTransfers = [...ret.replacement.stockTransfers, ...outcome.records];
      if (ret.replacement.items.every((item) => (item.stockedQty ?? 0) >= item.quantity)) {
        ret.replacement.status = 'stocked';
      }
      return ok({ purchaseReturn: { ...ret }, transfers: outcome.transfers });
    }

    return null;
  }
}
