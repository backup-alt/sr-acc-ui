import {
  addDemoBatchItems,
  buildDemo60BarrelItems,
  hydrateDemoStocks,
  refreshStockView,
  type RawDemoStock,
} from './demo-stock-model';
import { SR_RESINS_PRODUCT_MASTER, SR_RESINS_STOCK_SHEET_DATE } from './demo-sr-resins-products.data';
import type { StockBatchRecord, StockItemRecord } from '../interface/others';
import type {
  DebitNoteRecord,
  PurchaseInvoiceRecord,
  PurchaseOrderRecord,
  PurchaseReturnRecord,
  VendorRecord,
  VendorSnapshot,
} from '../interface/purchase';
import { computeGstPreview, resolveStateName, round2 } from '../utils/gst';

function isoDaysOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function buildVendorSnapshot(v: VendorRecord): VendorSnapshot {
  const bill = [v.billingAddress.line1, v.billingAddress.city, v.billingAddress.state, v.billingAddress.pincode]
    .filter(Boolean)
    .join(', ');
  const ware = [
    v.warehouseAddress.line1,
    v.warehouseAddress.city,
    v.warehouseAddress.state,
    v.warehouseAddress.pincode,
  ]
    .filter(Boolean)
    .join(', ');
  return {
    vendorCode: v.vendorCode,
    name: v.name,
    companyName: v.companyName || v.name,
    gstin: v.gstin || '',
    phone: v.phone || '',
    email: v.email || '',
    state: v.billingAddress.state,
    stateCode: v.billingAddress.stateCode,
    billingAddressText: bill,
    warehouseAddressText: ware || bill,
  };
}

