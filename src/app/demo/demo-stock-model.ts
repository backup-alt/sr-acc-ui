import type {
  BatchExpiryStatus,
  StockBatchItemRecord,
  StockBatchRecord,
  StockItemRecord,
  StockMovementRecord,
  StockMovementType,
  StockStatus,
} from '../interface/others';
import { round2 } from '../utils/gst';

const MS_PER_DAY = 86_400_000;
const demoMovements = new Map<string, StockMovementRecord[]>();
let demoBatchItems: StockBatchItemRecord[] = [];
let demoBatchItemSeq = 1000;

export function nextBatchItemId(prefix = 'qritem'): string {
  demoBatchItemSeq += 1;
  return `${prefix}-${demoBatchItemSeq}`;
}

export function getDemoMovements(targetId: string): StockMovementRecord[] {
  return [...(demoMovements.get(targetId) ?? [])];
}

export function recordDemoMovement(
  targetId: string,
  entry: {
    type: StockMovementType;
    deltaQty: number;
    previousQty: number;
    newQty: number;
    sourceNumber?: string;
    notes?: string;
    recordedBy?: string;
    recordedAt?: string;
  },
): void {
  const existing = demoMovements.get(targetId) ?? [];
  const next: StockMovementRecord = {
    _id: `mv-${targetId}-${existing.length + 1}`,
    type: entry.type,
    deltaQty: round2(entry.deltaQty),
    previousQty: round2(entry.previousQty),
    newQty: round2(entry.newQty),
    sourceNumber: entry.sourceNumber ?? '',
    notes: entry.notes ?? '',
    recordedBy: entry.recordedBy || 'Administrator',
    recordedAt: entry.recordedAt ?? new Date().toISOString(),
  };
  demoMovements.set(targetId, [next, ...existing].slice(0, 100));
}

export function deriveStatus(currentQty: number, reorderLevel: number): StockStatus {
  if (currentQty <= 0) return 'out_of_stock';
  if (reorderLevel > 0 && currentQty <= reorderLevel) return 'low_stock';
  return 'in_stock';
}

export function computeBatchExpiry(
  expiryDate: string | null | undefined,
  alertDays: number,
): { expiryStatus: BatchExpiryStatus; daysToExpiry: number | null } {
  if (!expiryDate) return { expiryStatus: 'no_expiry', daysToExpiry: null };
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return { expiryStatus: 'no_expiry', daysToExpiry: null };
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfExpiry = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate()).getTime();
  const daysToExpiry = Math.round((startOfExpiry - startOfToday) / MS_PER_DAY);
  if (daysToExpiry < 0) return { expiryStatus: 'expired', daysToExpiry };
  if (daysToExpiry <= alertDays) return { expiryStatus: 'expiring_soon', daysToExpiry };
  return { expiryStatus: 'ok', daysToExpiry };
}

export function refreshBatchItemView(item: StockBatchItemRecord, alertDays = 30): StockBatchItemRecord {
  const { expiryStatus, daysToExpiry } = computeBatchExpiry(item.expiryDate, alertDays);
  return {
    ...item,
    expiryStatus,
    daysToExpiry,
    scanLogs: [...(item.scanLogs ?? [])],
  };
}

export function getAllDemoBatchItems(): StockBatchItemRecord[] {
  return demoBatchItems;
}

export function listDemoBatchItemsForBatch(
  productId: string,
  batchId: string,
  alertDays = 30,
): StockBatchItemRecord[] {
  return demoBatchItems
    .filter((i) => i.productId === productId && i.batchId === batchId)
    .map((i) => refreshBatchItemView(i, alertDays))
    .sort((a, b) => a.drumId.localeCompare(b.drumId, undefined, { numeric: true }));
}

export function findDemoBatchItem(identifier: string): StockBatchItemRecord | undefined {
  const clean = decodeURIComponent(identifier).trim();
  return demoBatchItems.find((i) => i._id === clean || i.itemQrId === clean || i.qrCode === clean);
}

export function addDemoBatchItems(items: StockBatchItemRecord[]): void {
  demoBatchItems.push(...items);
}

export function replaceDemoBatchItemsForBatch(
  productId: string,
  batchId: string,
  items: StockBatchItemRecord[],
): void {
  demoBatchItems = demoBatchItems.filter((i) => !(i.productId === productId && i.batchId === batchId));
  demoBatchItems.push(...items);
}

