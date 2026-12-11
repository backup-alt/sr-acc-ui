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
export type StockMovementType = 'initial' | 'in' | 'out' | 'set' | 'purchase_in' | 'edit';

export interface StockMovementRecord {
  _id: string;
  type: StockMovementType;
  deltaQty: number;
  previousQty: number;
  newQty: number;
  sourceNumber: string;
  notes: string;
  recordedBy: string;
  recordedAt: string;
}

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
  qrPath?: string;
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
  qrCode?: string;
  qrPath?: string;
  qrBaseUrl?: string;
  qrPrintCount?: number;
  lastQrPrintedAt?: string;
  lastQrPrintedBy?: string;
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

export interface ExpiringQrItemAlert {
  productId: string;
  productName: string;
  unit?: string;
  unitLabel?: string;
  batchId: string;
  batchSku: string;
  itemId: string;
  drumId: string;
  materialName?: string;
  location?: string;
  expiryDate: string | null;
  daysToExpiry: number | null;
  expiryStatus: BatchExpiryStatus;
  status?: BatchItemStatus;
}

export interface StockAlertsResponse {
  lowStockProducts: LowStockAlertItem[];
  expiringBatches: ExpiringBatchAlertItem[];
  expiringQrItems?: ExpiringQrItemAlert[];
  summary: {
    lowStockCount: number;
    outOfStockCount: number;
    expiredBatchCount: number;
    expiringSoonBatchCount: number;
    expiredQrItemCount?: number;
    expiringSoonQrItemCount?: number;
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

export interface StockQrAdjustPayload {
  mode: StockAdjustMode;
  quantity: number;
  notes?: string;
}

export interface StockQrBatchSummary {
  _id: string;
  sku: string;
  quantity: number;
  packSize: string;
  purchaseOrderNumber: string;
  expiryStatus: BatchExpiryStatus;
  qrPath: string;
}

export interface StockQrDetailResponse {
  qrId: string;
  qrCode: string;
  qrPath: string;
  qrBaseUrl: string;
  kind: 'batch' | 'stock';
  fetchedAt: string;
  authenticated: boolean;
  canUpdate: boolean;
  product: {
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
    location: string;
    batchNumber?: string;
    purchaseOrderNumber: string;
    linkedPurchaseOrderNumbers: string[];
    supplierName: string;
    lastPurchaseDate?: string | null;
    batchCount: number;
    lowStockAlert: boolean;
    qrPrintCount?: number;
    lastQrPrintedAt?: string | null;
    lastQrPrintedBy?: string;
    notes?: string;
    unitCost?: number;
    stockValue?: number;
  };
  batch: {
    _id: string;
    sku: string;
    quantity: number;
    packSize: string;
    expiryDate: string | null;
    expiryStatus: BatchExpiryStatus;
    daysToExpiry: number | null;
    receivedDate: string | null;
    supplierName: string;
    sourceType: StockBatchSourceType;
    sourceNumber: string;
    purchaseOrderNumber: string;
    qrCode: string;
    qrPrintCount: number;
    lastQrPrintedAt: string | null;
    lastQrPrintedBy: string;
    notes: string;
    purchasePrice?: number;
    batchValue?: number;
  } | null;
  batchesSummary: StockQrBatchSummary[];
  movements: StockMovementRecord[];
}

export type BatchItemStatus = 'stored' | 'taken';
export type BatchItemScanAction = 'used' | 'not_used';

export interface StockBatchItemScanLog {
  _id: string;
  action: BatchItemScanAction;
  resultingStatus: BatchItemStatus;
  scannedBy: string;
  scannedAt: string;
  notes: string;
}

export interface StockBatchItemRecord {
  _id: string;
  productId: string;
  batchId: string;
  itemQrId: string;
  qrCode: string;
  qrPath: string;
  qrBaseUrl?: string;
  drumId: string;
  materialName: string;
  productSku: string;
  unitLabel: string;
  recordedDate: string;
  expiryDate: string;
  location: string;
  status: BatchItemStatus;
  expiryStatus: BatchExpiryStatus;
  daysToExpiry: number | null;
  qrPrintCount: number;
  lastQrPrintedAt?: string | null;
  lastQrPrintedBy?: string;
  takenAt?: string | null;
  takenBy?: string;
  scanLogs: StockBatchItemScanLog[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StockBatchItemsSummary {
  total: number;
  stored: number;
  taken: number;
  expiringSoon: number;
  expired: number;
}

export interface StockBatchItemsResponse {
  productId: string;
  batchId: string;
  batchSku: string;
  itemName: string;
  items: StockBatchItemRecord[];
  summary: StockBatchItemsSummary;
}

export interface CreateBatchQrItemInput {
  materialName?: string;
  productSku?: string;
  drumId?: string;
  unitLabel?: string;
  recordedDate?: string;
  expiryDate: string;
  location?: string;
}

export interface CreateBatchQrItemsPayload {
  items: CreateBatchQrItemInput[];
}

export interface CreateBatchQrItemsResponse {
  created: StockBatchItemRecord[];
  summary: StockBatchItemsSummary;
}

export interface PrintBatchQrItemsResponse {
  printedCount?: number;
  items?: StockBatchItemRecord[];
  summary?: StockBatchItemsSummary;
  batch?: StockBatchRecord;
  product?: StockItemRecord;
}

export interface StockQrItemDetailResponse {
  qrId: string;
  qrCode: string;
  qrPath: string;
  qrBaseUrl: string;
  kind: 'batch_item';
  fetchedAt?: string;
  authenticated: boolean;
  canUpdate: boolean;
  product: StockQrDetailResponse['product'];
  batch: StockQrDetailResponse['batch'];
  item: StockBatchItemRecord;
  batchesSummary?: StockQrBatchSummary[];
  movements?: StockMovementRecord[];
}

export type StockQrAnyDetailResponse = StockQrDetailResponse | StockQrItemDetailResponse;
