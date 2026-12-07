import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CreatePaymentPayload,
  PaymentLedgerItem,
  PaymentLedgerResponse,
  PaymentOptionsResponse,
} from '../interface/payments';

@Injectable({ providedIn: 'root' })
export class PaymentsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/payments';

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

  listPayments(query?: {
    direction?: string;
    sourceType?: string;
    mode?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    return this.http.get<PaymentLedgerResponse>(this.base, {
      params: this.buildParams(query),
    });
  }

  getPaymentOptions() {
    return this.http.get<PaymentOptionsResponse>(`${this.base}/options`);
  }

  createPayment(payload: CreatePaymentPayload) {
    return this.http.post<PaymentLedgerItem>(this.base, payload);
  }

  deletePayment(id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.base}/${id}`);
  }
}
