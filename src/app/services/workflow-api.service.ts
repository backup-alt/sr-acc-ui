import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BulkAddWorkflowStepsPayload,
  CreateWorkflowBatchPayload,
  CreateWorkflowBreakdownPayload,
  CreateWorkflowStepInput,
  MarkWorkflowStepPayload,
  UpdateWorkflowBatchPayload,
  WorkflowBatchRecord,
} from '../interface/workflow';

export function workflowError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { message?: string | string[] } | string | null;
    if (typeof body === 'string' && body.trim()) return body;
    if (body && typeof body === 'object' && body.message) {
      return Array.isArray(body.message) ? body.message.join(' ') : body.message;
    }
    return error.status === 0
      ? 'Unable to reach server. Check that the backend API is running.'
      : `Request failed (${error.status})`;
  }
  return 'Unexpected error occurred.';
}

@Injectable({ providedIn: 'root' })
export class WorkflowApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/others/workflow';

  listBatches() {
    return this.http.get<WorkflowBatchRecord[]>(`${this.base}/batches`);
  }

  getBatch(idOrBatchNumber: string) {
    return this.http.get<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}`,
    );
  }

  createBatch(payload: CreateWorkflowBatchPayload) {
    return this.http.post<WorkflowBatchRecord>(`${this.base}/batches`, payload);
  }

  updateBatch(idOrBatchNumber: string, payload: UpdateWorkflowBatchPayload) {
    return this.http.patch<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}`,
      payload,
    );
  }

  deleteBatch(idOrBatchNumber: string) {
    return this.http.delete<{ deleted: boolean }>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}`,
    );
  }

  addCategory(idOrBatchNumber: string, name: string) {
    return this.http.post<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}/categories`,
      { name },
    );
  }

  addStep(idOrBatchNumber: string, payload: CreateWorkflowStepInput) {
    return this.http.post<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}/steps`,
      payload,
    );
  }

  bulkAddSteps(idOrBatchNumber: string, payload: BulkAddWorkflowStepsPayload) {
    return this.http.post<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}/steps/bulk`,
      payload,
    );
  }

  deleteStep(idOrBatchNumber: string, stepId: string) {
    return this.http.delete<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}/steps/${encodeURIComponent(stepId)}`,
    );
  }

  markStep(idOrBatchNumber: string, stepId: string, payload: MarkWorkflowStepPayload) {
    return this.http.patch<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}/steps/${encodeURIComponent(stepId)}`,
      payload,
    );
  }

  reportBreakdown(idOrBatchNumber: string, payload: CreateWorkflowBreakdownPayload) {
    return this.http.post<WorkflowBatchRecord>(
      `${this.base}/batches/${encodeURIComponent(idOrBatchNumber)}/breakdowns`,
      payload,
    );
  }
}