export function createPurchaseAndStocksSeed() {
  const vendors: VendorRecord[] = [
    {
      _id: 'vend001',
      vendorCode: 'VEND-0001',
      name: 'Manali Petrochemicals',
      companyName: 'Manali Petrochemicals & Intermediates Ltd',
      vendorType: 'raw_material',
      contactPerson: 'Senthil Nathan',
      phone: '9840112233',
      altPhone: '044-25941100',
      email: 'sales@manalipetro.in',
      gstin: '33AAACM4455K1Z2',
      pan: 'AAACM4455K',
      gstTreatment: 'registered',
      billingAddress: {
        line1: 'Ponneri High Road, Manali',
        line2: '',
        city: 'Chennai',
        state: 'Tamil Nadu',
        stateCode: '33',
        pincode: '600068',
      },
      warehouseAddress: {
        line1: 'Ponneri High Road, Manali',
        line2: '',
        city: 'Chennai',
        state: 'Tamil Nadu',
        stateCode: '33',
        pincode: '600068',
      },
      creditLimit: 3_000_000,
      paymentTermsDays: 30,
      openingBalance: 0,
      bankName: 'State Bank of India',
      bankAccountNumber: '30291827364',
      bankIfsc: 'SBIN0004321',
      notes: 'Primary intra-state epoxy & solvent supplier',
      status: 'active',
      totalBilled: 0,
      totalPaid: 0,
      totalDebited: 0,
      outstandingPayable: 0,
      creditUtilizationPercent: 0,
      openOrdersCount: 0,
    },
    {
      _id: 'vend002',
      vendorCode: 'VEND-0002',
      name: 'Ankleshwar Resins & Solvents',
      companyName: 'Ankleshwar Chemical Supplies Pvt Ltd',
      vendorType: 'raw_material',
      contactPerson: 'Harshad Patel',
      phone: '9825011223',
      altPhone: '',
      email: 'dispatch@ankleshwarchem.in',
      gstin: '24AABCA9988L1Z6',
      pan: 'AABCA9988L',
      gstTreatment: 'registered',
      billingAddress: {
        line1: 'GIDC Industrial Estate, Plot 412',
        line2: '',
        city: 'Ankleshwar',
        state: 'Gujarat',
        stateCode: '24',
        pincode: '393002',
      },
      warehouseAddress: {
        line1: 'GIDC Industrial Estate, Plot 412',
        line2: '',
        city: 'Ankleshwar',
        state: 'Gujarat',
        stateCode: '24',
        pincode: '393002',
      },
      creditLimit: 2_500_000,
      paymentTermsDays: 45,
      openingBalance: 0,
      bankName: 'HDFC Bank',
      bankAccountNumber: '502000441122',
      bankIfsc: 'HDFC0001122',
      notes: 'Inter-state IGST supply — Bisphenol-A & Xylene',
      status: 'active',
      totalBilled: 0,
      totalPaid: 0,
      totalDebited: 0,
      outstandingPayable: 0,
      creditUtilizationPercent: 0,
      openOrdersCount: 1,
    },
    {
      _id: 'vend003',
      vendorCode: 'VEND-0003',
      name: 'Kovai Steel Drums',
      companyName: 'Kovai Packaging & Drums LLP',
      vendorType: 'packaging',
      contactPerson: 'Muthuvel R',
      phone: '9842233445',
      altPhone: '',
      email: 'orders@kovaidrums.in',
      gstin: '33AACKD5566M1Z8',
      pan: 'AACKD5566M',
      gstTreatment: 'registered',
      billingAddress: {
        line1: 'SIDCO Industrial Estate, Kurichi',
        line2: '',
        city: 'Coimbatore',
        state: 'Tamil Nadu',
        stateCode: '33',
        pincode: '641021',
      },
      warehouseAddress: {
        line1: 'SIDCO Industrial Estate, Kurichi',
        line2: '',
        city: 'Coimbatore',
        state: 'Tamil Nadu',
        stateCode: '33',
        pincode: '641021',
      },
      creditLimit: 800_000,
      paymentTermsDays: 21,
      openingBalance: 0,
      bankName: 'ICICI Bank',
      bankAccountNumber: '009905001234',
      bankIfsc: 'ICIC0000099',
      notes: '200L tight-head & open-top steel drums',
      status: 'active',
      totalBilled: 0,
      totalPaid: 0,
      totalDebited: 0,
      outstandingPayable: 0,
      creditUtilizationPercent: 0,
      openOrdersCount: 0,
    },
  ];

  const snapManali = buildVendorSnapshot(vendors[0]);
  const snapAnkleshwar = buildVendorSnapshot(vendors[1]);
  const snapKovai = buildVendorSnapshot(vendors[2]);

  const poChemCalc = computeGstPreview(
    [
      {
        sku: 'RM-ECH-101',
        itemName: 'Epichlorohydrin (ECH) Drum Grade',
        description: 'Min purity 99.5%',
        hsnCode: '29103000',
        unit: 'kg',
        quantity: 4000,
        unitPrice: 142,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    '33',
    3500,
    0,
  );

  const poGujCalc = computeGstPreview(
    [
      {
        sku: 'RM-BPA-200',
        itemName: 'Bisphenol-A (Polycarbonate Grade Flakes)',
        description: '25kg bags',
        hsnCode: '29072300',
        unit: 'kg',
        quantity: 5000,
        unitPrice: 158,
        discountPercent: 2,
        gstRate: 18,
      },
      {
        sku: 'RM-XYL-01',
        itemName: 'Mixed Xylene Industrial Solvent',
        description: 'Tanker / Drum lot',
        hsnCode: '29024400',
        unit: 'kg',
        quantity: 2000,
        unitPrice: 92,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    '24',
    14500,
    0,
  );

  const poDrumsCalc = computeGstPreview(
    [
      {
        sku: 'PKG-DRUM-200',
        itemName: '200L Epoxy-Lined Steel Drum',
        description: 'Open-top UN certified drum',
        hsnCode: '73101010',
        unit: 'Drums',
        quantity: 80,
        unitPrice: 1180,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    '33',
    1800,
    0,
  );

  const purchaseOrders: PurchaseOrderRecord[] = [
    {
      _id: 'po001',
      orderNumber: 'PO-2026-0001',
      vendorId: 'vend001',
      vendorSnapshot: snapManali,
      vendorQuoteRef: 'MPL/QT/2026/089',
      orderDate: isoDaysOffset(-15),
      expectedDeliveryDate: isoDaysOffset(-10),
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      priority: 'high',
      status: 'invoiced',
      items: poChemCalc.items.map((i) => ({ ...i, receivedQty: i.quantity, invoicedQty: i.quantity })),
      totals: poChemCalc.totals,
      paymentTermsDays: 30,
      deliveryTerms: 'FOR Chennai Plant',
      notes: 'Delivered against batch COA',
    },
    {
      _id: 'po002',
      orderNumber: 'PO-2026-0002',
      vendorId: 'vend002',
      vendorSnapshot: snapAnkleshwar,
      vendorQuoteRef: 'ACS/26/412',
      orderDate: isoDaysOffset(-10),
      expectedDeliveryDate: isoDaysOffset(2),
      placeOfSupply: 'Gujarat',
      placeOfSupplyCode: '24',
      priority: 'urgent',
      status: 'ordered',
      items: [
        { ...poGujCalc.items[0], receivedQty: 5000, invoicedQty: 5000 },
        { ...poGujCalc.items[1], receivedQty: 0, invoicedQty: 0 },
      ],
      totals: poGujCalc.totals,
      paymentTermsDays: 45,
      deliveryTerms: 'Road Freight to Chennai Plant',
      notes: 'Inter-state IGST supply order from vendor',
    },
    {
      _id: 'po003',
      orderNumber: 'PO-2026-0003',
      vendorId: 'vend003',
      vendorSnapshot: snapKovai,
      vendorQuoteRef: 'KSD/QT/26-118',
      orderDate: isoDaysOffset(-6),
      expectedDeliveryDate: isoDaysOffset(-1),
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      priority: 'normal',
      status: 'received',
      items: poDrumsCalc.items.map((i) => ({ ...i, receivedQty: i.quantity, invoicedQty: 0 })),
      totals: poDrumsCalc.totals,
      paymentTermsDays: 21,
      deliveryTerms: 'Delivered at Cuddalore unit',
      notes: 'Goods received; ready to convert to purchase invoice',
    },
  ];

  const invGujCalc = computeGstPreview(
    [
      {
        sku: 'RM-BPA-200',
        itemName: 'Bisphenol-A (Polycarbonate Grade Flakes)',
        description: 'Lot #BPA-091',
        hsnCode: '29072300',
        unit: 'kg',
        quantity: 5000,
        unitPrice: 158,
        discountPercent: 2,
        gstRate: 18,
      },
    ],
    '24',
    14500,
    0,
  );

  const invDrumsCalc = computeGstPreview(
    [
      {
        sku: 'PKG-DRUM-200',
        itemName: '200L Epoxy-Lined Steel Drum',
        description: 'Delivered to packing bay',
        hsnCode: '73101010',
        unit: 'Drums',
        quantity: 120,
        unitPrice: 1180,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    '33',
    2400,
    0,
  );

  const prGujCalc = computeGstPreview(
    [
      {
        sku: 'RM-BPA-200',
        itemName: 'Bisphenol-A (Polycarbonate Grade Flakes)',
        description: '10 x 25kg bags rejected',
        hsnCode: '29072300',
        unit: 'kg',
        quantity: 250,
        unitPrice: 158,
        discountPercent: 2,
        gstRate: 18,
      },
    ],
    '24',
    0,
    0,
  );

  const prDrumsCalc = computeGstPreview(
    [
      {
        sku: 'PKG-DRUM-200',
        itemName: '200L Epoxy-Lined Steel Drum',
        description: 'Dented open-top drums held in quarantine',
        hsnCode: '73101010',
        unit: 'Drums',
        quantity: 5,
        unitPrice: 1180,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    '33',
    0,
    0,
  );

  const dnDrumsCalc = computeGstPreview(
    [
      {
        sku: 'PKG-DRUM-200',
        itemName: '200L Epoxy-Lined Steel Drum',
        description: 'Rate difference @ INR 40 across 120 drums',
        hsnCode: '73101010',
        unit: 'Drums',
        quantity: 120,
        unitPrice: 40,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    '33',
    0,
    0,
  );

  const gujPaid = 400_000;
  const gujDebited = prGujCalc.totals.grandTotal;
  const gujBalance = round2(invGujCalc.totals.grandTotal - gujPaid - gujDebited);

  const purchaseInvoices: PurchaseInvoiceRecord[] = [
    {
      _id: 'pinv001',
      invoiceNumber: 'PI-2026-0001',
      vendorInvoiceNumber: 'MPL/INV/26-771',
      purchaseOrderId: 'po001',
      purchaseOrderNumber: 'PO-2026-0001',
      vendorId: 'vend001',
      vendorSnapshot: snapManali,
      invoiceDate: isoDaysOffset(-12),
      dueDate: isoDaysOffset(18),
      paymentTermsDays: 30,
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      items: poChemCalc.items,
      totals: poChemCalc.totals,
      ewayBillNumber: '331500991122',
      amountPaid: poChemCalc.totals.grandTotal,
      debitedAmount: 0,
      balanceDue: 0,
      payments: [
        {
          paymentDate: isoDaysOffset(-4),
          amount: poChemCalc.totals.grandTotal,
          mode: 'neft',
          referenceNumber: 'SBIN202611290044',
          notes: 'Full payment cleared',
          recordedBy: 'Administrator',
        },
      ],
      status: 'paid',
      notes: 'Intra-state TN vendor bill',
    },
    {
      _id: 'pinv002',
      invoiceNumber: 'PI-2026-0002',
      vendorInvoiceNumber: 'ACS/GST/26-904',
      purchaseOrderId: 'po002',
      purchaseOrderNumber: 'PO-2026-0002',
      vendorId: 'vend002',
      vendorSnapshot: snapAnkleshwar,
      invoiceDate: isoDaysOffset(-7),
      dueDate: isoDaysOffset(38),
      paymentTermsDays: 45,
      placeOfSupply: resolveStateName('24'),
      placeOfSupplyCode: '24',
      items: invGujCalc.items,
      totals: invGujCalc.totals,
      ewayBillNumber: '241500881234',
      amountPaid: gujPaid,
      debitedAmount: gujDebited,
      balanceDue: gujBalance,
      payments: [
        {
          paymentDate: isoDaysOffset(-2),
          amount: gujPaid,
          mode: 'rtgs',
          referenceNumber: 'HDFC202612010018',
          notes: 'Advance tranche settled',
          recordedBy: 'Administrator',
        },
      ],
      status: 'partially_paid',
      notes: 'Part-paid raw material invoice',
    },
    {
      _id: 'pinv003',
      invoiceNumber: 'PI-2026-0003',
      vendorInvoiceNumber: 'KSD/26-214',
      purchaseOrderNumber: '',
      vendorId: 'vend003',
      vendorSnapshot: snapKovai,
      invoiceDate: isoDaysOffset(-35),
      dueDate: isoDaysOffset(-14),
      paymentTermsDays: 21,
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      items: invDrumsCalc.items,
      totals: invDrumsCalc.totals,
      ewayBillNumber: '331480009911',
      amountPaid: 0,
      debitedAmount: 0,
      balanceDue: invDrumsCalc.totals.grandTotal,
      payments: [],
      status: 'overdue',
      notes: 'Overdue packaging bill',
    },
  ];

  const purchaseReturns: PurchaseReturnRecord[] = [
    {
      _id: 'pr001',
      returnNumber: 'PR-2026-0001',
      purchaseInvoiceId: 'pinv002',
      purchaseInvoiceNumber: 'PI-2026-0002',
      vendorId: 'vend002',
      vendorSnapshot: snapAnkleshwar,
      returnDate: isoDaysOffset(-3),
      placeOfSupply: resolveStateName('24'),
      placeOfSupplyCode: '24',
      reason: 'damaged_on_arrival',
      reasonDetails: '10 bags torn with moisture ingress in truck #GJ16Z4410',
      qcStatus: 'approved_return',
      status: 'debited',
      items: prGujCalc.items.map((i) => ({ ...i, batchNumber: 'BPA-091', condition: 'damaged' })),
      totals: prGujCalc.totals,
      debitNoteId: 'dn001',
      debitNoteNumber: 'DN-2026-0001',
      notes: 'Debit note raised for damaged material',
    },
    {
      _id: 'pr002',
      returnNumber: 'PR-2026-0002',
      purchaseInvoiceId: 'pinv003',
      purchaseInvoiceNumber: 'PI-2026-0003',
      vendorId: 'vend003',
      vendorSnapshot: snapKovai,
      returnDate: isoDaysOffset(-1),
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      reason: 'damaged_on_arrival',
      reasonDetails: '5 drums dented with inner epoxy flaking on seam',
      qcStatus: 'pending',
      status: 'initiated',
      items: prDrumsCalc.items.map((i) => ({ ...i, batchNumber: 'KSD-D88', condition: 'damaged' })),
      totals: prDrumsCalc.totals,
      debitNoteNumber: '',
      notes: 'Awaiting QC inspection before dispatch and debit note',
    },
  ];

  const debitNotes: DebitNoteRecord[] = [
    {
      _id: 'dn001',
      debitNoteNumber: 'DN-2026-0001',
      purchaseInvoiceId: 'pinv002',
      purchaseInvoiceNumber: 'PI-2026-0002',
      purchaseReturnId: 'pr001',
      purchaseReturnNumber: 'PR-2026-0001',
      vendorId: 'vend002',
      vendorSnapshot: snapAnkleshwar,
      debitNoteDate: isoDaysOffset(-2),
      placeOfSupply: resolveStateName('24'),
      placeOfSupplyCode: '24',
      reason: 'purchase_return',
      reasonDetails: 'Debit note against 250 kg rejected Bisphenol-A bags',
      items: prGujCalc.items,
      totals: prGujCalc.totals,
      status: 'applied',
      appliedAmount: gujDebited,
      notes: 'Auto-applied against ACS/GST/26-904 balance',
    },
    {
      _id: 'dn002',
      debitNoteNumber: 'DN-2026-0002',
      purchaseInvoiceId: 'pinv003',
      purchaseInvoiceNumber: 'PI-2026-0003',
      purchaseReturnNumber: '',
      vendorId: 'vend003',
      vendorSnapshot: snapKovai,
      debitNoteDate: isoDaysOffset(0),
      placeOfSupply: 'Tamil Nadu',
      placeOfSupplyCode: '33',
      reason: 'rate_difference',
      reasonDetails: 'Agreed INR 40/drum volume rebate not reflected on KSD/26-214',
      items: dnDrumsCalc.items,
      totals: dnDrumsCalc.totals,
      status: 'draft',
      appliedAmount: 0,
      notes: 'Draft rate-difference debit note ready to issue & apply',
    },
  ];

  const rawStocks: RawDemoStock[] = [
    {
      _id: 'stk001',
      sku: 'RM-ECH-101',
      itemName: 'Epichlorohydrin (ECH) Drum Grade',
      itemType: 'raw_material',
      category: 'Epoxy Monomer',
      hsnCode: '29103000',
      unit: 'kg',
      currentQty: 3850,
      reorderLevel: 1200,
      unitCost: 142,
      location: 'Raw Material Tank Yard A',
      batchNumber: 'ECH-2611',
      supplierName: 'Manali Petrochemicals',
      lastPurchaseDate: isoDaysOffset(-12),
      status: 'in_stock',
      stockValue: round2(3850 * 142),
      notes: 'Primary intra-state epoxy reactant; COA verified',
    },
    {
      _id: 'stk002',
      sku: 'RM-BPA-200',
      itemName: 'Bisphenol-A (Polycarbonate Grade Flakes)',
      itemType: 'raw_material',
      category: 'Epoxy Feedstock',
      hsnCode: '29072300',
      unit: 'kg',
      currentQty: 4750,
      reorderLevel: 1500,
      unitCost: 158,
      location: 'Warehouse Bay B-02',
      batchNumber: 'BPA-091',
      supplierName: 'Ankleshwar Resins & Solvents',
      lastPurchaseDate: isoDaysOffset(-7),
      status: 'in_stock',
      stockValue: round2(4750 * 158),
      notes: '25kg HDPE bags; 250kg returned under PR-2026-0001',
    },
    {
      _id: 'stk003',
      sku: 'RM-XYL-01',
      itemName: 'Mixed Xylene Industrial Solvent',
      itemType: 'raw_material',
      category: 'Solvent',
      hsnCode: '29024400',
      unit: 'kg',
      currentQty: 420,
      reorderLevel: 600,
      unitCost: 92,
      location: 'Solvent Bunded Store S-1',
      batchNumber: 'XYL-2604',
      supplierName: 'Ankleshwar Resins & Solvents',
      lastPurchaseDate: isoDaysOffset(-18),
      status: 'low_stock',
      stockValue: round2(420 * 92),
      notes: 'Low stock alert — open PO-2026-0002 awaiting delivery',
    },
    {
      _id: 'stk004',
      sku: 'RM-DETA-05',
      itemName: 'Diethylenetriamine (DETA) Curing Base',
      itemType: 'raw_material',
      category: 'Amine Hardener Base',
      hsnCode: '29212990',
      unit: 'kg',
      currentQty: 0,
      reorderLevel: 300,
      unitCost: 265,
      location: 'Hazmat Bay H-01',
      batchNumber: 'DETA-2510',
      supplierName: 'Manali Petrochemicals',
      lastPurchaseDate: isoDaysOffset(-45),
      status: 'out_of_stock',
      stockValue: 0,
      notes: 'Out of stock — replenish before next hardener batch',
    },
    {
      _id: 'stk005',
      sku: 'PKG-DRUM-200',
      itemName: '200L Epoxy-Lined Steel Drum',
      itemType: 'packaging',
      category: 'Steel Drums',
      hsnCode: '73101010',
      unit: 'Drums',
      currentQty: 195,
      reorderLevel: 60,
      unitCost: 1180,
      location: 'Packing Yard P-04',
      batchNumber: 'KSD-D88',
      supplierName: 'Kovai Steel Drums',
      lastPurchaseDate: isoDaysOffset(-6),
      status: 'in_stock',
      stockValue: round2(195 * 1180),
      notes: 'Includes recent 80-drum receipt under PO-2026-0003',
    },
    {
      _id: 'stk006',
      sku: 'CON-FILTER-25',
      itemName: '25-Micron PP Filter Bags',
      itemType: 'consumable',
      category: 'Plant Consumables',
      hsnCode: '59114000',
      unit: 'Pcs',
      currentQty: 85,
      reorderLevel: 100,
      unitCost: 145,
      location: 'Maintenance Store M-02',
      batchNumber: 'FLT-112',
      supplierName: 'Kovai Steel Drums',
      lastPurchaseDate: isoDaysOffset(-22),
      status: 'low_stock',
      stockValue: round2(85 * 145),
      notes: 'Used in final resin filtration skid',
    },
    {
      _id: 'stk007',
      sku: 'SR-EP-128',
      itemName: 'Epoxy Resin SR-128 (Liquid Grade)',
      itemType: 'finished_good',
      category: 'Epoxy Resin',
      hsnCode: '39073010',
      unit: 'kg',
      currentQty: 2400,
      reorderLevel: 500,
      unitCost: 222,
      location: 'Finished Goods Bay FG-1',
      batchNumber: 'FG-2601',
      supplierName: 'In-House Production (SR Resins)',
      lastPurchaseDate: isoDaysOffset(-4),
      status: 'in_stock',
      stockValue: round2(2400 * 222),
      notes: 'Standard EEW 185-192 batch tested',
    },
    {
      _id: 'stk008',
      sku: 'SR-HD-651',
      itemName: 'Polyamide Hardener SR-651',
      itemType: 'finished_good',
      category: 'Hardener',
      hsnCode: '39089090',
      unit: 'kg',
      currentQty: 180,
      reorderLevel: 250,
      unitCost: 265,
      location: 'Finished Goods Bay FG-2',
      batchNumber: 'FG-2604',
      supplierName: 'In-House Production (SR Resins)',
      lastPurchaseDate: isoDaysOffset(-9),
      status: 'low_stock',
      stockValue: round2(180 * 265),
      notes: 'Below safety threshold — schedule Reactor 2 batch',
    },
  ];

  const baseStocks: StockItemRecord[] = hydrateDemoStocks(rawStocks);
  const existingSkus = new Set(baseStocks.map((s) => s.sku));
  const extraStocks: StockItemRecord[] = [];
  let extraIdx = 9;
  for (const seed of SR_RESINS_PRODUCT_MASTER) {
    if (existingSkus.has(seed.productCode)) continue;
    existingSkus.add(seed.productCode);
    const prodId = `stk${String(extraIdx).padStart(3, '0')}`;
    extraIdx += 1;
    const batches: StockBatchRecord[] = seed.batches.map((sb, bIdx) => {
      const batchId = `batch-${prodId}-${bIdx + 1}`;
      return {
        _id: batchId,
        sku: sb.sku.toUpperCase(),
        expiryDate: isoDaysOffset(sb.expiryDaysOffset),
        purchasePrice: round2(sb.purchasePrice),
        quantity: round2(sb.quantity),
        packSize: sb.packSize,
        supplierName: 'SR Resins Daily Stock',
        receivedDate: SR_RESINS_STOCK_SHEET_DATE.toISOString(),
        sourceType: 'initial_master',
        sourceId: 'DAILY-STOCK-26-08-2026',
        sourceNumber: '26.08.2026',
        qrCode: `SRB:${batchId}`,
        qrPath: `/qr/${batchId}`,
        qrPrintCount: 0,
        notes: sb.notes,
        expiryStatus: 'no_expiry',
        daysToExpiry: null,
        batchValue: 0,
      };
    });
    const currentQty = round2(batches.reduce((s, b) => s + b.quantity, 0));
    const totalVal = batches.reduce((s, b) => s + b.quantity * b.purchasePrice, 0);
    const unitCost = currentQty > 0 ? round2(totalVal / currentQty) : 0;
    const prod = refreshStockView({
      _id: prodId,
      sku: seed.productCode,
      itemName: seed.itemName,
      itemType: seed.itemType,
      category: seed.category,
      hsnCode: seed.hsnCode,
      unit: seed.unit,
      currentQty,
      reorderLevel: seed.reorderLevel,
      expiryAlertDays: seed.expiryAlertDays,
      unitCost,
      location: seed.location,
      batchNumber: batches[batches.length - 1]?.sku ?? '',
      supplierName: 'SR Resins Daily Stock',
      lastPurchaseDate: SR_RESINS_STOCK_SHEET_DATE.toISOString(),
      notes: seed.notes,
      batches,
      batchCount: batches.length,
      status: 'out_of_stock',
      stockValue: 0,
      lowStockAlert: false,
      expiredBatchCount: 0,
      expiringSoonBatchCount: 0,
    });
    extraStocks.push(prod);

    if (prod.sku === 'PKG-BARREL-210' && prod.batches.length > 0) {
      addDemoBatchItems(
        buildDemo60BarrelItems({
          productId: prod._id,
          batchId: prod.batches[0]._id,
          materialName: prod.itemName,
          productSku: prod.batches[0].sku,
          recordedDate: SR_RESINS_STOCK_SHEET_DATE.toISOString(),
        }),
      );
    }
  }
  const allStocks = [...baseStocks, ...extraStocks];

  // Expand vendors to 22
  const extraVendorNames = [
    'Chennai Petrochem Supply Corp',
    'GIDC Glycols & Monomers',
    'Bharuch Anhydrides Pvt Ltd',
    'Hazira Solvents & Aromatics',
    'Dahej Specialty Intermediates',
    'Navsari Catalyst & Peroxides',
    'Vadodara Pigments & Fillers',
    'Panoli Packaging Containers',
    'Thane Epoxy Feedstocks',
    'Vizag Polymer Traders',
    'Haldia Petro Organics',
    'Mangalore Industrial Solvents',
    'Tiruppur Blow Moulded Cans',
    'Hosur Industrial Filaments',
    'Ranipet Chemical Logistics',
    'Gummidipoondi Drum Reconditioners',
    'Cuddalore Fine Additives',
    'Mettur Chlor-Alkali Chemicals',
    'Kochi Aromatic Chemicals',
  ];
  const cities = [
    { city: 'Chennai', state: 'Tamil Nadu', code: '33', pin: '600058' },
    { city: 'Coimbatore', state: 'Tamil Nadu', code: '33', pin: '641021' },
    { city: 'Ankleshwar', state: 'Gujarat', code: '24', pin: '393002' },
    { city: 'Pune', state: 'Maharashtra', code: '27', pin: '411026' },
    { city: 'Bengaluru', state: 'Karnataka', code: '29', pin: '560099' },
    { city: 'Hyderabad', state: 'Telangana', code: '36', pin: '500072' },
  ];
  const contactNames = ['R. Karthikeyan', 'M. Senthil Kumar', 'S. Pradeep Raj', 'K. Vigneshwaran', 'P. Muruganandam'];

  extraVendorNames.forEach((name, idx) => {
    const num = idx + 4;
    const loc = cities[num % cities.length];
    vendors.push({
      _id: `vend${String(num).padStart(3, '0')}`,
      vendorCode: `VEND-${String(num).padStart(4, '0')}`,
      name,
      companyName: name,
      vendorType: num % 4 === 0 ? 'packaging' : 'raw_material',
      contactPerson: contactNames[num % contactNames.length],
      phone: `9841${String(200000 + num * 173).slice(0, 6)}`,
      altPhone: '',
      email: `sales${num}@sr-vendor-demo.example`,
      gstin: `${loc.code}AADCV${String(2000 + num)}K1Z${num % 9}`,
      pan: `AADCV${String(2000 + num)}K`,
      gstTreatment: 'registered',
      billingAddress: {
        line1: `Unit ${20 + num}, Chemical Zone`,
        line2: '',
        city: loc.city,
        state: loc.state,
        stateCode: loc.code,
        pincode: loc.pin,
      },
      warehouseAddress: {
        line1: `Dispatch Gate ${num}, Chemical Zone`,
        line2: '',
        city: loc.city,
        state: loc.state,
        stateCode: loc.code,
        pincode: loc.pin,
      },
      creditLimit: 750_000 + (num % 4) * 250_000,
      paymentTermsDays: 30,
      openingBalance: (num % 3) * 12_000,
      bankName: 'HDFC Bank Industrial Branch',
      bankAccountNumber: `502000${String(100000 + num)}`,
      bankIfsc: 'HDFC0001204',
      notes: 'Approved raw material / packaging vendor',
      status: 'active',
      totalBilled: 0,
      totalPaid: 0,
      totalDebited: 0,
      outstandingPayable: 0,
      creditUtilizationPercent: 0,
      openOrdersCount: 0,
    });
  });

  // Expand Purchase Orders (4..26), Purchase Invoices (4..26), Purchase Returns (3..16), Debit Notes (3..16)
  const rmStocks = allStocks.filter((s) => s.itemType === 'raw_material' || s.itemType === 'packaging');
  const poStatuses: PurchaseOrderRecord['status'][] = ['ordered', 'partially_received', 'received', 'invoiced', 'closed'];
  for (let i = 4; i <= 26; i++) {
    const v = vendors[(i - 1) % vendors.length];
    const rm = rmStocks[(i - 1) % rmStocks.length];
    const vsnap = buildVendorSnapshot(v);
    const posCode = v.billingAddress.stateCode || '33';
    const qty = rm.unit === 'Drums' ? 80 + i * 5 : 1000 + i * 100;
    const calc = computeGstPreview(
      [
        {
          sku: rm.sku,
          itemName: rm.itemName,
          description: rm.category,
          hsnCode: rm.hsnCode || '29103000',
          unit: rm.unit || 'kg',
          quantity: qty,
          unitPrice: rm.unitCost > 0 ? rm.unitCost : 140,
          discountPercent: 0,
          gstRate: 18,
        },
      ],
      posCode,
      1200,
      0,
    );
    const status = poStatuses[i % poStatuses.length];
    const poId = `po${String(i).padStart(3, '0')}`;
    const poNum = `PO-2026-${String(i).padStart(4, '0')}`;
    const po: PurchaseOrderRecord = {
      _id: poId,
      orderNumber: poNum,
      vendorId: v._id,
      vendorSnapshot: vsnap,
      vendorQuoteRef: `VQ-2026-${100 + i}`,
      orderDate: isoDaysOffset(-40 + i),
      expectedDeliveryDate: isoDaysOffset(-25 + i),
      placeOfSupply: resolveStateName(posCode),
      placeOfSupplyCode: posCode,
      priority: i % 6 === 0 ? 'urgent' : 'normal',
      status,
      items: calc.items.map((it) => ({
        ...it,
        receivedQty: status === 'ordered' ? 0 : qty,
        invoicedQty: status === 'invoiced' || status === 'closed' ? qty : 0,
        stockedQty: status === 'ordered' ? 0 : qty,
      })),
      totals: calc.totals,
      paymentTermsDays: 30,
      deliveryTerms: 'FOR Factory Stores, Chennai',
      notes: 'Seeded purchase order',
    };
    purchaseOrders.push(po);

    const modeCycle = i % 4;
    const piStatus: PurchaseInvoiceRecord['status'] =
      modeCycle === 0 ? 'paid' : modeCycle === 1 ? 'partially_paid' : modeCycle === 2 ? 'unpaid' : 'overdue';
    const grandTotal = po.totals.grandTotal;
    const amountPaid = piStatus === 'paid' ? grandTotal : piStatus === 'partially_paid' ? Math.round(grandTotal * 0.4) : 0;
    const balanceDue = round2(grandTotal - amountPaid);
    const piId = `pinv${String(i).padStart(3, '0')}`;
    const piNum = `PI-2026-${String(i).padStart(4, '0')}`;
    const pi: PurchaseInvoiceRecord = {
      _id: piId,
      invoiceNumber: piNum,
      vendorInvoiceNumber: `SUP/2026/${String(i).padStart(4, '0')}`,
      purchaseOrderId: po._id,
      purchaseOrderNumber: po.orderNumber,
      vendorId: po.vendorId,
      vendorSnapshot: po.vendorSnapshot,
      invoiceDate: piStatus === 'overdue' ? isoDaysOffset(-50 + i) : isoDaysOffset(-22 + i),
      dueDate: piStatus === 'overdue' ? isoDaysOffset(-20 + i) : isoDaysOffset(8 + i),
      paymentTermsDays: 30,
      placeOfSupply: po.placeOfSupply,
      placeOfSupplyCode: po.placeOfSupplyCode,
      ewayBillNumber: '',
      items: po.items.map((it) => ({ ...it, stockedQty: it.quantity })),
      totals: po.totals,
      amountPaid,
      debitedAmount: 0,
      balanceDue,
      payments:
        amountPaid > 0
          ? [
              {
                paymentDate: isoDaysOffset(-14 + i),
                amount: amountPaid,
                mode: 'neft',
                referenceNumber: `NEFT-OUT-2026-${i}`,
                notes: 'Vendor settlement',
                recordedBy: 'Accounts Payable',
              },
            ]
          : [],
      status: piStatus,
      notes: 'Seeded supplier purchase invoice',
    };
    purchaseInvoices.push(pi);
  }

  const prStatuses: PurchaseReturnRecord['status'][] = ['initiated', 'dispatched', 'debited', 'closed'];
  for (let i = 3; i <= 16; i++) {
    const pi = purchaseInvoices[(i - 1) % purchaseInvoices.length];
    const baseLine = pi.items[0];
    const retQty = Math.max(10, Math.round(baseLine.quantity * 0.08));
    const calc = computeGstPreview(
      [
        {
          sku: baseLine.sku,
          itemName: baseLine.itemName,
          description: baseLine.description || '',
          hsnCode: baseLine.hsnCode,
          unit: baseLine.unit,
          quantity: retQty,
          unitPrice: baseLine.unitPrice,
          discountPercent: 0,
          gstRate: baseLine.gstRate,
        },
      ],
      pi.placeOfSupplyCode,
      0,
      0,
    );
    const prId = `pr${String(i).padStart(3, '0')}`;
    const prNum = `PR-2026-${String(i).padStart(4, '0')}`;
    const dnId = `dn${String(i).padStart(3, '0')}`;
    const dnNum = `DN-2026-${String(i).padStart(4, '0')}`;
    purchaseReturns.push({
      _id: prId,
      returnNumber: prNum,
      purchaseInvoiceId: pi._id,
      purchaseInvoiceNumber: pi.invoiceNumber,
      vendorId: pi.vendorId,
      vendorSnapshot: pi.vendorSnapshot,
      returnDate: isoDaysOffset(-17 + i),
      placeOfSupply: pi.placeOfSupply,
      placeOfSupplyCode: pi.placeOfSupplyCode,
      reason: i % 2 === 0 ? 'quality_off_spec' : 'damaged_on_arrival',
      reasonDetails: 'Moisture / drum leakage on receiving inspection',
      qcStatus: 'approved_return',
      settlementType: 'debit_note',
      status: prStatuses[i % prStatuses.length],
      items: calc.items.map((it) => ({
        ...it,
        batchNumber: `${it.sku}-B1`,
        condition: 'off_spec',
      })),
      totals: calc.totals,
      debitNoteId: dnId,
      debitNoteNumber: dnNum,
      notes: 'Seeded purchase return',
    });
    debitNotes.push({
      _id: dnId,
      debitNoteNumber: dnNum,
      purchaseInvoiceId: pi._id,
      purchaseInvoiceNumber: pi.invoiceNumber,
      purchaseReturnId: prId,
      purchaseReturnNumber: prNum,
      vendorId: pi.vendorId,
      vendorSnapshot: pi.vendorSnapshot,
      debitNoteDate: isoDaysOffset(-15 + i),
      placeOfSupply: pi.placeOfSupply,
      placeOfSupplyCode: pi.placeOfSupplyCode,
      reason: 'purchase_return',
      reasonDetails: `Debit against ${prNum}`,
      items: calc.items,
      totals: calc.totals,
      status: i % 2 === 0 ? 'applied' : 'issued',
      appliedAmount: i % 2 === 0 ? calc.totals.grandTotal : 0,
      notes: 'Seeded debit note',
    });
  }

  return {
    vendors,
    purchaseOrders,
    purchaseInvoices,
    purchaseReturns,
    debitNotes,
    stocks: allStocks,
  };
}