export function deleteDemoBatchItemsForProduct(productId: string, batchId?: string): void {
  demoBatchItems = demoBatchItems.filter((i) =>
    batchId ? !(i.productId === productId && i.batchId === batchId) : i.productId !== productId,
  );
}

export function buildDemo185BatchItems(params: {
  productId: string;
  batchId: string;
  materialName: string;
  productSku: string;
  defaultLocation: string;
  recordedDate: string;
}): StockBatchItemRecord[] {
  const locations = ['Yard C - Row 1', 'Yard C - Row 2', 'Yard C - Row 3', params.defaultLocation || 'Drum Yard'];
  const operators = ['J. Arun Pandi', 'V. Navin', 'Storekeeper'];
  const now = new Date();
  const items: StockBatchItemRecord[] = [];

  for (let i = 1; i <= 185; i++) {
    const id = nextBatchItemId('drm');
    const drumId = `DRM-${String(i).padStart(3, '0')}`;
    const location = locations[(i - 1) % locations.length];

    let expiryOffsetDays = 75 + ((i * 7) % 105);
    let status: 'stored' | 'taken' = 'stored';
    let takenAt: string | null = null;
    let takenBy = '';
    const scanLogs: StockBatchItemRecord['scanLogs'] = [];

    if (i <= 5) {
      expiryOffsetDays = 4 + i * 4;
    } else if (i === 6) {
      expiryOffsetDays = -2;
    } else if (i >= 11 && i <= 15) {
      const scannedAt = new Date(now.getTime() - (20 - i) * 3_600_000).toISOString();
      scanLogs.push({
        _id: nextBatchItemId('log'),
        action: 'not_used',
        resultingStatus: 'stored',
        scannedBy: operators[i % operators.length],
        scannedAt,
        notes: 'Bay inspection — drum seal intact, not used',
      });
    } else if (i >= 176) {
      status = 'taken';
      takenAt = new Date(now.getTime() - (186 - i) * 7_200_000).toISOString();
      takenBy = operators[i % operators.length];
      scanLogs.push({
        _id: nextBatchItemId('log'),
        action: 'used',
        resultingStatus: 'taken',
        scannedBy: takenBy,
        scannedAt: takenAt,
        notes: `Issued ${drumId} to production kettle`,
      });
    }

    const expiryDate = new Date(now.getTime() + expiryOffsetDays * MS_PER_DAY).toISOString();
    const { expiryStatus, daysToExpiry } = computeBatchExpiry(expiryDate, 30);

    items.push({
      _id: id,
      productId: params.productId,
      batchId: params.batchId,
      itemQrId: id,
      qrCode: `SRU:${id}`,
      qrPath: `/qr/item/${id}`,
      qrBaseUrl: '',
      drumId,
      materialName: params.materialName,
      productSku: params.productSku.toUpperCase(),
      unitLabel: 'One drum',
      recordedDate: params.recordedDate,
      expiryDate,
      location,
      status,
      expiryStatus,
      daysToExpiry,
      qrPrintCount: i <= 20 ? 1 : 0,
      lastQrPrintedAt: i <= 20 ? params.recordedDate : null,
      lastQrPrintedBy: i <= 20 ? 'Storekeeper' : '',
      takenAt,
      takenBy,
      scanLogs,
    });
  }
  return items;
}

