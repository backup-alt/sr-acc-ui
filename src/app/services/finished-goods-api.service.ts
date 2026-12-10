import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, of } from 'rxjs';
import type {
  CalculateProductCostingPayload,
  FinalizePackagingPayload,
  FinalizeProductCostingPayload,
  FinishedGoodsStockAdjustPayload,
  FinishedGoodsStockItem,
  FinishedGoodsStockPayload,
  FinishedGoodsStockSummary,
  PackagingPayload,
  PackagingRecord,
  ProductCatalogueItem,
  ProductCataloguePayload,
  ProductCostingPayload,
  ProductCostingRecord,
  ProductionOrderCostingOption,
  QualityControlPayload,
  QualityControlRecord,
  ReleaseQualityControlPayload,
  UpdatePackagingPayload,
  UpdateProductCostingPayload,
  UpdateQualityControlPayload,
} from '../interface/finished-goods';
import { SessionService } from './session.service';

export function finishedGoodsError(error: unknown): string {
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
export class FinishedGoodsApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly base = '/api/finished-goods';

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

  // ── Optional Manufacturing Production Orders (for auto-costing selector) ───

  listOptionalProductionOrders() {
    return this.session.can('manufacturing:read')
      ? this.http
          .get<ProductionOrderCostingOption[]>('/api/manufacturing/production-orders')
          .pipe(catchError(() => of<ProductionOrderCostingOption[]>([])))
      : of<ProductionOrderCostingOption[]>([]);
  }

  // ── Product Catalogue ──────────────────────────────────────────────────────

  listProductCatalogue(query?: { search?: string; status?: string }) {
    return this.http.get<ProductCatalogueItem[]>(`${this.base}/product-catalogue`, {
      params: this.buildParams(query),
    });
  }

  getProductCatalogueItem(id: string) {
    return this.http.get<ProductCatalogueItem>(`${this.base}/product-catalogue/${id}`);
  }

  createProductCatalogueItem(payload: ProductCataloguePayload) {
    return this.http.post<ProductCatalogueItem>(`${this.base}/product-catalogue`, payload);
  }

  updateProductCatalogueItem(id: string, payload: Partial<ProductCataloguePayload>) {
    return this.http.put<ProductCatalogueItem>(`${this.base}/product-catalogue/${id}`, payload);
  }

  deleteProductCatalogueItem(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/product-catalogue/${id}`);
  }

  // ── Finished Goods Stock ───────────────────────────────────────────────────

  listStock(query?: { search?: string; status?: string }) {
    return this.http.get<FinishedGoodsStockItem[]>(`${this.base}/stock`, {
      params: this.buildParams(query),
    });
  }

  getStockSummary() {
    return this.http.get<FinishedGoodsStockSummary>(`${this.base}/stock/summary`);
  }

  getStockItem(id: string) {
    return this.http.get<FinishedGoodsStockItem>(`${this.base}/stock/${id}`);
  }

  createStockItem(payload: FinishedGoodsStockPayload) {
    return this.http.post<FinishedGoodsStockItem>(`${this.base}/stock`, payload);
  }

  updateStockItem(id: string, payload: Partial<FinishedGoodsStockPayload>) {
    return this.http.put<FinishedGoodsStockItem>(`${this.base}/stock/${id}`, payload);
  }

  adjustStock(id: string, payload: FinishedGoodsStockAdjustPayload) {
    return this.http.patch<FinishedGoodsStockItem>(`${this.base}/stock/${id}/adjust`, payload);
  }

  deleteStockItem(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/stock/${id}`);
  }

  // ── Quality Control ────────────────────────────────────────────────────────

  listQualityControls(query?: { search?: string; status?: string; releaseStatus?: string }) {
    return this.http.get<QualityControlRecord[]>(`${this.base}/quality-control`, {
      params: this.buildParams(query),
    });
  }

  getQualityControl(id: string) {
    return this.http.get<QualityControlRecord>(`${this.base}/quality-control/${id}`);
  }

  createQualityControl(payload: QualityControlPayload) {
    return this.http.post<QualityControlRecord>(`${this.base}/quality-control`, payload);
  }

  updateQualityControl(id: string, payload: UpdateQualityControlPayload) {
    return this.http.put<QualityControlRecord>(`${this.base}/quality-control/${id}`, payload);
  }

  releaseQualityControl(id: string, payload?: ReleaseQualityControlPayload) {
    return this.http.post<QualityControlRecord>(
      `${this.base}/quality-control/${id}/release`,
      payload ?? {},
    );
  }

  deleteQualityControl(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/quality-control/${id}`);
  }

  // ── Product Costing ────────────────────────────────────────────────────────

  listProductCostings(query?: { search?: string; status?: string; productionOrderId?: string }) {
    return this.http.get<ProductCostingRecord[]>(`${this.base}/product-costing`, {
      params: this.buildParams(query),
    });
  }

  getProductCosting(id: string) {
    return this.http.get<ProductCostingRecord>(`${this.base}/product-costing/${id}`);
  }

  createProductCosting(payload: ProductCostingPayload) {
    return this.http.post<ProductCostingRecord>(`${this.base}/product-costing`, payload);
  }

  calculateProductCosting(productionOrderId: string, payload?: CalculateProductCostingPayload) {
    return this.http.post<ProductCostingRecord>(
      `${this.base}/product-costing/calculate/${productionOrderId}`,
      payload ?? {},
    );
  }

  updateProductCosting(id: string, payload: UpdateProductCostingPayload) {
    return this.http.put<ProductCostingRecord>(`${this.base}/product-costing/${id}`, payload);
  }

  finalizeProductCosting(id: string, payload?: FinalizeProductCostingPayload) {
    return this.http.patch<ProductCostingRecord>(
      `${this.base}/product-costing/${id}/finalize`,
      payload ?? {},
    );
  }

  deleteProductCosting(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/product-costing/${id}`);
  }

  // ── Packaging ──────────────────────────────────────────────────────────────

  listPackaging(query?: { search?: string; status?: string }) {
    return this.http.get<PackagingRecord[]>(`${this.base}/packaging`, {
      params: this.buildParams(query),
    });
  }

  getPackaging(id: string) {
    return this.http.get<PackagingRecord>(`${this.base}/packaging/${id}`);
  }

  createPackaging(payload: PackagingPayload) {
    return this.http.post<PackagingRecord>(`${this.base}/packaging`, payload);
  }

  updatePackaging(id: string, payload: UpdatePackagingPayload) {
    return this.http.put<PackagingRecord>(`${this.base}/packaging/${id}`, payload);
  }

  finalizePackaging(id: string, payload?: FinalizePackagingPayload) {
    return this.http.patch<PackagingRecord>(`${this.base}/packaging/${id}/finalize`, payload ?? {});
  }

  deletePackaging(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/packaging/${id}`);
  }
}
