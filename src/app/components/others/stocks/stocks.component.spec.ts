import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import type { StockItemRecord } from '../../../interface/others';
import { SessionService } from '../../../services/session.service';
import { OthersModule } from '../others.module';
import { StocksComponent } from './stocks.component';

describe('Others > Stocks forms', () => {
  const url = '/api/others/stocks';
  const poOption = {
    _id: '6818ba00561b2933f651fa99',
    orderNumber: 'PO-2026-0009',
    vendorName: 'Test Vendor',
    orderDate: '2026-12-01',
    status: 'ordered',
  };
  const item: StockItemRecord = {
    _id: '507f1f77bcf86cd799439011',
    sku: 'STK-FIXTURE',
    itemName: 'Synthetic resin',
    itemType: 'raw_material',
    category: 'Raw Material',
    unit: 'kg',
    currentQty: 500,
    reorderLevel: 200,
    expiryAlertDays: 30,
    unitCost: 2,
    location: 'Bay A',
    status: 'in_stock',
    stockValue: 1000,
    batchNumber: 'OLD-BATCH',
    batches: [],
    batchCount: 0,
    lowStockAlert: false,
    expiredBatchCount: 0,
    expiringSoonBatchCount: 0,
  };
  const batchItem: StockItemRecord = {
    ...item,
    _id: '507f1f77bcf86cd799439019',
    sku: 'STK-PO-BATCH',
    itemName: 'Batch linked resin',
    batchNumber: 'B-26-001',
    purchaseOrderId: poOption._id,
    purchaseOrderNumber: poOption.orderNumber,
    linkedPurchaseOrderNumbers: [poOption.orderNumber],
    batches: [
      {
        _id: '507f1f77bcf86cd799439022',
        sku: 'B-26-001',
        purchasePrice: 2,
        quantity: 500,
        purchaseOrderId: poOption._id,
        purchaseOrderNumber: poOption.orderNumber,
        qrCode: 'SRB:B-26-001:PO-2026-0009',
        qrPrintCount: 2,
        batchValue: 1000,
        expiryStatus: 'no_expiry',
        daysToExpiry: null,
      },
    ],
    batchCount: 1,
  };

  let fixture: ComponentFixture<StocksComponent>;
  let http: HttpTestingController;
  let root: HTMLElement;

  const click = async (label: string | RegExp, selector = 'button') => {
    const control = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => {
      const text = element.textContent.trim();
      return typeof label === 'string' ? label === text : label.test(text);
    });
    expect(control).toBeDefined();
    control?.click();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OthersModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SessionService, useValue: { can: () => true } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StocksComponent);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(url).flush([item]);
    http.expectOne(url + '/purchase-order-options').flush([poOption]);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('saves only the changed location, without resending the old quantity or batch', async () => {
    await click('Edit');
    expect(root.textContent).not.toContain('Opening Quantity');
    const location = [...root.querySelectorAll('label')]
      .find((label) => label.textContent.includes('Warehouse / Store Location'))
      ?.querySelector('input');
    if (!location) throw new Error('Missing location input');
    location.value = 'Bay B';
    location.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click('Save Changes');
    const request = http.expectOne(url + '/' + item._id);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ location: 'Bay B' });
    const updated = { ...item, location: 'Bay B', currentQty: 600, batchNumber: 'NEW-BATCH' };
    request.flush(updated);
    http.expectOne(url).flush([updated]);
    fixture.detectChanges();
    expect(root.textContent).toContain('600 kg');
  });

  it('sends the visible balance with a physical count and shows a stale-count refusal', async () => {
    await click('Adjust');
    root.querySelector<HTMLButtonElement>('button[aria-label="Adjustment Type"]')?.click();
    fixture.detectChanges();
    await click(/Set Exact Count/, '[role=option]');
    const count = root.querySelector<HTMLInputElement>('input[type=number]');
    if (!count) throw new Error('Missing physical count input');
    count.value = '485';
    count.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await click('Apply Stock Update');
    const request = http.expectOne(url + '/' + item._id + '/adjust');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ mode: 'set', quantity: 485, expectedCurrentQty: 500 });
    request.flush({ message: 'Stock quantity changed. Refresh the item.' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(url).flush([{ ...item, currentQty: 600 }]);
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Stock quantity changed');
    expect(root.querySelector<HTMLInputElement>('input[type=number]')?.value).toBe('485');
  });

  it('uses the table-first design-system layout without bulky alert panels', () => {
    expect(root.querySelector('section.ds-list-page')).not.toBeNull();
    expect(root.querySelector('section.ds-stat-grid.ds-stat-grid-four')).not.toBeNull();
    expect(root.querySelector('.alerts-grid')).toBeNull();
    expect(root.querySelector('app-page-header p')?.textContent).toContain('Manage warehouse products');
    expect(root.querySelector('table.stocks-table')).not.toBeNull();
  });

  it('toggles low-stock table filtering from the alert stat card and resets cleanly', async () => {
    const lowStockCard = root.querySelectorAll<HTMLElement>('app-stat-card.clickable-card')[0];
    expect(lowStockCard).toBeDefined();
    lowStockCard.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(lowStockCard.getAttribute('aria-pressed')).toBe('true');
    expect(root.textContent).toContain('No stock products match the filter');

    lowStockCard.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(lowStockCard.getAttribute('aria-pressed')).toBe('false');
    expect(root.textContent).toContain('Synthetic resin');
  });

  it('keeps expiry warnings off main product rows and removes product-level expiry window inputs', async () => {
    expect(root.querySelector('.batch-alert-chips')).toBeNull();
    await click('Config');
    expect(root.textContent).toContain('Minimum Quantity Threshold');
    expect(root.textContent).not.toContain('Expiry Alert Lead Time');
    await click('Cancel');

    await click('+ Add Product');
    expect(root.textContent).not.toContain('Expiry Alert Window (Days)');
  });
});

