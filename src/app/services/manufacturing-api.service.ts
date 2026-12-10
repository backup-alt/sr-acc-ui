import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BillOfMaterialPayload,
  BillOfMaterialRecord,
  BomStatus,
  MaterialIssuePayload,
  MaterialIssueRecord,
  ProductionOrderPayload,
  ProductionOrderRecord,
  ProductionOrderStatus,
  ProductionReceiptPayload,
  ProductionReceiptRecord,
  WastageScrapPayload,
  WastageScrapRecord,
  WorkInProgressPayload,
  WorkInProgressRecord,
  WorkInProgressStageUpdatePayload,
} from '../interface/manufacturing';

export function manufacturingError(error: unknown): string {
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
export class ManufacturingApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/manufacturing';

  private buildParams(query?: Record<string, string | undefined>): HttpParams {
    let params = new HttpParams();
    if (!query) return params;
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        params = params.set(key, value);
      }
    }
    return params;
  }

  // ── Bill of Materials ──────────────────────────────────────────────────────

  listBoms(query?: { search?: string; status?: string }) {
    return this.http.get<BillOfMaterialRecord[]>(`${this.base}/bill-of-materials`, {
      params: this.buildParams(query),
    });
  }

  getBom(id: string) {
    return this.http.get<BillOfMaterialRecord>(`${this.base}/bill-of-materials/${id}`);
  }

  createBom(payload: BillOfMaterialPayload) {
    return this.http.post<BillOfMaterialRecord>(`${this.base}/bill-of-materials`, payload);
  }

  updateBom(id: string, payload: Partial<BillOfMaterialPayload>) {
    return this.http.put<BillOfMaterialRecord>(`${this.base}/bill-of-materials/${id}`, payload);
  }

  updateBomStatus(id: string, status: BomStatus) {
    return this.http.patch<BillOfMaterialRecord>(`${this.base}/bill-of-materials/${id}/status`, {
      status,
    });
  }

  deleteBom(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/bill-of-materials/${id}`);
  }

  // ── Production Orders ──────────────────────────────────────────────────────

  listProductionOrders(query?: { search?: string; status?: string; bomId?: string }) {
    return this.http.get<ProductionOrderRecord[]>(`${this.base}/production-orders`, {
      params: this.buildParams(query),
    });
  }

  getProductionOrder(id: string) {
    return this.http.get<ProductionOrderRecord>(`${this.base}/production-orders/${id}`);
  }

  createProductionOrder(payload: ProductionOrderPayload) {
    return this.http.post<ProductionOrderRecord>(`${this.base}/production-orders`, payload);
  }

  updateProductionOrder(id: string, payload: Partial<ProductionOrderPayload>) {
    return this.http.put<ProductionOrderRecord>(`${this.base}/production-orders/${id}`, payload);
  }

  updateProductionOrderStatus(id: string, status: ProductionOrderStatus) {
    return this.http.patch<ProductionOrderRecord>(`${this.base}/production-orders/${id}/status`, {
      status,
    });
  }

  deleteProductionOrder(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/production-orders/${id}`);
  }

  // ── Material Issues ────────────────────────────────────────────────────────

  listMaterialIssues(query?: { search?: string; status?: string; productionOrderId?: string }) {
    return this.http.get<MaterialIssueRecord[]>(`${this.base}/material-issues`, {
      params: this.buildParams(query),
    });
  }

  getMaterialIssue(id: string) {
    return this.http.get<MaterialIssueRecord>(`${this.base}/material-issues/${id}`);
  }

  createMaterialIssue(payload: MaterialIssuePayload) {
    return this.http.post<MaterialIssueRecord>(`${this.base}/material-issues`, payload);
  }

  updateMaterialIssue(id: string, payload: Partial<MaterialIssuePayload>) {
    return this.http.put<MaterialIssueRecord>(`${this.base}/material-issues/${id}`, payload);
  }

  dispatchMaterialIssue(
    id: string,
    payload: { issuedBy?: string; issueDate?: string; notes?: string } = {},
  ) {
    return this.http.patch<MaterialIssueRecord>(
      `${this.base}/material-issues/${id}/issue`,
      payload,
    );
  }

  deleteMaterialIssue(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/material-issues/${id}`);
  }

  // ── Work in Progress ───────────────────────────────────────────────────────

  listWorkInProgress(query?: { search?: string; status?: string; productionOrderId?: string }) {
    return this.http.get<WorkInProgressRecord[]>(`${this.base}/work-in-progress`, {
      params: this.buildParams(query),
    });
  }

  getWorkInProgress(id: string) {
    return this.http.get<WorkInProgressRecord>(`${this.base}/work-in-progress/${id}`);
  }

  createWorkInProgress(payload: WorkInProgressPayload) {
    return this.http.post<WorkInProgressRecord>(`${this.base}/work-in-progress`, payload);
  }

  updateWorkInProgress(id: string, payload: Partial<WorkInProgressPayload>) {
    return this.http.put<WorkInProgressRecord>(`${this.base}/work-in-progress/${id}`, payload);
  }

  updateWorkInProgressStage(id: string, payload: WorkInProgressStageUpdatePayload) {
    return this.http.patch<WorkInProgressRecord>(
      `${this.base}/work-in-progress/${id}/stage`,
      payload,
    );
  }

  deleteWorkInProgress(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/work-in-progress/${id}`);
  }

  // ── Production Receipts ────────────────────────────────────────────────────

  listProductionReceipts(query?: {
    search?: string;
    status?: string;
    handoffStatus?: string;
    productionOrderId?: string;
  }) {
    return this.http.get<ProductionReceiptRecord[]>(`${this.base}/production-receipts`, {
      params: this.buildParams(query),
    });
  }

  getProductionReceipt(id: string) {
    return this.http.get<ProductionReceiptRecord>(`${this.base}/production-receipts/${id}`);
  }

  createProductionReceipt(payload: ProductionReceiptPayload) {
    return this.http.post<ProductionReceiptRecord>(`${this.base}/production-receipts`, payload);
  }

  updateProductionReceipt(id: string, payload: Partial<ProductionReceiptPayload>) {
    return this.http.put<ProductionReceiptRecord>(
      `${this.base}/production-receipts/${id}`,
      payload,
    );
  }

  deleteProductionReceipt(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/production-receipts/${id}`);
  }

  // ── Wastage & Scrap ────────────────────────────────────────────────────────

  listWastageScrap(query?: {
    search?: string;
    reason?: string;
    disposition?: string;
    productionOrderId?: string;
  }) {
    return this.http.get<WastageScrapRecord[]>(`${this.base}/wastage-scrap`, {
      params: this.buildParams(query),
    });
  }

  getWastageScrap(id: string) {
    return this.http.get<WastageScrapRecord>(`${this.base}/wastage-scrap/${id}`);
  }

  createWastageScrap(payload: WastageScrapPayload) {
    return this.http.post<WastageScrapRecord>(`${this.base}/wastage-scrap`, payload);
  }

  updateWastageScrap(id: string, payload: Partial<WastageScrapPayload>) {
    return this.http.put<WastageScrapRecord>(`${this.base}/wastage-scrap/${id}`, payload);
  }

  deleteWastageScrap(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/wastage-scrap/${id}`);
  }
}
