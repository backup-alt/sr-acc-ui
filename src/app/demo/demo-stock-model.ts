import type {
  BatchExpiryStatus,
  StockBatchRecord,
  StockItemRecord,
  StockMovementRecord,
  StockMovementType,
  StockStatus,
} from '../interface/others';
import { round2 } from '../utils/gst';

const MS_PER_DAY = 86_400_000;
const demoMovements = new Map<string, StockMovementRecord[]>();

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
  stk006: 20,
  stk007: 180,
  stk008: -5,
};

function demoIso(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString();
}

/** Gives every legacy demo product a single batch so the batch-aware Stocks UI has data. */
export function hydrateDemoStocks(raw: RawDemoStock[]): StockItemRecord[] {
  return raw.map((item) => {
    const expiryOffset = DEMO_BATCH_EXPIRY_DAYS[item._id];
    const batch: StockBatchRecord = {
      _id: `batch-${item._id}`,
      sku: item.batchNumber || `${item.sku}-B1`,
      expiryDate: expiryOffset === undefined ? null : demoIso(expiryOffset),
      purchasePrice: item.unitCost,
      quantity: item.currentQty,
      packSize: '',
      supplierName: item.supplierName ?? '',
      receivedDate: item.lastPurchaseDate ?? demoIso(-30),
      sourceType: 'manual',
      sourceId: '',
      sourceNumber: '',
      qrCode: `SRB:batch-${item._id}`,
      qrPrintCount: 0,
      notes: '',
      expiryStatus: 'no_expiry',
      daysToExpiry: null,
      batchValue: 0,
    };
    return refreshStockView({
      ...item,
      expiryAlertDays: 30,
      batches: [batch],
      batchCount: 1,
      lowStockAlert: false,
      expiredBatchCount: 0,
      expiringSoonBatchCount: 0,
    });
  });
}
