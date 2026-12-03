import type { SalesReturnRecord } from '../interface/sales';

export function isInspectedForCredit(record: SalesReturnRecord | undefined): boolean {
  return !!record && record.status === 'inspected' &&
    !!record.qcInspectionStatus && record.qcInspectionStatus !== 'pending' && !record.creditNoteId;
}
