import type { PaymentMode } from './sales';

export type PaymentDirection = 'in' | 'out';
export type PaymentSourceType = 'sales_invoice' | 'purchase_invoice' | 'standalone';

export interface PaymentLedgerItem {
  id: string;
  paymentNumber: string;
  direction: PaymentDirection;
  sourceType: PaymentSourceType;
  paymentDate: string;
  amount: number;
  mode: PaymentMode;
  referenceNumber: string;
  partyKind: 'customer' | 'vendor' | 'other';
  partyId?: string;
  partyName: string;
  invoiceId?: string;
  invoiceNumber?: string;
  invoiceStatus?: string;
  invoiceTotal?: number;
  invoiceBalanceDue?: number;
  notes: string;
  recordedBy: string;
  deletable: boolean;
}

export interface PaymentLedgerSummary {
  totalIn: number;
  totalOut: number;
  netCashFlow: number;
  countIn: number;
  countOut: number;
  totalCount: number;
}

export interface PaymentLedgerResponse {
  items: PaymentLedgerItem[];
  summary: PaymentLedgerSummary;
}

export interface PaymentOpenInvoiceOption {
  _id: string;
  invoiceNumber: string;
  vendorInvoiceNumber?: string;
  partyId: string;
  partyName: string;
  invoiceDate: string;
  dueDate: string;
  grandTotal: number;
  balanceDue: number;
  status: string;
}

export interface PaymentPartyOption {
  _id: string;
  code: string;
  name: string;
}

export interface PaymentOptionsResponse {
  salesInvoices: PaymentOpenInvoiceOption[];
  purchaseInvoices: PaymentOpenInvoiceOption[];
  customers: PaymentPartyOption[];
  vendors: PaymentPartyOption[];
}

export interface CreatePaymentPayload {
  direction: PaymentDirection;
  paymentDate: string;
  amount: number;
  mode: PaymentMode;
  referenceNumber?: string;
  invoiceId?: string;
  partyId?: string;
  partyName?: string;
  notes?: string;
}
