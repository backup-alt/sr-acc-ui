import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BatchItemScanAction,
  CreateBatchQrItemsPayload,
  CreateBatchQrItemsResponse,
  PrintBatchQrItemsResponse,
  PurchaseOrderOption,
  StockAdjustPayload,
  StockAlertsResponse,
  StockBatchItemsResponse,
  StockBatchPayload,
  StockBatchUpdatePayload,
  StockItemPayload,
  StockItemRecord,
  StockItemUpdatePayload,
  StockOptionProduct,
  StockProductConfigPayload,
  StockQrAdjustPayload,
  StockQrAnyDetailResponse,
  StockQrDetailResponse,
  StockQrItemDetailResponse,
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

  // ── Stocks (Products & Batches) ────────────────────────────────────────────

  listStocks(query?: { search?: string; itemType?: string; status?: string }) {
    return this.http.get<StockItemRecord[]>(`${this.base}/stocks`, {
      params: this.buildParams(query),
    });
  }

  getStockAlerts() {
    return this.http.get<StockAlertsResponse>(`${this.base}/stocks/alerts`);
  }

  listStockOptions() {
    return this.http.get<StockOptionProduct[]>(`${this.base}/stocks/options`);
  }

  listPurchaseOrderOptions() {
    return this.http.get<PurchaseOrderOption[]>(`${this.base}/stocks/purchase-order-options`);
  }

  loadSrResinsProductMaster() {
    return this.http.post<{ created: number; skipped: number; total: number }>(
      `${this.base}/stocks/load-product-master`,
      {},
    );
  }

  getStock(id: string) {
    return this.http.get<StockItemRecord>(`${this.base}/stocks/${id}`);
  }

  createStock(payload: StockItemPayload) {
    return this.http.post<StockItemRecord>(`${this.base}/stocks`, payload);
  }

  updateStock(id: string, payload: StockItemUpdatePayload) {
    return this.http.put<StockItemRecord>(`${this.base}/stocks/${id}`, payload);
  }

  updateProductConfig(id: string, payload: StockProductConfigPayload) {
    return this.http.patch<StockItemRecord>(`${this.base}/stocks/${id}/config`, payload);
  }

  addStockBatch(productId: string, payload: StockBatchPayload) {
    return this.http.post<StockItemRecord>(`${this.base}/stocks/${productId}/batches`, payload);
  }

  updateStockBatch(productId: string, batchId: string, payload: StockBatchUpdatePayload) {
    return this.http.patch<StockItemRecord>(`${this.base}/stocks/${productId}/batches/${batchId}`, payload);
  }

  deleteStockBatch(productId: string, batchId: string) {
    return this.http.delete<StockItemRecord>(`${this.base}/stocks/${productId}/batches/${batchId}`);
  }

  recordBatchQrPrint(productId: string, batchId: string, copies: number) {
    return this.http.post<StockItemRecord>(
      `${this.base}/stocks/${productId}/batches/${batchId}/qr-print`,
      { copies },
    );
  }

  recordStockQrPrint(productId: string, copies: number) {
    return this.http.post<StockItemRecord>(
      `${this.base}/stocks/${productId}/qr-print`,
      { copies },
    );
  }

  getStockQrDetail(qrId: string) {
    return this.http.get<StockQrAnyDetailResponse>(`${this.base}/stocks/qr/${qrId}`);
  }

  adjustStockByQr(qrId: string, payload: StockQrAdjustPayload) {
    return this.http.patch<StockQrDetailResponse>(`${this.base}/stocks/qr/${qrId}/adjust`, payload);
  }

  listBatchQrItems(productId: string, batchId: string) {
    return this.http.get<StockBatchItemsResponse>(
      `${this.base}/stocks/${productId}/batches/${batchId}/qr-items`,
    );
  }

  createBatchQrItems(productId: string, batchId: string, payload: CreateBatchQrItemsPayload) {
    return this.http.post<CreateBatchQrItemsResponse>(
      `${this.base}/stocks/${productId}/batches/${batchId}/qr-items`,
      payload,
    );
  }

  printBatchQrItems(productId: string, batchId: string, itemIds: string[]) {
    return this.http.post<PrintBatchQrItemsResponse>(
      `${this.base}/stocks/${productId}/batches/${batchId}/qr-items/print`,
      { itemIds },
    );
  }

  seedDemo185QrItems(productId: string, batchId: string) {
    return this.http.post<StockBatchItemsResponse>(
      `${this.base}/stocks/${productId}/batches/${batchId}/qr-items/demo-185`,
      {},
    );
  }

  getQrItemDetail(itemId: string) {
    return this.http.get<StockQrItemDetailResponse>(`${this.base}/stocks/qr-item/${itemId}`);
  }

  scanQrItem(itemId: string, payload: { action: BatchItemScanAction; notes?: string }) {
    return this.http.post<StockQrItemDetailResponse>(
      `${this.base}/stocks/qr-item/${itemId}/scan`,
      payload,
    );
  }

  adjustStock(id: string, payload: StockAdjustPayload) {
    return this.http.patch<StockItemRecord>(`${this.base}/stocks/${id}/adjust`, payload);
  }

  deleteStock(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/stocks/${id}`);
  }
}