export function buildDemo60BarrelItems(params: {
  productId: string;
  batchId: string;
  materialName: string;
  productSku: string;
  recordedDate: string;
}): StockBatchItemRecord[] {
  const staff = ['J. Arun Pandi', 'V. Navin', 'A. Vikram', 'R. Karthikeyan', 'Storekeeper'];
  const now = new Date();
  const items: StockBatchItemRecord[] = [];

  for (let i = 1; i <= 60; i++) {
    const id = nextBatchItemId('brl');
    const drumId = `BRL-${String(i).padStart(3, '0')}`;
    const isTaken = i > 50;
    const isInspected = i >= 15 && i <= 22;
    const expiryOffset = i <= 12 ? 3 + i * 2 : i <= 15 ? -3 : 80 + i * 2;
    const scanLogs: StockBatchItemRecord['scanLogs'] = [];
    if (isInspected) {
      scanLogs.push({
        _id: nextBatchItemId('log'),
        action: 'not_used',
        resultingStatus: 'stored',
        scannedBy: staff[i % staff.length],
        scannedAt: new Date(now.getTime() - MS_PER_DAY).toISOString(),
        notes: 'Routine yard inspection — seal verified',
      });
    } else if (isTaken) {
      scanLogs.push({
        _id: nextBatchItemId('log'),
        action: 'used',
        resultingStatus: 'taken',
        scannedBy: staff[i % staff.length],
        scannedAt: new Date(now.getTime() - 2 * MS_PER_DAY).toISOString(),
        notes: `Dispatched ${drumId} to filling bay`,
      });
    }

    const expiryDate = new Date(now.getTime() + expiryOffset * MS_PER_DAY).toISOString();
    const { expiryStatus, daysToExpiry } = computeBatchExpiry(expiryDate, 30);

    items.push({
      _id: id,
      productId: params.productId,
      batchId: params.batchId,
      itemQrId: id,
      qrCode: `SRU:${id}`,
      qrPath: `/qr/item/${id}`,
      qrBaseUrl: '',
      drumId,
      materialName: params.materialName,
      productSku: params.productSku.toUpperCase(),
      unitLabel: 'One barrel',
      recordedDate: params.recordedDate,
      expiryDate,
      location: `Packing Yard P-02 Row ${(i % 4) + 1}`,
      status: isTaken ? 'taken' : 'stored',
      expiryStatus,
      daysToExpiry,
      qrPrintCount: i <= 25 ? 1 : 0,
      lastQrPrintedAt: i <= 25 ? params.recordedDate : null,
      lastQrPrintedBy: i <= 25 ? 'Storekeeper' : '',
      takenAt: isTaken ? new Date(now.getTime() - 2 * MS_PER_DAY).toISOString() : null,
      takenBy: isTaken ? staff[i % staff.length] : '',
      scanLogs,
    });
  }
  return items;
}

/** Recomputes derived, read-only fields (expiry status, batch values, QR code defaults, PO tags, alert flags). */
export function refreshStockView(product: StockItemRecord): StockItemRecord {
  const alertDays = product.expiryAlertDays ?? 30;
  product.expiryAlertDays = alertDays;
  product.qrCode = product.qrCode || `SRI:${product._id}`;
  product.qrPath = `/qr/${product._id}`;
  product.qrPrintCount = product.qrPrintCount ?? 0;
  product.lastQrPrintedBy = product.lastQrPrintedBy || '';
  product.batches = (product.batches ?? []).map((batch) => {
    if (batch.quantity > 0 && getDemoMovements(batch._id).length === 0) {
      recordDemoMovement(batch._id, {
        type: 'initial',
        deltaQty: batch.quantity,
        previousQty: 0,
        newQty: batch.quantity,
        sourceNumber: batch.purchaseOrderNumber || batch.sourceNumber || '',
        notes: batch.notes || 'Opening batch balance',
        recordedAt: batch.receivedDate ?? new Date().toISOString(),
      });
    }
    return {
      ...batch,
      qrCode: batch.qrCode || `SRB:${batch._id}`,
      qrPath: `/qr/${batch._id}`,
      qrPrintCount: batch.qrPrintCount ?? 0,
      ...computeBatchExpiry(batch.expiryDate, alertDays),
      batchValue: round2((batch.quantity ?? 0) * (batch.purchasePrice ?? 0)),
    };
  });
  if (product.batches.length === 0 && product.currentQty > 0 && getDemoMovements(product._id).length === 0) {
    recordDemoMovement(product._id, {
      type: 'initial',
      deltaQty: product.currentQty,
      previousQty: 0,
      newQty: product.currentQty,
      sourceNumber: product.purchaseOrderNumber || '',
      notes: product.notes || 'Opening stock balance',
    });
  }
  const poNumbers = new Set<string>();
  if (product.purchaseOrderNumber) poNumbers.add(product.purchaseOrderNumber);
  for (const b of product.batches) {
    if (b.purchaseOrderNumber) poNumbers.add(b.purchaseOrderNumber);
  }
  product.linkedPurchaseOrderNumbers = [...poNumbers];
  product.batchCount = product.batches.length;
  product.stockValue =
    product.batches.length > 0
      ? round2(product.batches.reduce((sum, b) => sum + b.batchValue, 0))
      : round2((product.currentQty ?? 0) * (product.unitCost ?? 0));
  product.status = deriveStatus(product.currentQty, product.reorderLevel);
  product.lowStockAlert =
    product.currentQty <= 0 || (product.reorderLevel > 0 && product.currentQty <= product.reorderLevel);
  product.expiredBatchCount = product.batches.filter(
    (b) => b.quantity > 0 && b.expiryStatus === 'expired',
  ).length;
  product.expiringSoonBatchCount = product.batches.filter(
    (b) => b.quantity > 0 && b.expiryStatus === 'expiring_soon',
  ).length;
  return product;
}

