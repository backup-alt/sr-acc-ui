import type {
  AddressBlock,
  OrderPriority,
  PaymentMode,
  ReturnItemCondition,
  TaxLineItem,
  TaxLineItemInput,
  TaxTotals,
} from './sales';

export type VendorType = 'raw_material' | 'packaging' | 'transporter' | 'service' | 'other';
export type VendorGstTreatment = 'registered' | 'unregistered' | 'composition' | 'import';
export type VendorStatus = 'active' | 'on_hold' | 'inactive';

export interface VendorSnapshot {
  vendorCode: string;
  name: string;
  companyName: string;
  gstin: string;
  phone: string;
  email: string;
  state: string;
  stateCode: string;
  billingAddressText: string;
  warehouseAddressText: string;
}

export interface VendorPayload {
  vendorCode?: string;
  name: string;
  companyName?: string;
  vendorType: VendorType;
  contactPerson?: string;
  phone: string;
  altPhone?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  gstTreatment: VendorGstTreatment;
  billingAddress: AddressBlock;
  warehouseAddress: AddressBlock;
  creditLimit: number;
  paymentTermsDays: number;
  openingBalance: number;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  notes?: string;
  status: VendorStatus;
}

export interface VendorRecord extends VendorPayload {
  _id: string;
  vendorCode: string;
  createdAt?: string;
  updatedAt?: string;
  totalBilled: number;
  totalPaid: number;
  totalDebited: number;
  outstandingPayable: number;
  creditUtilizationPercent: number;
  openOrdersCount: number;
}

export type PurchaseOrderStatus =
  | 'ordered'
  | 'partially_received'
  | 'received'
  | 'invoiced'
  | 'closed'
  | 'cancelled';

export interface PurchaseOrderLineItem extends TaxLineItem {
  receivedQty: number;
  invoicedQty: number;
}

export interface PurchaseOrderPayload {
  vendorId: string;
  vendorQuoteRef?: string;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  priority: OrderPriority;
  items: TaxLineItemInput[];
  freightCharges: number;
  packingCharges: number;
  paymentTermsDays?: number;
  deliveryTerms?: string;
  notes?: string;
  status?: 'ordered' | 'partially_received' | 'received';
}

export interface PurchaseOrderRecord {
  _id: string;
  orderNumber: string;
  vendorId: string;
  vendorSnapshot: VendorSnapshot;
  vendorQuoteRef: string;
  orderDate: string;
  expectedDeliveryDate?: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  priority: OrderPriority;
  status: PurchaseOrderStatus;
  items: PurchaseOrderLineItem[];
  totals: TaxTotals;
  paymentTermsDays: number;
  deliveryTerms: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PurchaseInvoiceStatus = 'unpaid' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';

export interface PurchasePaymentRecord {
  paymentDate: string;
  amount: number;
  mode: PaymentMode;
  referenceNumber: string;
  notes: string;
  recordedBy: string;
}

export interface PurchasePaymentPayload {
  paymentDate: string;
  amount: number;
  mode: PaymentMode;
  referenceNumber?: string;
  notes?: string;
  recordedBy?: string;
}

export interface PurchaseInvoicePayload {
  purchaseOrderId?: string;
  vendorInvoiceNumber?: string;
  vendorId: string;
  invoiceDate: string;
  dueDate?: string | null;
  paymentTermsDays?: number;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  items: TaxLineItemInput[];
  freightCharges: number;
  packingCharges: number;
  ewayBillNumber?: string;
  notes?: string;
  status?: 'unpaid';
}

export interface PurchaseInvoiceRecord {
  _id: string;
  invoiceNumber: string;
  vendorInvoiceNumber: string;
  purchaseOrderId?: string;
  purchaseOrderNumber: string;
  vendorId: string;
  vendorSnapshot: VendorSnapshot;
  invoiceDate: string;
  dueDate: string;
  paymentTermsDays: number;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  items: TaxLineItem[];
  totals: TaxTotals;
  ewayBillNumber: string;
  amountPaid: number;
  debitedAmount: number;
  balanceDue: number;
  payments: PurchasePaymentRecord[];
  status: PurchaseInvoiceStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PurchaseReturnReason =
  | 'damaged_on_arrival'
  | 'quality_off_spec'
  | 'excess_quantity'
  | 'wrong_material'
  | 'short_expiry'
  | 'other';

export type PurchaseReturnQcStatus = 'pending' | 'approved_return' | 'rejected';
export type PurchaseReturnStatus = 'initiated' | 'dispatched' | 'debited' | 'closed' | 'rejected';

export interface PurchaseReturnItemInput extends TaxLineItemInput {
  batchNumber?: string;
  condition: ReturnItemCondition;
}

export interface PurchaseReturnItem extends TaxLineItem {
  batchNumber: string;
  condition: ReturnItemCondition;
}

export interface PurchaseReturnPayload {
  purchaseInvoiceId?: string;
  vendorId: string;
  returnDate: string;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  reason: PurchaseReturnReason;
  reasonDetails?: string;
  qcStatus?: PurchaseReturnQcStatus;
  items: PurchaseReturnItemInput[];
  freightCharges: number;
  packingCharges: number;
  notes?: string;
  status?: 'initiated' | 'dispatched';
}

export interface PurchaseReturnRecord {
  _id: string;
  returnNumber: string;
  purchaseInvoiceId?: string;
  purchaseInvoiceNumber: string;
  vendorId: string;
  vendorSnapshot: VendorSnapshot;
  returnDate: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  reason: PurchaseReturnReason;
  reasonDetails: string;
  qcStatus: PurchaseReturnQcStatus;
  status: PurchaseReturnStatus;
  items: PurchaseReturnItem[];
  totals: TaxTotals;
  debitNoteId?: string;
  debitNoteNumber: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export type DebitNoteReason =
  | 'purchase_return'
  | 'rate_difference'
  | 'quantity_shortage'
  | 'quality_claim'
  | 'post_purchase_discount'
  | 'tax_correction'
  | 'other';

export type DebitNoteStatus = 'draft' | 'issued' | 'applied' | 'cancelled';

export interface DebitNotePayload {
  purchaseInvoiceId?: string;
  purchaseReturnId?: string;
  vendorId: string;
  debitNoteDate: string;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  reason: DebitNoteReason;
  reasonDetails?: string;
  items: TaxLineItemInput[];
  freightCharges: number;
  packingCharges: number;
  notes?: string;
  status: 'draft' | 'issued';
}

export interface DebitNoteRecord {
  _id: string;
  debitNoteNumber: string;
  purchaseInvoiceId?: string;
  purchaseInvoiceNumber: string;
  purchaseReturnId?: string;
  purchaseReturnNumber: string;
  vendorId: string;
  vendorSnapshot: VendorSnapshot;
  debitNoteDate: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  reason: DebitNoteReason;
  reasonDetails: string;
  items: TaxLineItem[];
  totals: TaxTotals;
  status: DebitNoteStatus;
  appliedAmount: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VendorDetailResponse {
  vendor: VendorRecord;
  orders: PurchaseOrderRecord[];
  invoices: PurchaseInvoiceRecord[];
  returns: PurchaseReturnRecord[];
  debitNotes: DebitNoteRecord[];
}
