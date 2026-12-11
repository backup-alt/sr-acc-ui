export type WorkflowShift = 'A' | 'B' | 'C';
export type WorkflowShiftSelection = 'Auto' | WorkflowShift;
export type WorkflowBatchStatus = 'Draft' | 'In Progress' | 'Completed';
export type WorkflowStepItemType = 'toggle' | 'number' | 'text';

export interface WorkflowStepHistoryEntry {
  value: string;
  expectedSetting: string;
  markedBy: string;
  markedDay: string;
  markedShift: string;
  markedTime: string;
  kettle: string;
  operator: string;
  deviationNote: string;
  isDeviation: boolean;
}

export interface WorkflowStepRecord {
  _id: string;
  stepNumber: number;
  category: string;
  name: string;
  itemType: WorkflowStepItemType;
  toggleOptions: string[];
  expectedSetting: string;
  value: string;
  unitLabel: string;
  operator: string;
  kettle: string;
  startTime: string;
  deviationNote: string;
  isDeviation: boolean;
  markedBy: string;
  markedDay: string;
  markedShift: string;
  markedTime: string;
  history: WorkflowStepHistoryEntry[];
}

export interface WorkflowRawMaterialRow {
  _id?: string;
  materialName: string;
  workOrderNumber: string;
  stdKg: number;
  actualKg: number;
  varianceKg: number;
  variancePct: number;
  flagged: boolean;
  note: string;
}

export interface WorkflowReactorChart {
  title: string;
  productCode: string;
  dated: string;
  maxMaterialTemp: string;
  maxCondenserTemp: string;
  maxTransferTemp: string;
  finalReactorViscosity: string;
  acidValue4thHour: string;
  acidValue6thHour: string;
  maxDiluterTemp: string;
}

export interface WorkflowQualityControlRow {
  parameter: string;
  supervisor1Value: string;
  supervisor2Value: string;
}

export interface WorkflowQualityControl {
  supervisor1Name: string;
  supervisor2Name: string;
  rows: WorkflowQualityControlRow[];
}

export interface WorkflowYieldTotals {
  theoreticalDistillateOutKg: number;
  expectedYieldKg: number;
  actualYieldKg: number;
  shortageKg: number;
  grandTotalChargedKg: number;
  signedBy: string;
}

export interface WorkflowBreakdownRecord {
  _id?: string;
  stepNumber?: number;
  kettle: string;
  reason: string;
  reportedBy: string;
  reportedAt: string;
}

export interface WorkflowBatchRecord {
  _id: string;
  batchNumber: string;
  productName: string;
  grade: string;
  kettle: string;
  shift: WorkflowShift;
  supervisor: string;
  plannedQty: number;
  actualQty: number;
  unit: string;
  startedAt: string;
  status: WorkflowBatchStatus;
  isWorkedExample: boolean;
  categories: string[];
  steps: WorkflowStepRecord[];
  rawMaterials: WorkflowRawMaterialRow[];
  reactorChart: WorkflowReactorChart;
  qualityControl: WorkflowQualityControl;
  yieldTotals: WorkflowYieldTotals;
  breakdowns: WorkflowBreakdownRecord[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateWorkflowStepInput {
  category: string;
  name: string;
  itemType?: WorkflowStepItemType;
  toggleOptions?: string[];
  expectedSetting?: string;
  unitLabel?: string;
  operator?: string;
  kettle?: string;
  startTime?: string;
}

export interface CreateWorkflowRawMaterialInput {
  materialName: string;
  workOrderNumber?: string;
  stdKg: number;
  actualKg: number;
  note?: string;
}

export interface CreateWorkflowBatchPayload {
  batchNumber: string;
  productName: string;
  grade?: string;
  kettle?: string;
  shift?: WorkflowShift;
  supervisor?: string;
  plannedQty?: number;
  actualQty?: number;
  unit?: string;
  startedAt?: string;
  status?: WorkflowBatchStatus;
  categories?: string[];
  steps?: CreateWorkflowStepInput[];
  rawMaterials?: CreateWorkflowRawMaterialInput[];
  reactorChart?: Partial<WorkflowReactorChart>;
  qualityControl?: Partial<WorkflowQualityControl>;
  yieldTotals?: Partial<WorkflowYieldTotals>;
}

export interface UpdateWorkflowBatchPayload {
  batchNumber?: string;
  productName?: string;
  grade?: string;
  kettle?: string;
  shift?: WorkflowShift;
  supervisor?: string;
  plannedQty?: number;
  actualQty?: number;
  unit?: string;
  startedAt?: string;
  status?: WorkflowBatchStatus;
  rawMaterials?: CreateWorkflowRawMaterialInput[];
  reactorChart?: WorkflowReactorChart;
  qualityControl?: WorkflowQualityControl;
  yieldTotals?: WorkflowYieldTotals;
}

export interface BulkAddWorkflowStepsPayload {
  category: string;
  names: string | string[];
  itemType?: WorkflowStepItemType;
  toggleOptions?: string[];
  expectedSetting?: string;
  unitLabel?: string;
  operator?: string;
  kettle?: string;
}

export interface MarkWorkflowStepPayload {
  value: string;
  expectedSetting?: string;
  operator?: string;
  kettle?: string;
  startTime?: string;
  deviationNote?: string;
  markedBy?: string;
  markedDay?: string;
  markedShift?: string;
  markedTime?: string;
}

export interface CreateWorkflowBreakdownPayload {
  stepNumber?: number;
  kettle?: string;
  reason: string;
  reportedBy?: string;
  reportedAt?: string;
}
