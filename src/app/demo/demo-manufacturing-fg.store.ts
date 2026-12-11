import type {
  BillOfMaterialRecord,
  MaterialIssueRecord,
  ProductionOrderRecord,
  ProductionReceiptRecord,
  WastageScrapRecord,
  WorkInProgressRecord,
} from '../interface/manufacturing';
import type {
  FinishedGoodsStockItem,
  PackagingRecord,
  ProductCatalogueItem,
  ProductCostingRecord,
  QualityControlRecord,
} from '../interface/finished-goods';

export interface ManufacturingFgDemoStore {
  boms: BillOfMaterialRecord[];
  orders: ProductionOrderRecord[];
  issues: MaterialIssueRecord[];
  wips: WorkInProgressRecord[];
  receipts: ProductionReceiptRecord[];
  scraps: WastageScrapRecord[];
  catalogue: ProductCatalogueItem[];
  stocks: FinishedGoodsStockItem[];
  qcs: QualityControlRecord[];
  costings: ProductCostingRecord[];
  packagings: PackagingRecord[];
}

export const mfgFgStore: ManufacturingFgDemoStore = {
  boms: [
    {
      _id: 'bom-1',
      bomCode: 'BOM-0001',
      version: 1,
      productSku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      productCategory: 'Alkyd Resin',
      outputQty: 1000,
      outputUnit: 'kg',
      status: 'active',
      components: [
        { materialCode: 'RM-PA', materialName: 'Phthalic Anhydride', qtyPerBatch: 380, unit: 'kg', unitCost: 112, tolerancePct: 2, notes: 'Grade A' },
        { materialCode: 'RM-SO', materialName: 'Refined Soya Oil', qtyPerBatch: 520, unit: 'kg', unitCost: 98, tolerancePct: 1.5, notes: '' },
        { materialCode: 'RM-GLY', materialName: 'Glycerine', qtyPerBatch: 140, unit: 'kg', unitCost: 85, tolerancePct: 2, notes: '' },
      ],
      standardMaterialCost: 105420,
      notes: 'Standard 1 MT kettle formulation',
      createdAt: '2026-12-01T09:00:00.000Z',
    },
  ],
  orders: [
    {
      _id: 'mfg-po-1',
      orderNumber: 'MFG-PO-0001',
      bomId: 'bom-1',
      bomCode: 'BOM-0001',
      bomVersion: 1,
      productSku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      targetQty: 1000,
      unit: 'kg',
      scheduledStartDate: '2026-12-08',
      scheduledEndDate: '2026-12-10',
      actualStartDate: '2026-12-08',
      kettleOrLine: '12 MT Kettle - K1',
      supervisorName: 'Arun Kumar',
      status: 'in_progress',
      issuedMaterialCost: 105420,
      completedQty: 980,
      scrapQty: 18,
      notes: 'Priority customer batch',
      createdAt: '2026-12-08T08:00:00.000Z',
    },
  ],
  issues: [
    {
      _id: 'iss-1',
      issueNumber: 'ISS-0001',
      productionOrderId: 'mfg-po-1',
      productionOrderNumber: 'MFG-PO-0001',
      issueDate: '2026-12-08',
      issuedBy: 'Stores Executive',
      status: 'issued',
      lines: [
        { materialCode: 'RM-PA', materialName: 'Phthalic Anhydride', plannedQty: 380, issuedQty: 380, unit: 'kg', unitCost: 112, lineCost: 42560, batchLot: 'PA-2612', notes: '' },
        { materialCode: 'RM-SO', materialName: 'Refined Soya Oil', plannedQty: 520, issuedQty: 520, unit: 'kg', unitCost: 98, lineCost: 50960, batchLot: 'SO-2612', notes: '' },
        { materialCode: 'RM-GLY', materialName: 'Glycerine', plannedQty: 140, issuedQty: 140, unit: 'kg', unitCost: 85, lineCost: 11900, batchLot: 'GL-2612', notes: '' },
      ],
      totalIssueCost: 105420,
      notes: 'Full kettle charge dispatched',
      createdAt: '2026-12-08T08:30:00.000Z',
    },
  ],
  wips: [
    {
      _id: 'wip-1',
      wipNumber: 'WIP-0001',
      productionOrderId: 'mfg-po-1',
      productionOrderNumber: 'MFG-PO-0001',
      stageName: 'Heating & Esterification',
      stageSequence: 2,
      status: 'completed',
      completionPct: 100,
      consumedMaterials: [
        { materialCode: 'RM-PA', materialName: 'Phthalic Anhydride', issuedQty: 380, consumedQty: 380, unit: 'kg' },
        { materialCode: 'RM-SO', materialName: 'Refined Soya Oil', issuedQty: 520, consumedQty: 520, unit: 'kg' },
      ],
      plannedHours: 8,
      actualHours: 7.5,
      operatorName: 'Ramesh V',
      startedAt: '2026-12-08',
      completedAt: '2026-12-09',
      notes: 'Acid value reached 7.8 mg KOH/g',
      createdAt: '2026-12-08T10:00:00.000Z',
    },
  ],
  receipts: [
    {
      _id: 'rcp-1',
      receiptNumber: 'RCP-0001',
      productionOrderId: 'mfg-po-1',
      productionOrderNumber: 'MFG-PO-0001',
      productId: 'fg-cat-1',
      productSku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      batchNumber: 'ALK-2612-01',
      producedQty: 980,
      unit: 'kg',
      receiptDate: '2026-12-09',
      receivedBy: 'Arun Kumar',
      qcInspectionId: 'qc-1',
      qcNumber: 'QC-0001',
      handoffStatus: 'qc_released',
      notes: 'Transferred from K1 to QC bay',
      createdAt: '2026-12-09T14:00:00.000Z',
    },
  ],
  scraps: [
    {
      _id: 'scr-1',
      scrapNumber: 'SCR-0001',
      productionOrderId: 'mfg-po-1',
      productionOrderNumber: 'MFG-PO-0001',
      productionReceiptId: 'rcp-1',
      materialOrProductCode: 'RM-SO',
      materialOrProductName: 'Refined Soya Oil',
      scrapQty: 18,
      unit: 'kg',
      reason: 'process_loss',
      disposition: 'disposed',
      unitCost: 98,
      scrapCost: 1764,
      recoveryValue: 0,
      netLossCost: 1764,
      recordedBy: 'Arun Kumar',
      recordedDate: '2026-12-09',
      notes: 'Filter cake & kettle heel loss',
      createdAt: '2026-12-09T14:15:00.000Z',
    },
  ],
  catalogue: [
    {
      _id: 'fg-cat-1',
      sku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      category: 'Alkyd Resin',
      gradeCode: 'ALK-70',
      specifications: 'Viscosity 45-55s B4 @ 30°C, Acid Value < 10',
      unit: 'kg',
      standardPrice: 235,
      packagingSpec: '200kg MS Drum',
      status: 'active',
      notes: 'Industrial decorative coating resin',
      createdAt: '2026-12-01T08:00:00.000Z',
    },
    {
      _id: 'fg-cat-2',
      sku: 'FG-EPX-55',
      productName: 'Epoxy Ester 55%',
      category: 'Epoxy Resin',
      gradeCode: 'EPX-55',
      specifications: 'Gardner Color < 5, Solids 55±1%',
      unit: 'kg',
      standardPrice: 310,
      packagingSpec: '50kg HDPE Carboy',
      status: 'active',
      notes: 'Protective primer grade',
      createdAt: '2026-12-02T08:00:00.000Z',
    },
  ],
  stocks: [
    {
      _id: 'fg-stk-1',
      productId: 'fg-cat-1',
      sku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      unit: 'kg',
      pendingQcQty: 0,
      availableQty: 160,
      packedQty: 800,
      rejectedQty: 20,
      reorderLevel: 200,
      unitCost: 121.34,
      location: 'FG Bay A-1',
      status: 'low_stock',
      batches: [
        {
          _id: 'fg-bat-1',
          batchNumber: 'ALK-2612-01',
          receiptId: 'rcp-1',
          receiptNumber: 'RCP-0001',
          productionOrderNumber: 'MFG-PO-0001',
          qcStatus: 'released',
          pendingQcQty: 0,
          availableQty: 160,
          packedQty: 800,
          rejectedQty: 20,
          unitCost: 121.34,
          receivedDate: '2026-12-09',
        },
      ],
      movements: [
        { _id: 'mov-1', type: 'receipt_pending_qc', qty: 980, batchNumber: 'ALK-2612-01', referenceNumber: 'RCP-0001', notes: 'From Manufacturing Receipt', recordedBy: 'Arun Kumar', recordedAt: '2026-12-09T14:00:00.000Z' },
        { _id: 'mov-2', type: 'qc_release', qty: 960, batchNumber: 'ALK-2612-01', referenceNumber: 'QC-0001', notes: 'Released by QA', recordedBy: 'Priya Nair', recordedAt: '2026-12-09T15:30:00.000Z' },
        { _id: 'mov-3', type: 'packaging_allocation', qty: 800, batchNumber: 'ALK-2612-01', referenceNumber: 'PKG-0001', notes: 'Packed into 4 drums', recordedBy: 'Stores Executive', recordedAt: '2026-12-09T17:00:00.000Z' },
      ],
    },
  ],
  qcs: [
    {
      _id: 'qc-1',
      qcNumber: 'QC-0001',
      productionOrderId: 'mfg-po-1',
      productionOrderNumber: 'MFG-PO-0001',
      productionReceiptId: 'rcp-1',
      productionReceiptNumber: 'RCP-0001',
      productId: 'fg-cat-1',
      sku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      batchNumber: 'ALK-2612-01',
      unit: 'kg',
      inspectedQty: 980,
      approvedQty: 960,
      rejectedQty: 20,
      checklist: [
        { parameter: 'Acid Value (mg KOH/g)', specification: '< 10', actualResult: '7.8', passed: true },
        { parameter: 'Viscosity B4 @ 30°C', specification: '45 - 55 sec', actualResult: '49 sec', passed: true },
      ],
      status: 'passed',
      releaseStatus: 'released',
      inspectorName: 'Priya Nair',
      inspectionDate: '2026-12-09',
      releasedAt: '2026-12-09T15:30:00.000Z',
      releasedBy: 'Priya Nair',
      remarks: 'Bottom 20 kg sludge rejected; 960 kg cleared',
    },
  ],
  packagings: [
    {
      _id: 'pkg-1',
      packagingNumber: 'PKG-0001',
      productId: 'fg-cat-1',
      sku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      batchNumber: 'ALK-2612-01',
      qcInspectionId: 'qc-1',
      qcNumber: 'QC-0001',
      containerType: '200kg MS Drum',
      packSpec: 'Epoxy lined blue MS drum + tamper seal',
      unitsPerPack: 200,
      packCount: 4,
      totalPackedQty: 800,
      dispatchReadyUnits: 4,
      packagingOverheadPerUnit: 4.5,
      totalPackagingOverhead: 3600,
      packedBy: 'Stores Executive',
      packedDate: '2026-12-09',
      status: 'dispatch_ready',
      notes: 'Stenciled and palletized',
    },
  ],
  costings: [
    {
      _id: 'cst-1',
      costingNumber: 'FG-CST-0001',
      productionOrderId: 'mfg-po-1',
      productionOrderNumber: 'MFG-PO-0001',
      productionReceiptId: 'rcp-1',
      productionReceiptNumber: 'RCP-0001',
      productId: 'fg-cat-1',
      sku: 'FG-ALK-70',
      productName: 'Alkyd Resin 70% Solids',
      batchNumber: 'ALK-2612-01',
      unit: 'kg',
      grossProducedQty: 980,
      wastageScrapQty: 18,
      qcRejectedQty: 20,
      netApprovedQty: 960,
      materialCost: 105420,
      wastageCost: 1764,
      laborAndProcessingCost: 7500,
      packagingOverhead: 3600,
      totalBatchCost: 118284,
      unitCost: 123.21,
      status: 'finalized',
      calculatedAt: '2026-12-09T17:30:00.000Z',
      notes: 'Verified batch costing with scrap & drum overhead',
    },
  ],
};

function isoDateDaysOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoStampDaysOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

(function expandMfgFgStore(): void {
  const staff = ['J. Arun Pandi', 'V. Navin', 'A. Vikram', 'R. Karthikeyan', 'M. Senthil Kumar', 'S. Pradeep Raj'];
  const fgCatalogData = [
    ['FG-PR-001', 'Polyester Resin 001 (General Purpose)', 'Polyester Resin', 'GP-001', 178],
    ['FG-PR-002', 'Polyester Resin 002 (High Reactivity)', 'Polyester Resin', 'HR-002', 184],
    ['FG-PR-PC', 'Polyester Resin PC (Pultrusion)', 'Polyester Resin', 'PC-100', 192],
    ['FG-ISO-200', 'Isophthalic Resin ISO-200', 'Isophthalic Resin', 'ISO-200', 228],
    ['FG-MHC-4041', 'Manhole Cover Resin 004/4041', 'Specialty Resin', 'MHC-4041', 196],
    ['FG-ECO-002', 'Polyester Resin ECO-002', 'Polyester Resin', 'ECO-002', 172],
    ['FG-CR-2021', 'Colourless Casting Resin 2021', 'Colourless Resin', 'CR-2021', 235],
    ['FG-GC-GP', 'GP Gelcoat Resin', 'Gelcoat Resin', 'GC-GP', 240],
    ['FG-GC-CLR', 'Colourless Gelcoat Resin', 'Gelcoat Resin', 'GC-CLR', 248],
    ['FG-THX-50', 'Thixo Resin THX-50', 'Specialty Resin', 'THX-50', 214],
    ['FG-VE-811', 'Vinyl Ester Resin VE-811', 'Vinyl Ester Resin', 'VE-811', 310],
    ['FG-FR-600', 'Fire Retardant Resin FR-600', 'Specialty Resin', 'FR-600', 295],
    ['FG-SMC-900', 'SMC Moulding Resin SMC-900', 'Polyester Resin', 'SMC-900', 208],
    ['FG-FLX-110', 'Flexible Blending Resin FLX-110', 'Specialty Resin', 'FLX-110', 222],
    ['FG-MAR-305', 'Marine Laminating Resin MAR-305', 'Isophthalic Resin', 'MAR-305', 252],
    ['FG-CHM-410', 'Chemical Resistant Resin CHM-410', 'Vinyl Ester Resin', 'CHM-410', 325],
    ['FG-WD-102', 'Wood Coating Polyester WD-102', 'Polyester Resin', 'WD-102', 218],
    ['FG-EP-128', 'Epoxy Resin SR-128', 'Epoxy Resin', 'SR-128', 265],
    ['FG-HD-651', 'Polyamide Hardener SR-651', 'Hardener', 'SR-651', 285],
    ['FG-PF-90', 'Phenolic Novolac Resin PF-90', 'Phenolic Resin', 'PF-90', 242],
    ['FG-AC-55', 'Thermoplastic Acrylic Resin AC-55', 'Acrylic Resin', 'AC-55', 258],
    ['FG-DMC-720', 'DMC Electrical Grade Resin 720', 'Polyester Resin', 'DMC-720', 212],
    ['FG-PIPE-850', 'Filament Winding Pipe Resin 850', 'Isophthalic Resin', 'PW-850', 238],
  ] as const;

  fgCatalogData.forEach(([sku, productName, category, gradeCode, standardPrice], idx) => {
    const id = `fg-cat-${idx + 3}`;
    mfgFgStore.catalogue.push({
      _id: id,
      sku,
      productName,
      category,
      gradeCode,
      specifications: 'Acid Value 22-26 mg KOH/g, Viscosity 180-220 sec B4',
      unit: 'kg',
      standardPrice,
      packagingSpec: '210 kg Barrel / 35 kg Can',
      status: 'active',
      notes: 'Seeded FG catalogue product',
      createdAt: isoStampDaysOffset(-20 + (idx % 10)),
    });

    const avail = 1200 + (idx % 6) * 450;
    const packed = 420 + (idx % 4) * 210;
    const pend = idx % 5 === 0 ? 350 : 0;
    const batchNo = `FG-B-${725 + (idx % 13)}`;
    mfgFgStore.stocks.push({
      _id: `fg-stk-${idx + 2}`,
      productId: id,
      sku,
      productName,
      unit: 'kg',
      pendingQcQty: pend,
      availableQty: avail,
      packedQty: packed,
      rejectedQty: idx % 8 === 0 ? 25 : 0,
      reorderLevel: 500,
      unitCost: Math.round(standardPrice * 78) / 100,
      location: `FG Bay-${(idx % 3) + 1}`,
      status: pend > 0 && avail < 500 ? 'qc_hold' : avail < 500 ? 'low_stock' : 'in_stock',
      batches: [
        {
          _id: `fg-bat-${idx + 2}`,
          batchNumber: batchNo,
          receiptId: `rcp-${idx + 2}`,
          receiptNumber: `RCP-${String(idx + 2).padStart(4, '0')}`,
          productionOrderNumber: `MFG-PO-${String(idx + 2).padStart(4, '0')}`,
          qcStatus: pend > 0 ? 'pending' : 'released',
          pendingQcQty: pend,
          availableQty: avail,
          packedQty: packed,
          rejectedQty: idx % 8 === 0 ? 25 : 0,
          unitCost: Math.round(standardPrice * 78) / 100,
          receivedDate: isoDateDaysOffset(-18 + (idx % 15)),
        },
      ],
      movements: [
        {
          _id: `mov-seed-${idx + 2}`,
          type: 'qc_release',
          qty: avail,
          batchNumber: batchNo,
          referenceNumber: `QC-${String(idx + 2).padStart(4, '0')}`,
          notes: 'QC approved and released to FG store',
          recordedBy: 'QC Lab',
          recordedAt: isoStampDaysOffset(-16 + (idx % 14)),
        },
      ],
    });
  });

  // Expand BOMs (2..16)
  for (let i = 2; i <= 16; i++) {
    const cat = mfgFgStore.catalogue[(i - 1) % mfgFgStore.catalogue.length];
    const components = [
      { materialCode: 'RM-PHTHALIC-01', materialName: 'Phthalic Anhydride Flakes', qtyPerBatch: 3200, unit: 'kg', unitCost: 112, tolerancePct: 1.5, notes: 'Charge first' },
      { materialCode: 'RM-MALEIC-01', materialName: 'Maleic Anhydride Briquettes', qtyPerBatch: 1850, unit: 'kg', unitCost: 132, tolerancePct: 1.5, notes: 'Core monomer' },
      { materialCode: 'RM-PG-01', materialName: 'Propylene Glycol Industrial', qtyPerBatch: 2950, unit: 'kg', unitCost: 138, tolerancePct: 2.0, notes: 'Glycol excess 3%' },
      { materialCode: 'RM-STYRENE-01', materialName: 'Styrene Monomer (Inhibited)', qtyPerBatch: 4200, unit: 'kg', unitCost: 118, tolerancePct: 1.0, notes: 'Diluter blend' },
    ];
    const stdCost = components.reduce((s, c) => s + c.qtyPerBatch * c.unitCost, 0);
    mfgFgStore.boms.push({
      _id: `bom-${i}`,
      bomCode: `BOM-${String(i).padStart(4, '0')}`,
      version: 1,
      productSku: cat.sku,
      productName: cat.productName,
      productCategory: cat.category,
      outputQty: 11500,
      outputUnit: 'kg',
      status: i === 16 ? 'draft' : 'active',
      components,
      standardMaterialCost: stdCost,
      notes: 'Standard 12 MT reactor batch formulation',
      createdAt: isoStampDaysOffset(-28 + i),
    });
  }

  // Expand Production Orders (2..26), Material Issues (2..26), WIP (2..22), Receipts (2..22), Wastage/Scrap (2..26)
  const poStatuses: ProductionOrderRecord['status'][] = ['planned', 'in_progress', 'completed', 'completed'];
  const scrapReasons: WastageScrapRecord['reason'][] = ['process_loss', 'spillage', 'off_spec', 'contamination', 'equipment_fault'];
  const scrapDispositions: WastageScrapRecord['disposition'][] = ['disposed', 'rework', 'recycled'];
  const wipStages = ['Pre-Heating & Charging', 'Esterification Reaction', 'Vacuum Stripping', 'Styrene Thinning'];

  for (let i = 2; i <= 26; i++) {
    const bom = mfgFgStore.boms[(i - 1) % mfgFgStore.boms.length];
    const status = poStatuses[i % poStatuses.length];
    const targetQty = 11500;
    const completedQty = status === 'completed' ? 11420 : status === 'in_progress' ? 6200 : 0;
    const scrapQty = status === 'completed' ? 80 : 0;
    const poId = `mfg-po-${i}`;
    const poNum = `MFG-PO-${String(i).padStart(4, '0')}`;
    mfgFgStore.orders.push({
      _id: poId,
      orderNumber: poNum,
      bomId: bom._id,
      bomCode: bom.bomCode,
      bomVersion: bom.version,
      productSku: bom.productSku,
      productName: bom.productName,
      targetQty,
      unit: 'kg',
      scheduledStartDate: isoDateDaysOffset(-30 + i),
      scheduledEndDate: isoDateDaysOffset(-28 + i),
      actualStartDate: status === 'planned' ? undefined : isoDateDaysOffset(-30 + i),
      actualEndDate: status === 'completed' ? isoDateDaysOffset(-28 + i) : undefined,
      kettleOrLine: ['R12MT', 'R8MT', 'R5MT'][i % 3],
      supervisorName: staff[i % staff.length],
      status,
      issuedMaterialCost: bom.standardMaterialCost,
      completedQty,
      scrapQty,
      notes: 'Seeded reactor production order',
      createdAt: isoStampDaysOffset(-30 + i),
    });

    const lines = bom.components.map((c) => ({
      materialCode: c.materialCode,
      materialName: c.materialName,
      plannedQty: c.qtyPerBatch,
      issuedQty: c.qtyPerBatch,
      unit: c.unit,
      unitCost: c.unitCost,
      lineCost: Math.round(c.qtyPerBatch * c.unitCost * 100) / 100,
      batchLot: `${c.materialCode}-B1`,
      notes: 'Issued to reactor charging bay',
    }));
    mfgFgStore.issues.push({
      _id: `iss-${i}`,
      issueNumber: `ISS-${String(i).padStart(4, '0')}`,
      productionOrderId: poId,
      productionOrderNumber: poNum,
      issueDate: isoDateDaysOffset(-29 + i),
      issuedBy: staff[(i + 2) % staff.length],
      status: i % 7 === 0 ? 'draft' : 'issued',
      lines,
      totalIssueCost: lines.reduce((s, l) => s + l.lineCost, 0),
      notes: 'Seeded batch material issue',
      createdAt: isoStampDaysOffset(-29 + i),
    });

    if (i <= 22) {
      const wipStatus: WorkInProgressRecord['status'] =
        i % 3 === 0 ? 'completed' : i % 4 === 0 ? 'on_hold' : 'in_progress';
      mfgFgStore.wips.push({
        _id: `wip-${i}`,
        wipNumber: `WIP-${String(i).padStart(4, '0')}`,
        productionOrderId: poId,
        productionOrderNumber: poNum,
        stageName: wipStages[i % wipStages.length],
        stageSequence: (i % 4) + 1,
        status: wipStatus,
        completionPct: wipStatus === 'completed' ? 100 : 40 + (i % 5) * 10,
        consumedMaterials: bom.components.slice(0, 3).map((c) => ({
          materialCode: c.materialCode,
          materialName: c.materialName,
          issuedQty: c.qtyPerBatch,
          consumedQty: wipStatus === 'completed' ? c.qtyPerBatch : Math.round(c.qtyPerBatch * 0.7),
          unit: c.unit,
        })),
        plannedHours: 14,
        actualHours: wipStatus === 'completed' ? 13.5 : 8.5,
        operatorName: staff[i % staff.length],
        startedAt: isoDateDaysOffset(-28 + i),
        completedAt: wipStatus === 'completed' ? isoDateDaysOffset(-27 + i) : undefined,
        notes: 'Seeded reactor WIP log',
        createdAt: isoStampDaysOffset(-28 + i),
      });

      const cat = mfgFgStore.catalogue.find((c) => c.sku === bom.productSku) ?? mfgFgStore.catalogue[0];
      mfgFgStore.receipts.push({
        _id: `rcp-${i}`,
        receiptNumber: `RCP-${String(i).padStart(4, '0')}`,
        productionOrderId: poId,
        productionOrderNumber: poNum,
        productId: cat._id,
        productSku: bom.productSku,
        productName: bom.productName,
        batchNumber: `B-${725 + (i % 13)}`,
        producedQty: 11400 - (i % 5) * 40,
        unit: 'kg',
        receiptDate: isoDateDaysOffset(-26 + i),
        receivedBy: staff[(i + 4) % staff.length],
        qcInspectionId: `qc-${i}`,
        qcNumber: `QC-${String(i).padStart(4, '0')}`,
        handoffStatus: i % 4 === 0 ? 'pending_qc' : 'qc_released',
        notes: 'Transferred from diluter to FG quarantine',
        createdAt: isoStampDaysOffset(-26 + i),
      });
    }

    const sQty = 25 + (i % 6) * 12;
    const uCost = 145;
    const sCost = sQty * uCost;
    const recVal = i % 2 === 0 ? Math.round(sCost * 0.25) : 0;
    mfgFgStore.scraps.push({
      _id: `scr-${i}`,
      scrapNumber: `SCR-${String(i).padStart(4, '0')}`,
      productionOrderId: poId,
      productionOrderNumber: poNum,
      productionReceiptId: i <= 22 ? `rcp-${i}` : undefined,
      materialOrProductCode: bom.productSku,
      materialOrProductName: bom.productName,
      scrapQty: sQty,
      unit: 'kg',
      reason: scrapReasons[i % scrapReasons.length],
      disposition: scrapDispositions[i % scrapDispositions.length],
      unitCost: uCost,
      scrapCost: sCost,
      recoveryValue: recVal,
      netLossCost: sCost - recVal,
      recordedBy: staff[i % staff.length],
      recordedDate: isoDateDaysOffset(-25 + i),
      notes: 'Filter cake / kettle heel residue',
      createdAt: isoStampDaysOffset(-25 + i),
    });
  }

  // Expand QC (2..26), Costings (2..26), Packaging (2..26)
  for (let i = 2; i <= 26; i++) {
    const cat = mfgFgStore.catalogue[(i - 1) % mfgFgStore.catalogue.length];
    const mpo = mfgFgStore.orders[(i - 1) % mfgFgStore.orders.length];
    const rcp = mfgFgStore.receipts[(i - 1) % mfgFgStore.receipts.length];
    const inspectedQty = 11400;
    const qcStatus: QualityControlRecord['status'] = i % 9 === 0 ? 'hold' : i % 11 === 0 ? 'pending' : 'passed';
    const releaseStatus: QualityControlRecord['releaseStatus'] = qcStatus === 'passed' ? 'released' : 'held';
    const qcId = `qc-${i}`;
    const qcNum = `QC-${String(i).padStart(4, '0')}`;
    const batchNo = `FG-B-${725 + (i % 13)}`;
    mfgFgStore.qcs.push({
      _id: qcId,
      qcNumber: qcNum,
      productionOrderId: mpo._id,
      productionOrderNumber: mpo.orderNumber,
      productionReceiptId: rcp._id,
      productionReceiptNumber: rcp.receiptNumber,
      productId: cat._id,
      sku: cat.sku,
      productName: cat.productName,
      batchNumber: batchNo,
      unit: 'kg',
      inspectedQty,
      approvedQty: qcStatus === 'passed' ? inspectedQty : 0,
      rejectedQty: 0,
      checklist: [
        { parameter: 'Clarity & Appearance', specification: 'Clear viscous liquid', actualResult: 'Clear', passed: true },
        { parameter: 'Acid Value (mg KOH/g)', specification: '22 - 26', actualResult: '24.2', passed: true },
        { parameter: 'Viscosity (B4 Ford Cup)', specification: '180 - 200 sec', actualResult: '188 sec', passed: true },
        { parameter: 'Gel Time @ 25°C', specification: '12 - 16 min', actualResult: '14 min 15 sec', passed: qcStatus !== 'hold' },
      ],
      status: qcStatus,
      releaseStatus,
      inspectorName: staff[(i + 1) % staff.length],
      inspectionDate: isoDateDaysOffset(-24 + i),
      releasedAt: qcStatus === 'passed' ? isoStampDaysOffset(-23 + i) : undefined,
      releasedBy: qcStatus === 'passed' ? 'QC Manager' : '',
      remarks: qcStatus === 'passed' ? 'Batch meets COA tolerances' : 'Hold for second viscosity check',
    });

    const gross = 11400;
    const wastage = 75 + (i % 4) * 15;
    const net = gross - wastage;
    const matCost = Math.round(net * (cat.standardPrice * 0.62) * 100) / 100;
    const wastCost = Math.round(wastage * 118 * 100) / 100;
    const labor = 48000 + (i % 5) * 3500;
    const pkgOv = 22500;
    const total = Math.round((matCost + wastCost + labor + pkgOv) * 100) / 100;
    mfgFgStore.costings.push({
      _id: `cst-${i}`,
      costingNumber: `FG-CST-${String(i).padStart(4, '0')}`,
      productionOrderId: mpo._id,
      productionOrderNumber: mpo.orderNumber,
      productionReceiptId: rcp._id,
      productionReceiptNumber: rcp.receiptNumber,
      productId: cat._id,
      sku: cat.sku,
      productName: cat.productName,
      batchNumber: batchNo,
      unit: 'kg',
      grossProducedQty: gross,
      wastageScrapQty: wastage,
      qcRejectedQty: 0,
      netApprovedQty: net,
      materialCost: matCost,
      wastageCost: wastCost,
      laborAndProcessingCost: labor,
      packagingOverhead: pkgOv,
      totalBatchCost: total,
      unitCost: Math.round((total / net) * 100) / 100,
      status: i % 5 === 0 ? 'draft' : 'finalized',
      calculatedAt: isoStampDaysOffset(-22 + i),
      notes: 'Batch costing sheet including reactor fuel & packaging overhead',
    });

    const useBarrel = i % 2 === 0;
    const unitsPerPack = useBarrel ? 210 : 35;
    const packCount = useBarrel ? 12 + (i % 6) * 2 : 30 + (i % 5) * 10;
    const totalPacked = unitsPerPack * packCount;
    const overheadPerUnit = useBarrel ? 1320 : 215;
    mfgFgStore.packagings.push({
      _id: `pkg-${i}`,
      packagingNumber: `PKG-${String(i).padStart(4, '0')}`,
      productId: cat._id,
      sku: cat.sku,
      productName: cat.productName,
      batchNumber: batchNo,
      qcInspectionId: qcId,
      qcNumber: qcNum,
      containerType: useBarrel ? '210 L Barrel' : '35 kg HDPE Can',
      packSpec: useBarrel ? '210 kg net, sealed bung' : '35 kg net, tamper cap',
      unitsPerPack,
      packCount,
      totalPackedQty: totalPacked,
      dispatchReadyUnits: i % 3 === 0 ? packCount : Math.floor(packCount * 0.8),
      packagingOverheadPerUnit: overheadPerUnit,
      totalPackagingOverhead: overheadPerUnit * packCount,
      packedBy: staff[(i + 3) % staff.length],
      packedDate: isoDateDaysOffset(-20 + i),
      status: i % 3 === 0 ? 'dispatch_ready' : 'packed',
      notes: 'Palletized & batch-labelled',
    });
  }
})();
