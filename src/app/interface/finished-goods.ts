// ── Product Catalogue ────────────────────────────────────────────────────────

export type ProductCatalogueStatus = 'active' | 'inactive';

export interface ProductCataloguePayload {
  sku: string;
  productName: string;
  category?: string;
  gradeCode?: string;
  specifications?: string;
  unit?: string;
  standardPrice: number;
  packagingSpec?: string;
  status?: ProductCatalogueStatus;
  notes?: string;
}

export interface ProductCatalogueItem {
  _id: string;
  sku: string;
  productName: string;
  category: string;
  gradeCode: string;
  specifications: string;
  unit: string;
  standardPrice: number;
  packagingSpec: string;
  status: ProductCatalogueStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Finished Goods Stock ─────────────────────────────────────────────────────

export type FinishedGoodsStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'qc_hold';

export type FinishedGoodsBatchQcStatus = 'pending' | 'hold' | 'passed' | 'failed' | 'released';

export type FinishedGoodsMovementType =
  | 'receipt_pending_qc'
  | 'qc_release'
  | 'qc_reject'
  | 'packaging_allocation'
  | 'packaging_reversal'
  | 'manual_in'
  | 'manual_out';

export interface FinishedGoodsStockBatch {
  _id?: string;
  batchNumber: string;
  receiptId?: string;
  receiptNumber?: string;
  productionOrderNumber?: string;
  qcStatus: FinishedGoodsBatchQcStatus;
  pendingQcQty: number;
  availableQty: number;
  packedQty: number;
  rejectedQty: number;
  unitCost: number;
  receivedDate?: string;
}

export interface FinishedGoodsStockMovement {
  _id?: string;
  type: FinishedGoodsMovementType;
  qty: number;
  batchNumber?: string;
  referenceNumber?: string;
  notes?: string;
  recordedBy?: string;
  recordedAt?: string;
}

export interface FinishedGoodsStockPayload {
  productId?: string;
  sku: string;
  productName: string;
  unit?: string;
  reorderLevel?: number;
  unitCost?: number;
  location?: string;
}

export interface FinishedGoodsStockAdjustPayload {
  type: 'manual_in' | 'manual_out';
  qty: number;
  batchNumber?: string;
  referenceNumber?: string;
  notes?: string;
}

export interface FinishedGoodsStockItem {
  _id: string;
  productId?: string;
  sku: string;
  productName: string;
  unit: string;
  pendingQcQty: number;
  availableQty: number;
  packedQty: number;
  rejectedQty: number;
  reorderLevel: number;
  unitCost: number;
  location: string;
  status: FinishedGoodsStockStatus;
  batches: FinishedGoodsStockBatch[];
  movements: FinishedGoodsStockMovement[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FinishedGoodsStockSummary {
  totalSkus: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  qcHoldCount: number;
  totalPendingQcQty: number;
  totalAvailableQty: number;
  totalPackedQty: number;
  totalRejectedQty: number;
  totalStockValue: number;
}

// ── Quality Control ──────────────────────────────────────────────────────────

export type QualityControlStatus = 'pending' | 'hold' | 'passed' | 'failed';
export type QualityControlReleaseStatus = 'held' | 'released' | 'rejected';

export interface QualityControlChecklistItem {
  parameter: string;
  specification: string;
  actualResult: string;
  passed: boolean;
}

export interface QualityControlPayload {
  productionOrderId?: string;
  productionOrderNumber?: string;
  productionReceiptId?: string;
  productionReceiptNumber?: string;
  productId?: string;
  sku: string;
  productName: string;
  batchNumber: string;
  unit?: string;
  inspectedQty: number;
  approvedQty: number;
  rejectedQty: number;
  checklist: QualityControlChecklistItem[];
  status?: QualityControlStatus;
  inspectorName?: string;
  inspectionDate?: string;
  rejectionReason?: string;
  remarks?: string;
}

export interface UpdateQualityControlPayload {
  inspectedQty?: number;
  approvedQty?: number;
  rejectedQty?: number;
  checklist?: QualityControlChecklistItem[];
  status?: QualityControlStatus;
  inspectorName?: string;
  inspectionDate?: string;
  rejectionReason?: string;
  remarks?: string;
}

export interface ReleaseQualityControlPayload {
  releasedBy?: string;
  remarks?: string;
}

export interface QualityControlRecord {
  _id: string;
  qcNumber: string;
  productionOrderId?: string;
  productionOrderNumber?: string;
  productionReceiptId?: string;
  productionReceiptNumber?: string;
  productId?: string;
  sku: string;
  productName: string;
  batchNumber: string;
  unit: string;
  inspectedQty: number;
  approvedQty: number;
  rejectedQty: number;
  checklist: QualityControlChecklistItem[];
  status: QualityControlStatus;
  releaseStatus: QualityControlReleaseStatus;
  inspectorName: string;
  inspectionDate: string;
  releasedAt?: string;
  releasedBy?: string;
  rejectionReason?: string;
  remarks?: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Product Costing ──────────────────────────────────────────────────────────

export type ProductCostingStatus = 'draft' | 'finalized';

export interface ProductCostingPayload {
  productionOrderId?: string;
  productionOrderNumber?: string;
  productionReceiptId?: string;
  productionReceiptNumber?: string;
  productId?: string;
  sku: string;
  productName: string;
  batchNumber?: string;
  unit?: string;
  grossProducedQty: number;
  wastageScrapQty?: number;
  qcRejectedQty?: number;
  netApprovedQty: number;
  materialCost: number;
  wastageCost?: number;
  laborAndProcessingCost?: number;
  packagingOverhead?: number;
  notes?: string;
}

export interface CalculateProductCostingPayload {
  laborAndProcessingCost?: number;
  packagingOverhead?: number;
  status?: ProductCostingStatus;
  notes?: string;
}

export interface UpdateProductCostingPayload {
  grossProducedQty?: number;
  wastageScrapQty?: number;
  qcRejectedQty?: number;
  netApprovedQty?: number;
  materialCost?: number;
  wastageCost?: number;
  laborAndProcessingCost?: number;
  packagingOverhead?: number;
  status?: ProductCostingStatus;
  notes?: string;
}

export interface FinalizeProductCostingPayload {
  notes?: string;
}

export interface ProductCostingRecord {
  _id: string;
  costingNumber: string;
  productionOrderId?: string;
  productionOrderNumber?: string;
  productionReceiptId?: string;
  productionReceiptNumber?: string;
  productId?: string;
  sku: string;
  productName: string;
  batchNumber: string;
  unit: string;
  grossProducedQty: number;
  wastageScrapQty: number;
  qcRejectedQty: number;
  netApprovedQty: number;
  materialCost: number;
  wastageCost: number;
  laborAndProcessingCost: number;
  packagingOverhead: number;
  totalBatchCost: number;
  unitCost: number;
  status: ProductCostingStatus;
  calculatedAt?: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Packaging ────────────────────────────────────────────────────────────────

export type PackagingStatus = 'draft' | 'packed' | 'dispatch_ready';

export interface PackagingPayload {
  productId?: string;
  sku: string;
  productName: string;
  batchNumber: string;
  qcInspectionId: string;
  qcNumber?: string;
  containerType: string;
  packSpec?: string;
  unitsPerPack: number;
  packCount: number;
  dispatchReadyUnits?: number;
  packagingOverheadPerUnit?: number;
  packedBy?: string;
  packedDate?: string;
  status?: PackagingStatus;
  notes?: string;
}

export interface UpdatePackagingPayload {
  qcInspectionId?: string;
  containerType?: string;
  packSpec?: string;
  unitsPerPack?: number;
  packCount?: number;
  dispatchReadyUnits?: number;
  packagingOverheadPerUnit?: number;
  totalPackagingOverhead?: number;
  packedBy?: string;
  packedDate?: string;
  status?: PackagingStatus;
  notes?: string;
}

export interface FinalizePackagingPayload {
  status?: 'packed' | 'dispatch_ready';
  dispatchReadyUnits?: number;
  packedBy?: string;
  notes?: string;
}

export interface PackagingRecord {
  _id: string;
  packagingNumber: string;
  productId?: string;
  sku: string;
  productName: string;
  batchNumber: string;
  qcInspectionId?: string;
  qcNumber?: string;
  containerType: string;
  packSpec: string;
  unitsPerPack: number;
  packCount: number;
  totalPackedQty: number;
  dispatchReadyUnits: number;
  packagingOverheadPerUnit: number;
  totalPackagingOverhead: number;
  packedBy: string;
  packedDate: string;
  status: PackagingStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Cross-module lightweight reference (Manufacturing Production Orders) ─────

export interface ProductionOrderCostingOption {
  _id: string;
  orderNumber: string;
  productSku: string;
  productName: string;
  targetQty: number;
  completedQty: number;
  unit: string;
  status: string;
}
