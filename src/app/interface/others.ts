export type StockItemType = 'raw_material' | 'finished_good' | 'packaging' | 'consumable';
export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type StockAdjustMode = 'in' | 'out' | 'set';
export type BatchExpiryStatus = 'expired' | 'expiring_soon' | 'ok' | 'no_expiry';
export type StockBatchSourceType =
  | 'manual'
  | 'purchase_invoice'
  | 'purchase_order'
  | 'purchase_return_replacement'
  | 'initial_master';

export interface StockBatchPayload {
  sku: string;
  expiryDate?: string | null;
  purchasePrice: number;
  quantity: number;
  packSize?: string;
  supplierName?: string;
  receivedDate?: string | null;
  sourceType?: StockBatchSourceType;
  sourceId?: string;
  sourceNumber?: string;
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
  qrCode?: string;
  qrPrintCount?: number;
  lastQrPrintedAt?: string;
  lastQrPrintedBy?: string;
  notes?: string;
}

export interface StockBatchUpdatePayload {
  sku?: string;
  expiryDate?: string | null;
  clearExpiryDate?: boolean;
  purchasePrice?: number;
  quantity?: number;
  deltaQty?: number;
  packSize?: string;
  supplierName?: string;
  receivedDate?: string | null;
  purchaseOrderId?: string;
  clearPurchaseOrder?: boolean;
  purchaseOrderNumber?: string;
  notes?: string;
}

export interface StockBatchRecord extends StockBatchPayload {
  _id: string;
  expiryStatus: BatchExpiryStatus;
  daysToExpiry: number | null;
  batchValue: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface StockItemPayload {
  sku?: string;
  itemName: string;
  itemType: StockItemType;
  category: string;
  hsnCode?: string;
  unit: string;
  currentQty?: number;
  reorderLevel: number;
  expiryAlertDays?: number;
  unitCost?: number;
  location: string;
  batchNumber?: string;
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
  supplierName?: string;
  lastPurchaseDate?: string | null;
  notes?: string;
  batches?: StockBatchPayload[];
}

export type StockItemUpdatePayload = Partial<Omit<StockItemPayload, 'currentQty' | 'batches'>> & {
  clearPurchaseOrder?: boolean;
};

export interface StockProductConfigPayload {
  reorderLevel: number;
  expiryAlertDays?: number;
}

export interface StockItemRecord extends Omit<StockItemPayload, 'sku' | 'currentQty' | 'unitCost' | 'batches'> {
  _id: string;
  sku: string;
  currentQty: number;
  unitCost: number;
  expiryAlertDays: number;
  status: StockStatus;
  stockValue: number;
  batches: StockBatchRecord[];
  batchCount: number;
  linkedPurchaseOrderNumbers?: string[];
  lowStockAlert: boolean;
  expiredBatchCount: number;
  expiringSoonBatchCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface StockOptionBatch {
  _id: string;
  sku: string;
  expiryDate: string | null;
  purchasePrice: number;
  quantity: number;
  packSize: string;
  expiryStatus: BatchExpiryStatus;
  daysToExpiry: number | null;
}

export interface StockOptionProduct {
  _id: string;
  sku: string;
  itemName: string;
  itemType: StockItemType;
  category: string;
  hsnCode: string;
  unit: string;
  currentQty: number;
  reorderLevel: number;
  status: StockStatus;
  batches: StockOptionBatch[];
}

export interface PurchaseOrderOption {
  _id: string;
  orderNumber: string;
  vendorName: string;
  orderDate: string;
  status: string;
}

export interface LowStockAlertItem {
  productId: string;
  sku: string;
  itemName: string;
  category: string;
  unit: string;
  currentQty: number;
  reorderLevel: number;
  status: StockStatus;
  batchCount: number;
}

export interface ExpiringBatchAlertItem {
  productId: string;
  productName: string;
  unit: string;
  batchId: string;
  batchSku: string;
  packSize: string;
  quantity: number;
  purchasePrice: number;
  expiryDate: string | null;
  daysToExpiry: number | null;
  expiryStatus: BatchExpiryStatus;
  expiryAlertDays: number;
}

export interface StockAlertsResponse {
  lowStockProducts: LowStockAlertItem[];
  expiringBatches: ExpiringBatchAlertItem[];
  summary: {
    lowStockCount: number;
    outOfStockCount: number;
    expiredBatchCount: number;
    expiringSoonBatchCount: number;
    totalAlerts: number;
  };
}

interface StockAdjustmentFields {
  quantity: number;
  batchNumber?: string;
  supplierName?: string;
  notes?: string;
}

export type StockAdjustPayload = StockAdjustmentFields &
  ({ mode: 'in' | 'out' } | { mode: 'set'; expectedCurrentQty: number });
