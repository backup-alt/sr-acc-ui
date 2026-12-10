import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CatalogItemRecord,
  CreditClearanceStatus,
  CreditNoteHistoryResponse,
  CreditNoteRecord,
  CustomerDetailResponse,
  CustomerPayload,
  CustomerRecord,
  CustomerRemarkCategory,
  CustomerRemarkRecord,
  QuotationCreditReviewResponse,
  QuotationRecord,
  SalesInvoiceRecord,
  SalesOrderRecord,
  SalesReturnRecord,
} from '../interface/sales';

export function salesError(error: unknown): string {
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
export class SalesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/sales';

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

  // ── Catalog ────────────────────────────────────────────────────────────────

  listCatalog(search?: string) {
    return this.http.get<CatalogItemRecord[]>(`${this.base}/catalog`, {
      params: this.buildParams({ search }),
    });
  }

  createCatalogItem(payload: Omit<CatalogItemRecord, '_id'>) {
    return this.http.post<CatalogItemRecord>(`${this.base}/catalog`, payload);
  }

  // ── Customers ──────────────────────────────────────────────────────────────

  listCustomers(query?: { search?: string; status?: string }) {
    return this.http.get<CustomerRecord[]>(`${this.base}/customers`, {
      params: this.buildParams(query),
    });
  }

  getCustomerDetail(id: string) {
    return this.http.get<CustomerDetailResponse>(`${this.base}/customers/${id}`);
  }

  createCustomer(payload: CustomerPayload) {
    return this.http.post<CustomerRecord>(`${this.base}/customers`, payload);
  }

  updateCustomer(id: string, payload: Partial<CustomerPayload>) {
    return this.http.put<CustomerRecord>(`${this.base}/customers/${id}`, payload);
  }

  deleteCustomer(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/customers/${id}`);
  }

  reviewCustomerCredit(
    id: string,
    payload: { status: CreditClearanceStatus; remarks?: string },
  ) {
    return this.http.post<CustomerRecord>(`${this.base}/customers/${id}/credit-clearance`, payload);
  }

  addCustomerRemark(
    id: string,
    payload: { remark: string; category?: CustomerRemarkCategory; followUpDate?: string },
  ) {
    return this.http.post<CustomerRemarkRecord>(`${this.base}/customers/${id}/remarks`, payload);
  }

  // ── Quotations ─────────────────────────────────────────────────────────────

  listQuotations(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<QuotationRecord[]>(`${this.base}/quotations`, {
      params: this.buildParams(query),
    });
  }

  getQuotation(id: string) {
    return this.http.get<QuotationRecord>(`${this.base}/quotations/${id}`);
  }

  getQuotationCreditReview(id: string) {
    return this.http.get<QuotationCreditReviewResponse>(`${this.base}/quotations/${id}/credit-review`);
  }

  reviewQuotationCredit(
    id: string,
    payload: { status: CreditClearanceStatus; remarks?: string; expectedVersion?: number },
  ) {
    return this.http.post<QuotationRecord>(`${this.base}/quotations/${id}/credit-clearance`, payload);
  }

  createQuotation(payload: Record<string, unknown>) {
    return this.http.post<QuotationRecord>(`${this.base}/quotations`, payload);
  }

  reviseQuotation(id: string, payload: Record<string, unknown>) {
    return this.http.put<QuotationRecord>(`${this.base}/quotations/${id}/revise`, payload);
  }

  updateQuotationStatus(id: string, expectedVersion: number, status: string, lostReason = '') {
    return this.http.patch<QuotationRecord>(`${this.base}/quotations/${id}/status`, {
      expectedVersion,
      status,
      lostReason,
    });
  }

  convertQuotationToOrder(id: string, payload: Record<string, unknown>) {
    return this.http.post<{ quotation: QuotationRecord; salesOrder: SalesOrderRecord }>(
      `${this.base}/quotations/${id}/convert-to-order`,
      payload,
    );
  }

  deleteQuotation(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/quotations/${id}`);
  }

  // ── Sales Orders ───────────────────────────────────────────────────────────

  listOrders(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<SalesOrderRecord[]>(`${this.base}/orders`, {
      params: this.buildParams(query),
    });
  }

  getOrder(id: string) {
    return this.http.get<SalesOrderRecord>(`${this.base}/orders/${id}`);
  }

  createOrder(payload: Record<string, unknown>) {
    return this.http.post<SalesOrderRecord>(`${this.base}/orders`, payload);
  }

  updateOrder(id: string, payload: Record<string, unknown>) {
    return this.http.put<SalesOrderRecord>(`${this.base}/orders/${id}`, payload);
  }

  updateOrderStatus(id: string, status: string) {
    return this.http.patch<SalesOrderRecord>(`${this.base}/orders/${id}/status`, { status });
  }

  deleteOrder(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/orders/${id}`);
  }

  // ── Sales Invoices ─────────────────────────────────────────────────────────

  listInvoices(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<SalesInvoiceRecord[]>(`${this.base}/invoices`, {
      params: this.buildParams(query),
    });
  }

  getInvoice(id: string) {
    return this.http.get<SalesInvoiceRecord>(`${this.base}/invoices/${id}`);
  }

  createInvoice(payload: Record<string, unknown>) {
    return this.http.post<SalesInvoiceRecord>(`${this.base}/invoices`, payload);
  }

  updateInvoice(id: string, payload: Record<string, unknown>) {
    return this.http.put<SalesInvoiceRecord>(`${this.base}/invoices/${id}`, payload);
  }

  deleteInvoice(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/invoices/${id}`);
  }

  recordInvoicePayment(id: string, payload: Record<string, unknown>) {
    return this.http.post<SalesInvoiceRecord>(`${this.base}/invoices/${id}/payments`, payload);
  }

  updateInvoiceStatutory(id: string, payload: Record<string, unknown>) {
    return this.http.patch<SalesInvoiceRecord>(`${this.base}/invoices/${id}/statutory`, payload);
  }

  updateInvoiceStatus(id: string, status: string) {
    return this.http.patch<SalesInvoiceRecord>(`${this.base}/invoices/${id}/status`, { status });
  }

  // ── Sales Returns ──────────────────────────────────────────────────────────

  listReturns(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<SalesReturnRecord[]>(`${this.base}/returns`, {
      params: this.buildParams(query),
    });
  }

  getReturn(id: string) {
    return this.http.get<SalesReturnRecord>(`${this.base}/returns/${id}`);
  }

  createReturn(payload: Record<string, unknown>) {
    return this.http.post<SalesReturnRecord>(`${this.base}/returns`, payload);
  }

  updateReturn(id: string, payload: Record<string, unknown>) {
    return this.http.put<SalesReturnRecord>(`${this.base}/returns/${id}`, payload);
  }

  updateReturnStatus(id: string, payload: Record<string, unknown>) {
    return this.http.patch<SalesReturnRecord>(`${this.base}/returns/${id}/status`, payload);
  }

  deleteReturn(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/returns/${id}`);
  }

  // ── Credit Notes ───────────────────────────────────────────────────────────

  listCreditNotes(query?: { search?: string; status?: string; customerId?: string }) {
    return this.http.get<CreditNoteRecord[]>(`${this.base}/credit-notes`, {
      params: this.buildParams(query),
    });
  }

  getCreditNote(id: string) {
    return this.http.get<CreditNoteRecord>(`${this.base}/credit-notes/${id}`);
  }

  getCreditNoteHistory(id: string) {
    return this.http.get<CreditNoteHistoryResponse>(`${this.base}/credit-notes/${id}/history`);
  }

  addCreditNoteRemark(
    id: string,
    payload: { remark: string; followUpDate?: string; category?: 'payment_followup' | 'general' },
  ) {
    return this.http.post<CustomerRemarkRecord>(`${this.base}/credit-notes/${id}/remarks`, payload);
  }

  createCreditNote(payload: Record<string, unknown>) {
    return this.http.post<CreditNoteRecord>(`${this.base}/credit-notes`, payload);
  }

  updateCreditNote(id: string, payload: Record<string, unknown>) {
    return this.http.put<CreditNoteRecord>(`${this.base}/credit-notes/${id}`, payload);
  }

  applyCreditNote(id: string) {
    return this.http.post<CreditNoteRecord>(`${this.base}/credit-notes/${id}/apply`, {});
  }

  updateCreditNoteStatus(id: string, status: string) {
    return this.http.patch<CreditNoteRecord>(`${this.base}/credit-notes/${id}/status`, { status });
  }

  deleteCreditNote(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/credit-notes/${id}`);
  }
}
