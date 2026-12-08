import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
});

describe('Others > Stocks PO linking & batch QR printing', () => {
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

  it('shows linked PO badges and records batch QR label prints via the QR modal', async () => {
    expect(root.textContent).toContain('PO PO-2026-0009');
    const toggleBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Toggle batches for Batch linked resin"]');
    expect(toggleBtn).toBeDefined();
    toggleBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('B-26-001');
    await click('QR Label');
    expect(root.textContent).toContain('Batch QR Label');
    expect(root.textContent).toContain(`/qr/${batchItem.batches![0]._id}`);
    expect(root.textContent).toContain('Open Live Page');
    expect(root.textContent).toContain('Printed 2 time(s)');

    const copiesInput = root.querySelector<HTMLInputElement>('.qr-copies-label input[type="number"]');
    if (!copiesInput) throw new Error('Missing QR copies input');
    copiesInput.value = '4';
    copiesInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    const originalPrint = window.print;
    window.print = () => undefined;
    try {
      await click('Print 4 Labels');
      const qrReq = http.expectOne(`${url}/${batchItem._id}/batches/${batchItem.batches![0]._id}/qr-print`);
      expect(qrReq.request.method).toBe('POST');
      expect(qrReq.request.body).toEqual({ copies: 4 });
      const updatedBatchItem: StockItemRecord = {
        ...batchItem,
        batches: [{ ...batchItem.batches![0], qrPrintCount: 6 }],
      };
      qrReq.flush(updatedBatchItem);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(root.textContent).toContain('Recorded 4 QR label prints for batch B-26-001 (total: 6).');
    } finally {
      window.print = originalPrint;
    }
  });
});