describe('Others > Stocks PO linking, individual batch QR queue & View Items', () => {
  const url = '/api/others/stocks';
  const poOption = {
    _id: '6818ba00561b2933f651fa99',
    orderNumber: 'PO-2026-0009',
    vendorName: 'Test Vendor',
    orderDate: '2026-12-01',
    status: 'ordered',
  };
  const batchItem: StockItemRecord = {
    _id: '507f1f77bcf86cd799439019',
    sku: 'STK-PO-BATCH',
    itemName: 'Batch linked resin',
    itemType: 'raw_material',
    category: 'Raw Material',
    unit: 'kg',
    currentQty: 500,
    reorderLevel: 200,
    expiryAlertDays: 30,
    unitCost: 2,
    location: 'Bay A',
    status: 'in_stock',
    stockValue: 1000,
    batchNumber: 'B-26-001',
    purchaseOrderId: poOption._id,
    purchaseOrderNumber: poOption.orderNumber,
    linkedPurchaseOrderNumbers: [poOption.orderNumber],
    batches: [
      {
        _id: '507f1f77bcf86cd799439022',
        sku: 'B-26-001',
        purchasePrice: 2,
        quantity: 500,
        purchaseOrderId: poOption._id,
        purchaseOrderNumber: poOption.orderNumber,
        qrCode: 'SRB:B-26-001:PO-2026-0009',
        qrPrintCount: 2,
        batchValue: 1000,
        expiryStatus: 'no_expiry',
        daysToExpiry: null,
      },
    ],
    batchCount: 1,
    lowStockAlert: false,
    expiredBatchCount: 0,
    expiringSoonBatchCount: 0,
  };

  let fixture: ComponentFixture<StocksComponent>;
  let http: HttpTestingController;
  let root: HTMLElement;

  const click = async (label: string | RegExp, selector = 'button') => {
    const control = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => {
      const text = element.textContent.trim();
      return typeof label === 'string' ? label === text : label.test(text);
    });
    expect(control).toBeDefined();
    control?.click();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OthersModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SessionService, useValue: { can: () => true } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StocksComponent);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(url).flush([batchItem]);
    http.expectOne(url + '/purchase-order-options').flush([poOption]);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('queues individualized drum QR labels with required expiry date and prints them', async () => {
    expect(root.textContent).toContain('PO PO-2026-0009');
    const toggleBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Toggle batches for Batch linked resin"]');
    expect(toggleBtn).toBeDefined();
    toggleBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('B-26-001');
    await click('QR Label');
    http.expectOne(`${url}/${batchItem._id}/batches/${batchItem.batches![0]._id}/qr-items`).flush({
      productId: batchItem._id,
      batchId: batchItem.batches![0]._id,
      batchSku: 'B-26-001',
      itemName: batchItem.itemName,
      items: [],
      summary: { total: 0, stored: 0, taken: 0, expiringSoon: 0, expired: 0 },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.querySelector('.qr-copies-label')).toBeNull();
    expect(root.textContent).toContain('Individual Drum QR Queue');

    await click('+ Add QR Code');
    await click('+ Add QR Code');

    const cards = root.querySelectorAll('.qr-queue-card');
    expect(cards.length).toBe(2);
    expect(root.textContent).toContain('DRM-001');
    expect(root.textContent).toContain('DRM-002');
    expect(root.textContent).toContain('One drum');

    // Attempt print without required expiry date -> validation blocks request
    await click('Print 2 QR Labels');
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Expiry date is required');

    // Fill required expiry date on both queued cards & location on first
    cards.forEach((card, idx) => {
      const dateInputs = card.querySelectorAll<HTMLInputElement>('input[type="date"]');
      const expiryInput = dateInputs[1];
      if (!expiryInput) throw new Error('Missing expiry input');
      expiryInput.value = '2027-06-30';
      expiryInput.dispatchEvent(new Event('input'));
      if (idx === 0) {
        const locInput = card.querySelector<HTMLInputElement>('input[placeholder="Enter bay / rack"]');
        if (locInput) {
          locInput.value = 'Bay A-1';
          locInput.dispatchEvent(new Event('input'));
        }
      }
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const originalPrint = window.print;
    let printCalled = false;
    window.print = () => {
      printCalled = true;
    };
    try {
      await click('Print 2 QR Labels');
      const createReq = http.expectOne(`${url}/${batchItem._id}/batches/${batchItem.batches![0]._id}/qr-items`);
      expect(createReq.request.method).toBe('POST');
      expect(createReq.request.body.items.length).toBe(2);
      expect(createReq.request.body.items[0].expiryDate).toBe('2027-06-30');
      expect(createReq.request.body.items[0].location).toBe('Bay A-1');
      expect(createReq.request.body.items[1].location).toBe('');

      const createdItems = [
        {
          _id: 'itm-1',
          productId: batchItem._id,
          batchId: batchItem.batches![0]._id,
          itemQrId: 'itm-1',
          qrCode: 'SRU:itm-1',
          qrPath: '/qr/item/itm-1',
          drumId: 'DRM-001',
          materialName: batchItem.itemName,
          productSku: 'B-26-001',
          unitLabel: 'One drum',
          recordedDate: '2026-12-11T00:00:00.000Z',
          expiryDate: '2027-06-30T00:00:00.000Z',
          location: 'Bay A-1',
          status: 'stored',
          expiryStatus: 'ok',
          daysToExpiry: 201,
          qrPrintCount: 0,
          scanLogs: [],
        },
        {
          _id: 'itm-2',
          productId: batchItem._id,
          batchId: batchItem.batches![0]._id,
          itemQrId: 'itm-2',
          qrCode: 'SRU:itm-2',
          qrPath: '/qr/item/itm-2',
          drumId: 'DRM-002',
          materialName: batchItem.itemName,
          productSku: 'B-26-001',
          unitLabel: 'One drum',
          recordedDate: '2026-12-11T00:00:00.000Z',
          expiryDate: '2027-06-30T00:00:00.000Z',
          location: '',
          status: 'stored',
          expiryStatus: 'ok',
          daysToExpiry: 201,
          qrPrintCount: 0,
          scanLogs: [],
        },
      ];

      createReq.flush({
        created: createdItems,
        summary: { total: 2, stored: 2, taken: 0, expiringSoon: 0, expired: 0 },
      });
      await fixture.whenStable();

      const printReq = await vi.waitFor(() =>
        http.expectOne(`${url}/${batchItem._id}/batches/${batchItem.batches![0]._id}/qr-items/print`),
      );
      expect(printReq.request.method).toBe('POST');
      expect(printReq.request.body).toEqual({ itemIds: ['itm-1', 'itm-2'] });
      printReq.flush({
        printedCount: 2,
        summary: { total: 2, stored: 2, taken: 0, expiringSoon: 0, expired: 0 },
      });
      http.expectOne(url).flush([batchItem]);
      fixture.detectChanges();
      await fixture.whenStable();

      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(printCalled).toBe(true);
      expect(root.textContent).toContain('Printed 2 individual QR label(s) for batch B-26-001.');
    } finally {
      window.print = originalPrint;
    }
  });

  it('opens View Items modal with summary, expiry warning, scan logs, filters, and 185 demo seed', async () => {
    const toggleBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Toggle batches for Batch linked resin"]');
    toggleBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    await click('View Items');
    http.expectOne(`${url}/${batchItem._id}/batches/${batchItem.batches![0]._id}/qr-items`).flush({
      productId: batchItem._id,
      batchId: batchItem.batches![0]._id,
      batchSku: 'B-26-001',
      itemName: batchItem.itemName,
      summary: { total: 2, stored: 1, taken: 1, expiringSoon: 1, expired: 0 },
      items: [
        {
          _id: 'itm-1',
          productId: batchItem._id,
          batchId: batchItem.batches![0]._id,
          itemQrId: 'itm-1',
          qrCode: 'SRU:itm-1',
          qrPath: '/qr/item/itm-1',
          drumId: 'DRM-001',
          materialName: batchItem.itemName,
          productSku: 'B-26-001',
          unitLabel: 'One drum',
          recordedDate: '2026-12-10T00:00:00.000Z',
          expiryDate: '2026-12-20T00:00:00.000Z',
          location: 'Bay C-1',
          status: 'stored',
          expiryStatus: 'expiring_soon',
          daysToExpiry: 9,
          qrPrintCount: 1,
          scanLogs: [
            {
              _id: 'log-1',
              action: 'not_used',
              resultingStatus: 'stored',
              scannedBy: 'Operator A',
              scannedAt: '2026-12-11T08:00:00.000Z',
              notes: 'Seal intact',
            },
          ],
        },
        {
          _id: 'itm-2',
          productId: batchItem._id,
          batchId: batchItem.batches![0]._id,
          itemQrId: 'itm-2',
          qrCode: 'SRU:itm-2',
          qrPath: '/qr/item/itm-2',
          drumId: 'DRM-002',
          materialName: batchItem.itemName,
          productSku: 'B-26-001',
          unitLabel: 'One drum',
          recordedDate: '2026-12-10T00:00:00.000Z',
          expiryDate: '2027-06-30T00:00:00.000Z',
          location: 'Bay C-2',
          status: 'taken',
          expiryStatus: 'ok',
          daysToExpiry: 201,
          qrPrintCount: 1,
          scanLogs: [
            {
              _id: 'log-2',
              action: 'used',
              resultingStatus: 'taken',
              scannedBy: 'Operator B',
              scannedAt: '2026-12-11T09:30:00.000Z',
              notes: 'Charged to kettle',
            },
          ],
        },
      ],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('Expiry Warning:');
    expect(root.textContent).toContain('DRM-001');
    expect(root.textContent).toContain('DRM-002');
    expect(root.textContent).toContain('Not Taken (Stored)');
    expect(root.textContent).toContain('Taken (Used)');

    await click('Taken (1)');
    expect(root.textContent).not.toContain('Bay C-1');
    expect(root.textContent).toContain('Bay C-2');

    await click('Generate 185 Demo Drums');
    const seedReq = http.expectOne(`${url}/${batchItem._id}/batches/${batchItem.batches![0]._id}/qr-items/demo-185`);
    expect(seedReq.request.method).toBe('POST');
    seedReq.flush({
      productId: batchItem._id,
      batchId: batchItem.batches![0]._id,
      batchSku: 'B-26-001',
      itemName: batchItem.itemName,
      items: [],
      summary: { total: 185, stored: 175, taken: 10, expiringSoon: 5, expired: 0 },
    });
    http.expectOne(url).flush([batchItem]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.textContent).toContain('All (185)');
  });
});
