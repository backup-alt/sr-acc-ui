import type { SelectOption } from '../../shared/ui-select/ui-select.component';

const STATUS_TONE_MAP: Record<string, string> = {
  // Active / Completed / Released -> green ('converted')
  active: 'converted',
  completed: 'converted',
  issued: 'converted',
  qc_released: 'converted',
  recycled: 'converted',
  // Approved / In Progress -> blue ('sent')
  in_progress: 'sent',
  rework: 'sent',
  // Pending / Draft / Hold -> amber ('revised')
  planned: 'revised',
  pending: 'revised',
  pending_qc: 'revised',
  on_hold: 'revised',
  // Cancelled / Rejected / Disposed -> red ('lost')
  cancelled: 'lost',
  qc_rejected: 'lost',
  disposed: 'lost',
  // Neutral -> 'draft' / 'archived'
  draft: 'draft',
  archived: 'archived',
};

const STATUS_LABEL_MAP: Record<string, string> = {
  draft: 'Draft',
  active: 'Active',
  archived: 'Archived',
  planned: 'Planned',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  issued: 'Issued',
  pending: 'Pending',
  on_hold: 'On Hold',
  pending_qc: 'Pending QC',
  qc_released: 'QC Released',
  qc_rejected: 'QC Rejected',
  disposed: 'Disposed',
  rework: 'Rework',
  recycled: 'Recycled',
};

export const SCRAP_REASON_LABELS: Record<string, string> = {
  process_loss: 'Process Loss',
  spillage: 'Spillage',
  off_spec: 'Off-Spec Batch',
  contamination: 'Contamination',
  equipment_fault: 'Equipment Fault',
  other: 'Other',
};

export const SCRAP_REASON_OPTIONS: readonly SelectOption[] = Object.entries(
  SCRAP_REASON_LABELS,
).map(([value, label]) => ({ value, label }));

export const SCRAP_DISPOSITION_OPTIONS: readonly SelectOption[] = [
  { value: 'disposed', label: 'Disposed' },
  { value: 'rework', label: 'Rework' },
  { value: 'recycled', label: 'Recycled' },
];

export const WIP_STAGE_SUGGESTIONS: readonly string[] = [
  'Charging',
  'Heating & Reaction',
  'Cooling & Blending',
  'Filtration',
  'Drum Filling',
];

export const UNIT_OPTIONS: readonly SelectOption[] = [
  { value: 'kg', label: 'kg' },
  { value: 'L', label: 'L' },
  { value: 'MT', label: 'MT' },
  { value: 'drum', label: 'drum' },
  { value: 'pcs', label: 'pcs' },
];

export function statusTone(status: string): string {
  return STATUS_TONE_MAP[status] ?? 'draft';
}

export function formatStatusLabel(status: string): string {
  return STATUS_LABEL_MAP[status] ?? status.replace(/_/g, ' ');
}