/** Mirrors the backend rule: quantity, average cost and latest batch SKU follow the batches. */
export function recalculateFromBatches(product: StockItemRecord): void {
  const batches = product.batches;
  if (batches.length === 0) {
    product.currentQty = 0;
    product.batchNumber = '';
    return;
  }
  const currentQty = round2(batches.reduce((sum, b) => sum + (b.quantity ?? 0), 0));
  const totalValue = batches.reduce((sum, b) => sum + (b.quantity ?? 0) * (b.purchasePrice ?? 0), 0);
  const latest = batches[batches.length - 1];
  product.currentQty = currentQty;
  product.unitCost = currentQty > 0 ? round2(totalValue / currentQty) : round2(latest.purchasePrice ?? 0);
  product.batchNumber = latest.sku;
}

export type RawDemoStock = Omit<
  StockItemRecord,
  'batches' | 'batchCount' | 'lowStockAlert' | 'expiredBatchCount' | 'expiringSoonBatchCount' | 'expiryAlertDays'
>;

// Days until each demo batch expires; negative = already expired, undefined = no expiry.
const DEMO_BATCH_EXPIRY_DAYS: Record<string, number | undefined> = {
  stk001: 240,
  stk002: 400,
  stk003: 12,
  stk004: 90,
  stk005: 120,
  stk006: 20,
  stk007: 180,
  stk008: -5,
};

function demoIso(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString();
}

/** Gives every legacy demo product a single batch and hydrates the 185-drum QR items on PKG-DRUM-200. */
export function hydrateDemoStocks(raw: RawDemoStock[]): StockItemRecord[] {
  demoBatchItems = [];
  return raw.map((item) => {
    const expiryOffset = DEMO_BATCH_EXPIRY_DAYS[item._id];
    const isDrumProduct = item.sku === 'PKG-DRUM-200';
    const batchId = `batch-${item._id}`;
    const batchSku = isDrumProduct ? 'ELSD-200L-B1' : item.batchNumber || `${item.sku}-B1`;
    const receivedDate = item.lastPurchaseDate ?? demoIso(-30);
    const batch: StockBatchRecord = {
      _id: batchId,
      sku: batchSku,
      expiryDate: expiryOffset === undefined ? null : demoIso(expiryOffset),
      purchasePrice: isDrumProduct ? 1450 : item.unitCost,
      quantity: item.currentQty,
      packSize: isDrumProduct ? '200 L Drum' : '',
      supplierName: item.supplierName ?? '',
      receivedDate,
      sourceType: isDrumProduct ? 'initial_master' : 'manual',
      sourceId: isDrumProduct ? 'DAILY-STOCK-26-08-2026' : '',
      sourceNumber: isDrumProduct ? '26.08.2026' : '',
      qrCode: `SRB:${batchId}`,
      qrPrintCount: 0,
      notes: isDrumProduct ? 'Batch ELSD-200L-B1: 195 drums (capacity 200 L)' : '',
      expiryStatus: 'no_expiry',
      daysToExpiry: null,
      batchValue: 0,
    };
    const hydrated = refreshStockView({
      ...item,
      batchNumber: batchSku,
      expiryAlertDays: 30,
      batches: [batch],
      batchCount: 1,
      lowStockAlert: false,
      expiredBatchCount: 0,
      expiringSoonBatchCount: 0,
    });
    if (isDrumProduct) {
      addDemoBatchItems(
        buildDemo185BatchItems({
          productId: hydrated._id,
          batchId,
          materialName: hydrated.itemName,
          productSku: batchSku,
          defaultLocation: hydrated.location || 'Drum Yard - Bay C',
          recordedDate: receivedDate,
        }),
      );
    }
    return hydrated;
  });
}
