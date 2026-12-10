import type { SelectOption } from '../shared/ui-select/ui-select.component';

export const HOME_STATE_CODE = '33';
export const HOME_STATE_NAME = 'Tamil Nadu';

export interface GstStateOption {
  code: string;
  name: string;
}

export const INDIAN_GST_STATES: readonly GstStateOption[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const STATE_SELECT_OPTIONS: readonly SelectOption[] = INDIAN_GST_STATES.map((s) => ({
  value: s.code,
  label: `${s.code} — ${s.name}`,
}));

export const PAYMENT_MODE_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'imps', label: 'IMPS' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
];

export type SupplyType = 'intra_state' | 'inter_state';

export interface AddressBlock {
  line1: string;
  line2: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
}

export interface CustomerSnapshot {
  customerCode: string;
  name: string;
  companyName: string;
  gstin: string;
  phone: string;
  email: string;
  state: string;
  stateCode: string;
  billingAddressText: string;
  shippingAddressText: string;
}

export interface TaxLineItemInput {
  catalogItemId?: string;
  sku: string;
  itemName: string;
  description: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  gstRate: number;
}

export interface TaxLineItem extends TaxLineItemInput {
  discountAmount: number;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface TaxTotals {
  supplyType: SupplyType;
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  freightCharges: number;
  packingCharges: number;
  roundOff: number;
  grandTotal: number;
}

// ── Catalog ───────────────────────────────────────────────────────────────────

export interface CatalogItemRecord {
  _id: string;
  sku: string;
  name: string;
  category: string;
  gradeCode: string;
  hsnCode: string;
  unit: string;
  defaultPrice: number;
  gstRate: number;
  description: string;
  isActive: boolean;
}

// ── Customers ─────────────────────────────────────────────────────────────────

export type CustomerType = 'existing' | 'new' | 'distributor' | 'export';
export type GstTreatment = 'registered' | 'unregistered' | 'sez' | 'export';
export type CustomerStatus = 'active' | 'on_hold' | 'inactive';
export type CreditClearanceStatus = 'pending' | 'cleared' | 'rejected';
export type CustomerRemarkCategory = 'payment_followup' | 'credit_clearance' | 'general';

export interface CustomerCreditSummary {
  customerId: string;
  customerName: string;
  customerStatus: string;
  creditLimit: number;
  outstandingBalance: number;
  creditUtilizationPercent: number;
  openInvoicesCount: number;
  overdueInvoicesCount: number;
  overdueAmount: number;
  creditClearanceStatus: CreditClearanceStatus;
  creditClearedBy: string;
  creditClearedAt?: string;
  creditClearanceRemarks: string;
}

export interface CustomerPaymentHistoryItem {
  id: string;
  sourceType: 'sales_invoice' | 'payment_entry';
  paymentNumber: string;
  invoiceId?: string;
  invoiceNumber: string;
  invoiceStatus: string;
  invoiceTotal: number;
  invoiceBalanceDue: number;
  paymentDate: string;
  amount: number;
  mode: string;
  referenceNumber: string;
  notes: string;
  recordedBy: string;
}

export interface CustomerRemarkRecord {
  _id: string;
  customerId: string;
  creditNoteId?: string;
  creditNoteNumber: string;
  quotationId?: string;
  quotationNumber: string;
  category: CustomerRemarkCategory;
  remark: string;
  followUpDate?: string;
  createdBy: string;
  createdByRole: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CustomerActivityLogEntry {
  id: string;
  kind: 'remark' | 'payment';
  timestamp: string;
  title: string;
  subtitle: string;
  category: string;
  remark?: string;
  followUpDate?: string;
  amount?: number;
  mode?: string;
  referenceNumber?: string;
  linkedNumber?: string;
  actor: string;
  actorRole?: string;
}

export interface QuotationCreditReviewResponse {
  quotationId: string;
  quotationNumber: string;
  quotationTotal: number;
  creditClearanceStatus: CreditClearanceStatus;
  creditClearedBy: string;
  creditClearedAt?: string;
  creditClearanceRemarks: string;
  customerSummary: CustomerCreditSummary;
  projectedOutstanding: number;
}

export interface CreditNoteHistoryResponse {
  creditNoteId: string;
  creditNoteNumber: string;
  customerId: string;
  paymentHistory: CustomerPaymentHistoryItem[];
  remarks: CustomerRemarkRecord[];
}

export interface CustomerRecord {
  _id: string;
  customerCode: string;
  name: string;
  companyName: string;
  customerType: CustomerType;
  contactPerson: string;
  phone: string;
  altPhone: string;
  email: string;
  gstin: string;
  pan: string;
  gstTreatment: GstTreatment;
  billingAddress: AddressBlock;
  shippingAddress: AddressBlock;
  creditLimit: number;
  paymentTermsDays: number;
  openingBalance: number;
  salesOwner: string;
  notes: string;
  status: CustomerStatus;
  creditClearanceStatus?: CreditClearanceStatus;
  creditClearedBy?: string;
  creditClearedAt?: string;
  creditClearanceRemarks?: string;
  totalInvoiced?: number;
  totalCollected?: number;
  totalCredited?: number;
  outstandingBalance?: number;
  creditUtilizationPercent?: number;
  openOrdersCount?: number;
  quotationsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerDetailResponse {
  customer: CustomerRecord;
  quotations: QuotationRecord[];
  orders: SalesOrderRecord[];
  invoices: SalesInvoiceRecord[];
  creditNotes: CreditNoteRecord[];
  paymentHistory?: CustomerPaymentHistoryItem[];
  remarks?: CustomerRemarkRecord[];
  activityLog?: CustomerActivityLogEntry[];
  creditSummary?: CustomerCreditSummary;
}

export interface CustomerPayload {
  customerCode?: string;
  name: string;
  companyName: string;
  customerType: CustomerType;
  contactPerson: string;
  phone: string;
  altPhone: string;
  email: string;
  gstin: string;
  pan: string;
  gstTreatment: GstTreatment;
  billingAddress: AddressBlock;
  shippingAddress: AddressBlock;
  creditLimit: number;
  paymentTermsDays: number;
  openingBalance: number;
  salesOwner: string;
  notes: string;
  status: CustomerStatus;
}

// ── Quotations ────────────────────────────────────────────────────────────────

export type QuotationStatus =
  | 'sent'
  | 'revised'
  | 'approved'
  | 'converted'
  | 'lost'
  | 'expired';

export interface QuotationVersionRecord {
  version: number;
  savedAt: string;
  savedBy: string;
  subject: string;
  validUntil?: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  items: TaxLineItem[];
  totals: TaxTotals;
  freightCharges: number;
  packingCharges: number;
  termsAndConditions: string;
  notes: string;
}

export interface QuotationRecord {
  _id: string;
  quotationNumber: string;
  customerId: string;
  customerSnapshot: CustomerSnapshot;
  subject: string;
  enquiryRef: string;
  quotationDate: string;
  validUntil?: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  currentVersion: number;
  isRevised: boolean;
  status: QuotationStatus;
  lostReason: string;
  items: TaxLineItem[];
  totals: TaxTotals;
  termsAndConditions: string;
  notes: string;
  versions: QuotationVersionRecord[];
  convertedSalesOrderId?: string;
  convertedSalesOrderNumber: string;
  creditClearanceStatus?: CreditClearanceStatus;
  creditClearedBy?: string;
  creditClearedAt?: string;
  creditClearanceRemarks?: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Sales Orders ──────────────────────────────────────────────────────────────

export type SalesOrderStatus =
  | 'in_production'
  | 'dispatched'
  | 'invoiced'
  | 'closed'
  | 'cancelled';

export type OrderPriority = 'normal' | 'high' | 'urgent';

export interface SalesOrderLineItem extends TaxLineItem {
  producedQty: number;
  dispatchedQty: number;
  invoicedQty: number;
}

export interface SalesOrderRecord {
  _id: string;
  orderNumber: string;
  quotationId?: string;
  quotationNumber: string;
  quotationVersion?: number;
  customerId: string;
  customerSnapshot: CustomerSnapshot;
  customerPoNumber: string;
  customerPoDate?: string;
  orderDate: string;
  expectedDeliveryDate?: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  priority: OrderPriority;
  status: SalesOrderStatus;
  items: SalesOrderLineItem[];
  totals: TaxTotals;
  paymentTermsDays: number;
  deliveryTerms: string;
  notes: string;
  creditClearanceStatus?: CreditClearanceStatus;
  creditClearedBy?: string;
  creditClearedAt?: string;
  creditClearanceRemarks?: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Work Orders ───────────────────────────────────────────────────────────────

export type WorkOrderType = 'make_to_order' | 'make_to_stock' | 'rework';
export type WorkOrderPriority = 'low' | 'normal' | 'high' | 'urgent';
export type WorkOrderStatus =
  | 'planned'
  | 'released'
  | 'in_progress'
  | 'qc_pending'
  | 'completed'
  | 'on_hold'
  | 'cancelled';
export type QcStatus = 'pending' | 'passed' | 'hold' | 'failed';

export interface WorkOrderItem {
  catalogItemId?: string;
  sku: string;
  itemName: string;
  gradeCode: string;
  unit: string;
  plannedQty: number;
  completedQty: number;
  rejectedQty: number;
  targetSpecs: string;
}

export interface WorkOrderRecord {
  _id: string;
  workOrderNumber: string;
  salesOrderId?: string;
  salesOrderNumber: string;
  customerId?: string;
  customerName: string;
  orderType: WorkOrderType;
  kettleOrLine: string;
  batchNumber: string;
  supervisorName: string;
  plannedStartDate: string;
  plannedEndDate?: string;
  actualStartDate?: string;
  actualEndDate?: string;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  qcStatus: QcStatus;
  items: WorkOrderItem[];
  instructions: string;
  delayReason: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Delivery Challans ─────────────────────────────────────────────────────────

export type ChallanType = 'supply' | 'job_work' | 'sample' | 'returnable';
export type DeliveryChallanStatus =
  | 'draft'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'invoiced'
  | 'cancelled';

export interface DeliveryChallanItem {
  catalogItemId?: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  batchNumber: string;
  packingDetails: string;
  dispatchedQty: number;
  unitPrice: number;
  discountPercent: number;
  gstRate: number;
  lineTotal: number;
}

export interface DeliveryChallanRecord {
  _id: string;
  challanNumber: string;
  salesOrderId?: string;
  salesOrderNumber: string;
  customerId: string;
  customerSnapshot: CustomerSnapshot;
  challanType: ChallanType;
  challanDate: string;
  expectedDeliveryDate?: string;
  deliveredDate?: string;
  transporterName: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone: string;
  lrNumber: string;
  ewayBillNumber: string;
  ewayBillDate?: string;
  totalPackages: number;
  grossWeightKg: number;
  tareWeightKg: number;
  netWeightKg: number;
  status: DeliveryChallanStatus;
  items: DeliveryChallanItem[];
  linkedInvoiceId?: string;
  linkedInvoiceNumber: string;
  deliveryAddress: string;
  receiverName: string;
  remarks: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Sales Invoices ────────────────────────────────────────────────────────────

export type SalesInvoiceStatus =
  | 'unpaid'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export type PaymentMode = 'neft' | 'rtgs' | 'imps' | 'upi' | 'cheque' | 'cash' | 'bank_transfer';

export interface InvoicePaymentRecord {
  paymentDate: string;
  amount: number;
  mode: PaymentMode;
  referenceNumber: string;
  notes: string;
  recordedBy: string;
}

export interface SalesInvoiceRecord {
  _id: string;
  invoiceNumber: string;
  salesOrderId?: string;
  salesOrderNumber: string;
  deliveryChallanIds: string[];
  deliveryChallanNumbers: string[];
  customerId: string;
  customerSnapshot: CustomerSnapshot;
  invoiceDate: string;
  dueDate: string;
  paymentTermsDays: number;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  customerPoNumber: string;
  items: TaxLineItem[];
  totals: TaxTotals;
  irn: string;
  ackNumber: string;
  ackDate?: string;
  ewayBillNumber: string;
  amountPaid: number;
  creditedAmount: number;
  balanceDue: number;
  payments: InvoicePaymentRecord[];
  status: SalesInvoiceStatus;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Sales Returns ─────────────────────────────────────────────────────────────

export type SalesReturnReason =
  | 'damaged_in_transit'
  | 'quality_off_spec'
  | 'excess_quantity'
  | 'wrong_grade'
  | 'customer_cancellation'
  | 'other';

export type ReturnQcStatus = 'pending' | 'approved_restock' | 'rework_required' | 'scrap';
export type SalesReturnStatus = 'draft' | 'received' | 'inspected' | 'credited' | 'closed' | 'rejected';
export type ReturnItemCondition = 'good' | 'damaged' | 'off_spec';

export interface SalesReturnItem extends TaxLineItem {
  batchNumber: string;
  condition: ReturnItemCondition;
}

export interface SalesReturnRecord {
  _id: string;
  returnNumber: string;
  salesInvoiceId?: string;
  salesInvoiceNumber: string;
  deliveryChallanId?: string;
  deliveryChallanNumber: string;
  customerId: string;
  customerSnapshot: CustomerSnapshot;
  returnDate: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  reason: SalesReturnReason;
  reasonDetails: string;
  qcInspectionStatus: ReturnQcStatus;
  status: SalesReturnStatus;
  items: SalesReturnItem[];
  totals: TaxTotals;
  creditNoteId?: string;
  creditNoteNumber: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

// ── Credit Notes ──────────────────────────────────────────────────────────────

export type CreditNoteReason =
  | 'sales_return'
  | 'rate_difference'
  | 'quantity_shortage'
  | 'quality_claim'
  | 'post_sale_discount'
  | 'tax_correction'
  | 'other';

export type CreditNoteStatus = 'draft' | 'issued' | 'applied' | 'cancelled';

export interface CreditNoteRecord {
  _id: string;
  creditNoteNumber: string;
  salesInvoiceId?: string;
  salesInvoiceNumber: string;
  salesReturnId?: string;
  salesReturnNumber: string;
  customerId: string;
  customerSnapshot: CustomerSnapshot;
  creditNoteDate: string;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  reason: CreditNoteReason;
  reasonDetails: string;
  items: TaxLineItem[];
  totals: TaxTotals;
  status: CreditNoteStatus;
  appliedAmount: number;
  irn: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}
