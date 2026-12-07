import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, of } from 'rxjs';
import type { StockOptionProduct } from '../interface/others';
import type { CatalogItemRecord } from '../interface/sales';
import { SalesApiService } from './sales-api.service';
import { SessionService } from './session.service';
import type {
  AddPurchaseToStockPayload,
  DebitNotePayload,
  DebitNoteRecord,
  DebitNoteStatus,
  PurchaseInvoicePayload,
  PurchaseInvoiceRecord,
  PurchaseOrderPayload,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  PurchasePaymentPayload,
  PurchaseReturnPayload,
  PurchaseReturnQcStatus,
  PurchaseReturnRecord,
  PurchaseReturnRefundPayload,
  PurchaseReturnReplacementPayload,
  PurchaseReturnStatus,
  PurchaseStockTransferResult,
  VendorDetailResponse,
  VendorPayload,
  VendorRecord,
} from '../interface/purchase';

export function purchaseError(error: unknown): string {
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
export class PurchaseApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/purchase';
  private readonly salesApi = inject(SalesApiService);
  private readonly session = inject(SessionService);

  // Catalog suggestions are optional; Purchase documents and manual lines work without them.
  listOptionalCatalog() {
    return this.session.can('sales:read')
      ? this.salesApi.listCatalog().pipe(catchError(() => of<CatalogItemRecord[]>([])))
      : of<CatalogItemRecord[]>([]);
  }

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

  // ── Stock Options (Purchase-scoped) ────────────────────────────────────────

  listStockOptions() {
    return this.http.get<StockOptionProduct[]>(`${this.base}/invoices/stock-options`);
  }

  // ── Vendors ────────────────────────────────────────────────────────────────

  listVendors(query?: { search?: string; status?: string }) {
    return this.http.get<VendorRecord[]>(`${this.base}/vendors`, {
      params: this.buildParams(query),
    });
  }

  getVendorDetail(id: string) {
    return this.http.get<VendorDetailResponse>(`${this.base}/vendors/${id}`);
  }

  createVendor(payload: VendorPayload) {
    return this.http.post<VendorRecord>(`${this.base}/vendors`, payload);
  }

  updateVendor(id: string, payload: Partial<VendorPayload>) {
    return this.http.put<VendorRecord>(`${this.base}/vendors/${id}`, payload);
  }

  deleteVendor(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/vendors/${id}`);
  }

  // ── Purchase Orders ────────────────────────────────────────────────────────

  listPurchaseOrders(query?: { search?: string; status?: string; vendorId?: string }) {
    return this.http.get<PurchaseOrderRecord[]>(`${this.base}/orders`, {
      params: this.buildParams(query),
    });
  }

  getPurchaseOrder(id: string) {
    return this.http.get<PurchaseOrderRecord>(`${this.base}/orders/${id}`);
  }

  createPurchaseOrder(payload: PurchaseOrderPayload) {
    return this.http.post<PurchaseOrderRecord>(`${this.base}/orders`, payload);
  }

  updatePurchaseOrder(id: string, payload: Partial<PurchaseOrderPayload>) {
    return this.http.put<PurchaseOrderRecord>(`${this.base}/orders/${id}`, payload);
  }

  updatePurchaseOrderStatus(id: string, status: PurchaseOrderStatus) {
    return this.http.patch<PurchaseOrderRecord>(`${this.base}/orders/${id}/status`, { status });
  }

  addPurchaseOrderToStock(id: string, payload: AddPurchaseToStockPayload) {
    return this.http.post<{ order: PurchaseOrderRecord; transfers: PurchaseStockTransferResult[] }>(
      `${this.base}/orders/${id}/add-to-stock`,
      payload,
    );
  }

  deletePurchaseOrder(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/orders/${id}`);
  }

  // ── Purchase Invoices ──────────────────────────────────────────────────────

  listPurchaseInvoices(query?: { search?: string; status?: string; vendorId?: string }) {
    return this.http.get<PurchaseInvoiceRecord[]>(`${this.base}/invoices`, {
      params: this.buildParams(query),
    });
  }

  getPurchaseInvoice(id: string) {
    return this.http.get<PurchaseInvoiceRecord>(`${this.base}/invoices/${id}`);
  }

  createPurchaseInvoice(payload: PurchaseInvoicePayload) {
    return this.http.post<PurchaseInvoiceRecord>(`${this.base}/invoices`, payload);
  }

  updatePurchaseInvoice(id: string, payload: Partial<PurchaseInvoicePayload>) {
    return this.http.put<PurchaseInvoiceRecord>(`${this.base}/invoices/${id}`, payload);
  }

  recordPurchasePayment(id: string, payload: PurchasePaymentPayload) {
    return this.http.post<PurchaseInvoiceRecord>(`${this.base}/invoices/${id}/payments`, payload);
  }

  addPurchaseInvoiceToStock(id: string, payload: AddPurchaseToStockPayload) {
    return this.http.post<{ invoice: PurchaseInvoiceRecord; transfers: PurchaseStockTransferResult[] }>(
      `${this.base}/invoices/${id}/add-to-stock`,
      payload,
    );
  }

  updatePurchaseInvoiceStatus(id: string, status: 'unpaid' | 'cancelled') {
    return this.http.patch<PurchaseInvoiceRecord>(`${this.base}/invoices/${id}/status`, { status });
  }

  uploadPurchaseInvoiceAttachment(id: string, file: File) {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<PurchaseInvoiceRecord>(`${this.base}/invoices/${id}/attachments`, form);
  }

  deletePurchaseInvoiceAttachment(id: string, attachmentId: string) {
    return this.http.delete<PurchaseInvoiceRecord>(
      `${this.base}/invoices/${id}/attachments/${attachmentId}`,
    );
  }

  attachmentDownloadUrl(id: string, attachmentId: string, inline = false): string {
    const base = `${this.base}/invoices/${id}/attachments/${attachmentId}/download`;
    return inline ? `${base}?inline=1` : base;
  }

  deletePurchaseInvoice(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/invoices/${id}`);
  }

  // ── Purchase Returns ───────────────────────────────────────────────────────

  listPurchaseReturns(query?: { search?: string; status?: string; vendorId?: string }) {
    return this.http.get<PurchaseReturnRecord[]>(`${this.base}/returns`, {
      params: this.buildParams(query),
    });
  }

  getPurchaseReturn(id: string) {
    return this.http.get<PurchaseReturnRecord>(`${this.base}/returns/${id}`);
  }

  createPurchaseReturn(payload: PurchaseReturnPayload) {
    return this.http.post<PurchaseReturnRecord>(`${this.base}/returns`, payload);
  }

  updatePurchaseReturn(id: string, payload: Partial<PurchaseReturnPayload>) {
    return this.http.put<PurchaseReturnRecord>(`${this.base}/returns/${id}`, payload);
  }

  updatePurchaseReturnStatus(
    id: string,
    payload: { status?: PurchaseReturnStatus; qcStatus?: PurchaseReturnQcStatus; notes?: string },
  ) {
    return this.http.patch<PurchaseReturnRecord>(`${this.base}/returns/${id}/status`, payload);
  }

  recordPurchaseReturnRefund(id: string, payload: PurchaseReturnRefundPayload) {
    return this.http.post<PurchaseReturnRecord>(`${this.base}/returns/${id}/refund`, payload);
  }

  recordPurchaseReturnReplacement(id: string, payload: PurchaseReturnReplacementPayload) {
    return this.http.post<PurchaseReturnRecord>(`${this.base}/returns/${id}/replacement`, payload);
  }

  addPurchaseReturnReplacementToStock(id: string, payload: AddPurchaseToStockPayload) {
    return this.http.post<{ purchaseReturn: PurchaseReturnRecord; transfers: PurchaseStockTransferResult[] }>(
      `${this.base}/returns/${id}/replacement/add-to-stock`,
      payload,
    );
  }

  deletePurchaseReturn(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/returns/${id}`);
  }

  // ── Debit Notes ────────────────────────────────────────────────────────────

  listDebitNotes(query?: { search?: string; status?: string; vendorId?: string }) {
    return this.http.get<DebitNoteRecord[]>(`${this.base}/debit-notes`, {
      params: this.buildParams(query),
    });
  }

  getDebitNote(id: string) {
    return this.http.get<DebitNoteRecord>(`${this.base}/debit-notes/${id}`);
  }

  createDebitNote(payload: DebitNotePayload) {
    return this.http.post<DebitNoteRecord>(`${this.base}/debit-notes`, payload);
  }

  updateDebitNote(id: string, payload: Partial<DebitNotePayload>) {
    return this.http.put<DebitNoteRecord>(`${this.base}/debit-notes/${id}`, payload);
  }

  issueAndApplyDebitNote(id: string) {
    return this.http.post<DebitNoteRecord>(`${this.base}/debit-notes/${id}/apply`, {});
  }

  updateDebitNoteStatus(id: string, status: DebitNoteStatus) {
    return this.http.patch<DebitNoteRecord>(`${this.base}/debit-notes/${id}/status`, { status });
  }

  deleteDebitNote(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/debit-notes/${id}`);
  }
}
