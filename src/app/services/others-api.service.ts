import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  StockAdjustPayload,
  StockItemPayload,
  StockItemRecord,
} from '../interface/others';
import type { DeliveryChallanRecord, WorkOrderRecord } from '../interface/sales';

@Injectable({ providedIn: 'root' })
export class OthersApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/others';

  private buildParams(query?: Record<string, string | undefined>): HttpParams {
    let params = new HttpParams();
    if (!query) return params;
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== '') {
        params = params.set(k, v);
      }
    }
    return params;
  }

  // ── Work Orders ────────────────────────────────────────────────────────────

  listWorkOrders(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<WorkOrderRecord[]>(`${this.base}/work-orders`, {
      params: this.buildParams(query),
    });
  }

  getWorkOrder(id: string) {
    return this.http.get<WorkOrderRecord>(`${this.base}/work-orders/${id}`);
  }

  createWorkOrder(payload: Record<string, unknown>) {
    return this.http.post<WorkOrderRecord>(`${this.base}/work-orders`, payload);
  }

  updateWorkOrder(id: string, payload: Record<string, unknown>) {
    return this.http.put<WorkOrderRecord>(`${this.base}/work-orders/${id}`, payload);
  }

  updateWorkOrderStatus(id: string, payload: Record<string, unknown>) {
    return this.http.patch<WorkOrderRecord>(`${this.base}/work-orders/${id}/status`, payload);
  }

  updateWorkOrderQc(id: string, qcStatus: string, notes?: string) {
    return this.http.patch<WorkOrderRecord>(`${this.base}/work-orders/${id}/qc`, {
      qcStatus,
      notes,
    });
  }

  deleteWorkOrder(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/work-orders/${id}`);
  }

  // ── Delivery Challans ──────────────────────────────────────────────────────

  listDeliveryChallans(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<DeliveryChallanRecord[]>(`${this.base}/delivery-challans`, {
      params: this.buildParams(query),
    });
  }

  getDeliveryChallan(id: string) {
    return this.http.get<DeliveryChallanRecord>(`${this.base}/delivery-challans/${id}`);
  }

  createDeliveryChallan(payload: Record<string, unknown>) {
    return this.http.post<DeliveryChallanRecord>(`${this.base}/delivery-challans`, payload);
  }

  updateDeliveryChallan(id: string, payload: Record<string, unknown>) {
    return this.http.put<DeliveryChallanRecord>(`${this.base}/delivery-challans/${id}`, payload);
  }

  updateDeliveryChallanStatus(id: string, payload: Record<string, unknown>) {
    return this.http.patch<DeliveryChallanRecord>(
      `${this.base}/delivery-challans/${id}/status`,
      payload,
    );
  }

  deleteDeliveryChallan(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/delivery-challans/${id}`);
  }

  // ── Stocks ─────────────────────────────────────────────────────────────────

  listStocks(query?: { search?: string; itemType?: string; status?: string }) {
    return this.http.get<StockItemRecord[]>(`${this.base}/stocks`, {
      params: this.buildParams(query),
    });
  }

  getStock(id: string) {
    return this.http.get<StockItemRecord>(`${this.base}/stocks/${id}`);
  }

  createStock(payload: StockItemPayload) {
    return this.http.post<StockItemRecord>(`${this.base}/stocks`, payload);
  }

  updateStock(id: string, payload: Partial<StockItemPayload>) {
    return this.http.put<StockItemRecord>(`${this.base}/stocks/${id}`, payload);
  }

  adjustStock(id: string, payload: StockAdjustPayload) {
    return this.http.patch<StockItemRecord>(`${this.base}/stocks/${id}/adjust`, payload);
  }

  deleteStock(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/stocks/${id}`);
  }
}
