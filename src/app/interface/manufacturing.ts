export type BomStatus = 'draft' | 'active' | 'archived';

export interface BomComponentLineInput {
  materialCode: string;
  materialName: string;
  qtyPerBatch: number;
  unit: string;
  unitCost: number;
  tolerancePct: number;
  notes?: string;
}

export interface BomComponentLineRecord extends BomComponentLineInput {
  notes: string;
}

export interface BillOfMaterialPayload {
  bomCode?: string;
  version?: number;
  productSku: string;
  productName: string;
  productCategory?: string;
  outputQty: number;
  outputUnit: string;
  status?: BomStatus;
  components: BomComponentLineInput[];
  notes?: string;
}

export interface BillOfMaterialRecord {
  _id: string;
  bomCode: string;
  version: number;
  productSku: string;
  productName: string;
  productCategory: string;
  outputQty: number;
  outputUnit: string;
  status: BomStatus;
  components: BomComponentLineRecord[];
  standardMaterialCost: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ProductionOrderStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';

export interface ProductionOrderPayload {
  bomId: string;
  targetQty: number;
  unit?: string;
  scheduledStartDate?: string;
  scheduledEndDate?: string;
  kettleOrLine?: string;
  supervisorName?: string;
  notes?: string;
}

export interface ProductionOrderRecord {
  _id: string;
  orderNumber: string;
  bomId: string;
  bomCode: string;
  bomVersion: number;
  productSku: string;
  productName: string;
  targetQty: number;
  unit: string;
  scheduledStartDate?: string;
  scheduledEndDate?: string;
  actualStartDate?: string;
  actualEndDate?: string;
  kettleOrLine: string;
  supervisorName: string;
  status: ProductionOrderStatus;
  issuedMaterialCost: number;
  completedQty: number;
  scrapQty: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type MaterialIssueStatus = 'draft' | 'issued';

export interface MaterialIssueLineInput {
  materialCode: string;
  materialName: string;
  plannedQty: number;
  issuedQty: number;
  unit: string;
  unitCost: number;
  batchLot?: string;
  notes?: string;
}

export interface MaterialIssueLineRecord extends MaterialIssueLineInput {
  lineCost: number;
  batchLot: string;
  notes: string;
}

export interface MaterialIssuePayload {
  productionOrderId: string;
  issueDate?: string;
  issuedBy?: string;
  status?: MaterialIssueStatus;
  lines: MaterialIssueLineInput[];
  notes?: string;
}

export interface MaterialIssueRecord {
  _id: string;
  issueNumber: string;
  productionOrderId: string;
  productionOrderNumber: string;
  issueDate: string;
  issuedBy: string;
  status: MaterialIssueStatus;
  lines: MaterialIssueLineRecord[];
  totalIssueCost: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type WipStageStatus = 'pending' | 'in_progress' | 'completed' | 'on_hold';

export interface WipConsumedMaterial {
  materialCode: string;
  materialName: string;
  issuedQty: number;
  consumedQty: number;
  unit: string;
}

export interface WorkInProgressPayload {
  productionOrderId: string;
  stageName: string;
  stageSequence: number;
  status?: WipStageStatus;
  completionPct?: number;
  consumedMaterials?: WipConsumedMaterial[];
  plannedHours?: number;
  actualHours?: number;
  operatorName?: string;
  startedAt?: string;
  completedAt?: string;
  notes?: string;
}

export interface WorkInProgressStageUpdatePayload {
  status?: WipStageStatus;
  completionPct?: number;
  actualHours?: number;
  consumedMaterials?: WipConsumedMaterial[];
  operatorName?: string;
  startedAt?: string;
  completedAt?: string;
  notes?: string;
}

export interface WorkInProgressRecord {
  _id: string;
  wipNumber: string;
  productionOrderId: string;
  productionOrderNumber: string;
  stageName: string;
  stageSequence: number;
  status: WipStageStatus;
  completionPct: number;
  consumedMaterials: WipConsumedMaterial[];
  plannedHours: number;
  actualHours: number;
  operatorName: string;
  startedAt?: string;
  completedAt?: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ProductionReceiptHandoffStatus = 'pending_qc' | 'qc_released' | 'qc_rejected';

export interface ProductionReceiptPayload {
  productionOrderId: string;
  productId?: string;
  batchNumber: string;
  producedQty: number;
  unit?: string;
  receiptDate?: string;
  receivedBy?: string;
  notes?: string;
}

export interface ProductionReceiptRecord {
  _id: string;
  receiptNumber: string;
  productionOrderId: string;
  productionOrderNumber: string;
  productId?: string;
  productSku: string;
  productName: string;
  batchNumber: string;
  producedQty: number;
  unit: string;
  receiptDate: string;
  receivedBy: string;
  qcInspectionId?: string;
  qcNumber: string;
  handoffStatus: ProductionReceiptHandoffStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type WastageScrapReason =
  'process_loss' | 'spillage' | 'off_spec' | 'contamination' | 'equipment_fault' | 'other';

export type WastageScrapDisposition = 'disposed' | 'rework' | 'recycled';

export interface WastageScrapPayload {
  productionOrderId: string;
  productionReceiptId?: string;
  materialOrProductCode: string;
  materialOrProductName: string;
  scrapQty: number;
  unit: string;
  reason: WastageScrapReason;
  disposition: WastageScrapDisposition;
  unitCost: number;
  recoveryValue?: number;
  recordedBy?: string;
  recordedDate?: string;
  notes?: string;
}

export interface WastageScrapRecord {
  _id: string;
  scrapNumber: string;
  productionOrderId: string;
  productionOrderNumber: string;
  productionReceiptId?: string;
  materialOrProductCode: string;
  materialOrProductName: string;
  scrapQty: number;
  unit: string;
  reason: WastageScrapReason;
  disposition: WastageScrapDisposition;
  unitCost: number;
  scrapCost: number;
  recoveryValue: number;
  netLossCost: number;
  recordedBy: string;
  recordedDate: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}
