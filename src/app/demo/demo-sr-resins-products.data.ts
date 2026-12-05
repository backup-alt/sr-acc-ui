import type { StockItemType } from '../interface/others';

export interface SrResinsSeedBatch {
  sku: string;
  packSize: string;
  quantity: number;
  purchasePrice: number;
  expiryDaysOffset: number;
  notes: string;
}

export interface SrResinsSeedProduct {
  productCode: string;
  itemName: string;
  itemType: StockItemType;
  category: string;
  hsnCode: string;
  unit: string;
  reorderLevel: number;
  expiryAlertDays: number;
  location: string;
  notes: string;
  batches: SrResinsSeedBatch[];
}

export const SR_RESINS_STOCK_SHEET_DATE = new Date('2026-08-26T00:00:00.000Z');

export const SR_RESINS_PRODUCT_MASTER: readonly SrResinsSeedProduct[] = [
  {
    productCode: 'PRD-PR001',
    itemName: 'Polyester Resin 001',
    itemType: 'finished_good',
    category: 'Polyester Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 2000,
    expiryAlertDays: 30,
    location: 'Main Resin Bay',
    notes: 'Daily Resin Stock (26.08.2026): 35 kg cans (214 cans = 7,490 kg) & 210 kg barrels (8 barrels = 1,680 kg).',
    batches: [
      {
        sku: 'SR-PR001-35KG-2608',
        packSize: '35 kg can',
        quantity: 7490,
        purchasePrice: 165,
        expiryDaysOffset: 150,
        notes: '214 cans x 35 kg',
      },
      {
        sku: 'SR-PR001-210KG-2608',
        packSize: '210 kg barrel',
        quantity: 1680,
        purchasePrice: 160,
        expiryDaysOffset: 165,
        notes: '8 barrels x 210 kg',
      },
    ],
  },
  {
    productCode: 'PRD-PR002',
    itemName: 'Polyester Resin 002',
    itemType: 'finished_good',
    category: 'Polyester Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 1500,
    expiryAlertDays: 30,
    location: 'Main Resin Bay',
    notes: 'Daily Resin Stock (26.08.2026): 35 kg cans (126 cans = 4,410 kg) & 200 kg barrel (0 kg).',
    batches: [
      {
        sku: 'SR-PR002-35KG-2608',
        packSize: '35 kg can',
        quantity: 4410,
        purchasePrice: 168,
        expiryDaysOffset: 140,
        notes: '126 cans x 35 kg',
      },
      {
        sku: 'SR-PR002-200KG-2608',
        packSize: '200 kg barrel',
        quantity: 0,
        purchasePrice: 162,
        expiryDaysOffset: 140,
        notes: '200 kg barrel stock empty on 26.08.2026',
      },
    ],
  },
  {
    productCode: 'PRD-PRPC',
    itemName: 'Polyester Resin PC',
    itemType: 'finished_good',
    category: 'Polyester Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 2000,
    expiryAlertDays: 30,
    location: 'Main Resin Bay',
    notes: 'Daily Resin Stock (26.08.2026): 35 kg (53 cans), 60 kg (43 cans), 220 kg barrel (16 barrels).',
    batches: [
      {
        sku: 'SR-PRPC-35KG-2608',
        packSize: '35 kg can',
        quantity: 1855,
        purchasePrice: 175,
        expiryDaysOffset: 120,
        notes: '53 cans x 35 kg',
      },
      {
        sku: 'SR-PRPC-60KG-2608',
        packSize: '60 kg can',
        quantity: 2580,
        purchasePrice: 172,
        expiryDaysOffset: 135,
        notes: '43 cans x 60 kg',
      },
      {
        sku: 'SR-PRPC-220KG-2608',
        packSize: '220 kg barrel',
        quantity: 3520,
        purchasePrice: 169,
        expiryDaysOffset: 155,
        notes: '16 barrels x 220 kg',
      },
    ],
  },
  {
    productCode: 'PRD-ISO200',
    itemName: 'Isophthalic Resin - 200 KG',
    itemType: 'finished_good',
    category: 'Isophthalic Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 500,
    expiryAlertDays: 30,
    location: 'Specialty Bay',
    notes: 'Daily Resin Stock (26.08.2026): 350 kg available.',
    batches: [
      {
        sku: 'SR-ISO-200KG-2608',
        packSize: '200 kg barrel',
        quantity: 350,
        purchasePrice: 215,
        expiryDaysOffset: 90,
        notes: '200 kg barrel packing',
      },
    ],
  },
  {
    productCode: 'PRD-MHC004',
    itemName: 'Manholecover(004,4041)',
    itemType: 'finished_good',
    category: 'Specialty Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 2500,
    expiryAlertDays: 30,
    location: 'Heavy Barrel Bay',
    notes: 'Daily Resin Stock (26.08.2026): 35 kg cans (43 cans = 1,505 kg) & 210 kg barrels (47 barrels = 9,400 kg).',
    batches: [
      {
        sku: 'SR-MHC-35KG-2608',
        packSize: '35 kg can',
        quantity: 1505,
        purchasePrice: 178,
        expiryDaysOffset: 160,
        notes: '43 cans x 35 kg',
      },
      {
        sku: 'SR-MHC-210KG-2608',
        packSize: '210 kg barrel',
        quantity: 9400,
        purchasePrice: 174,
        expiryDaysOffset: 175,
        notes: '47 barrels x 210 kg',
      },
    ],
  },
  {
    productCode: 'PRD-ECO002',
    itemName: 'Polyester Resin ECO /002',
    itemType: 'finished_good',
    category: 'Polyester Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 800,
    expiryAlertDays: 30,
    location: 'Main Resin Bay',
    notes: 'Daily Resin Stock (26.08.2026): 1,000 kg.',
    batches: [
      {
        sku: 'SR-ECO002-2608',
        packSize: 'Bulk / Can',
        quantity: 1000,
        purchasePrice: 158,
        expiryDaysOffset: 110,
        notes: '1,000 kg on hand',
      },
    ],
  },
  {
    productCode: 'PRD-PCR2021',
    itemName: 'Polyester Colourless Resin 2021',
    itemType: 'finished_good',
    category: 'Colourless Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 500,
    expiryAlertDays: 30,
    location: 'Specialty Bay',
    notes: 'Daily Resin Stock (26.08.2026): Out of stock.',
    batches: [],
  },
  {
    productCode: 'PRD-GPGC210',
    itemName: 'GP Gelcoat Resin - 210 kg',
    itemType: 'finished_good',
    category: 'Gelcoat Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 800,
    expiryAlertDays: 30,
    location: 'Gelcoat Bay',
    notes: 'Daily Resin Stock (26.08.2026): 11 x 210 kg = 2,310 kg.',
    batches: [
      {
        sku: 'SR-GPGC-210KG-2608',
        packSize: '210 kg barrel',
        quantity: 2310,
        purchasePrice: 205,
        expiryDaysOffset: 100,
        notes: '11 barrels x 210 kg',
      },
    ],
  },
  {
    productCode: 'PRD-GPGC35',
    itemName: 'GP Gelcoat - 35 kg',
    itemType: 'finished_good',
    category: 'Gelcoat Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 500,
    expiryAlertDays: 30,
    location: 'Gelcoat Bay',
    notes: 'Daily Resin Stock (26.08.2026): 23 x 35 kg = 805 kg.',
    batches: [
      {
        sku: 'SR-GPGC-35KG-2608',
        packSize: '35 kg can',
        quantity: 805,
        purchasePrice: 210,
        expiryDaysOffset: 20,
        notes: '23 cans x 35 kg',
      },
    ],
  },
  {
    productCode: 'PRD-CGC',
    itemName: 'Colourless Gelcoat Resin',
    itemType: 'finished_good',
    category: 'Gelcoat Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 1200,
    expiryAlertDays: 30,
    location: 'Gelcoat Bay',
    notes: 'Daily Resin Stock (26.08.2026): 27 x 210 kg barrel (5,670 kg) + 10 x 35 kg can (350 kg) = 6,020 kg.',
    batches: [
      {
        sku: 'SR-CGC-210KG-2608',
        packSize: '210 kg barrel',
        quantity: 5670,
        purchasePrice: 212,
        expiryDaysOffset: 130,
        notes: '27 barrels x 210 kg',
      },
      {
        sku: 'SR-CGC-35KG-2608',
        packSize: '35 kg can',
        quantity: 350,
        purchasePrice: 216,
        expiryDaysOffset: 24,
        notes: '10 cans x 35 kg',
      },
    ],
  },
  {
    productCode: 'PRD-LPA30',
    itemName: 'Low Profile Additive LPA - 30 kg',
    itemType: 'raw_material',
    category: 'Additives',
    hsnCode: '39069090',
    unit: 'kg',
    reorderLevel: 400,
    expiryAlertDays: 30,
    location: 'Additives Store',
    notes: 'Daily Resin Stock (26.08.2026): 300 kg (30 kg packing).',
    batches: [
      {
        sku: 'SR-LPA-30KG-2608',
        packSize: '30 kg pack',
        quantity: 300,
        purchasePrice: 245,
        expiryDaysOffset: 18,
        notes: '10 packs x 30 kg',
      },
    ],
  },
  {
    productCode: 'PRD-R003M',
    itemName: 'RESIN003 - MIXING',
    itemType: 'finished_good',
    category: 'Mixing Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 500,
    expiryAlertDays: 30,
    location: 'Mixing Section',
    notes: 'Daily Resin Stock (26.08.2026): 35 kg can & 200 kg barrel (0 kg available).',
    batches: [
      {
        sku: 'SR-R003M-35KG-2608',
        packSize: '35 kg can',
        quantity: 0,
        purchasePrice: 170,
        expiryDaysOffset: 120,
        notes: '35 kg pack - empty',
      },
      {
        sku: 'SR-R003M-200KG-2608',
        packSize: '200 kg barrel',
        quantity: 0,
        purchasePrice: 165,
        expiryDaysOffset: 120,
        notes: '200 kg barrel - empty',
      },
    ],
  },
  {
    productCode: 'PRD-THIXO',
    itemName: 'Thixo Resin',
    itemType: 'finished_good',
    category: 'Specialty Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 500,
    expiryAlertDays: 30,
    location: 'Specialty Bay',
    notes: 'Daily Resin Stock (26.08.2026): 400 kg.',
    batches: [
      {
        sku: 'SR-THIXO-2608',
        packSize: 'Standard Pack',
        quantity: 400,
        purchasePrice: 198,
        expiryDaysOffset: 105,
        notes: '400 kg on hand',
      },
    ],
  },
  {
    productCode: 'PRD-ISOTPFA',
    itemName: 'ISO TPFA',
    itemType: 'raw_material',
    category: 'Isophthalic Resin',
    hsnCode: '39079120',
    unit: 'kg',
    reorderLevel: 600,
    expiryAlertDays: 30,
    location: 'Specialty Bay',
    notes: 'Daily Resin Stock (26.08.2026): 880 kg.',
    batches: [
      {
        sku: 'SR-ISOTPFA-2608',
        packSize: 'Standard Pack',
        quantity: 880,
        purchasePrice: 225,
        expiryDaysOffset: 145,
        notes: '880 kg on hand',
      },
    ],
  },
];
