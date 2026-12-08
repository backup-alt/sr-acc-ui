import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap, ActivatedRoute, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import type { StockQrDetailResponse } from '../../interface/others';
import { QrStockComponent } from './qr-stock.component';
import { QrStockModule } from './qr-stock.module';

describe('QR > Live Stock & Batch Tracker (/qr/:id)', () => {
  const batchQrId = '6818ba00561b2933f651fb22';

  const publicDetail: StockQrDetailResponse = {
    qrId: batchQrId,
    qrCode: `SRB:${batchQrId}`,
    qrPath: `/qr/${batchQrId}`,
    qrBaseUrl: '',
    kind: 'batch',
    fetchedAt: '2026-12-08T14:00:00.000Z',
    authenticated: false,
    canUpdate: false,
    product: {
      _id: '6818ba00561b2933f651fb11',
      sku: 'SR-EP-500',
      itemName: 'Epoxy Base 500',
      itemType: 'raw_material',
      category: 'Epoxy Resin',
      hsnCode: '39073010',
      unit: 'kg',
      currentQty: 240,
      reorderLevel: 50,
      status: 'in_stock',
      location: 'Rack B-4',
      purchaseOrderNumber: 'PO-2026-0042',
      linkedPurchaseOrderNumbers: ['PO-2026-0042'],
      supplierName: 'PolyChem India',
      batchCount: 1,
      lowStockAlert: false,
    },
    batch: {
      _id: batchQrId,
      sku: 'B-EP-42A',
      quantity: 240,
      packSize: '30 kg Carboy',
      expiryDate: '2027-06-30T00:00:00.000Z',
      expiryStatus: 'ok',
      daysToExpiry: 204,
      receivedDate: '2026-12-01T00:00:00.000Z',
      supplierName: 'PolyChem India',
      sourceType: 'purchase_order',
      sourceNumber: 'PO-2026-0042',
      purchaseOrderNumber: 'PO-2026-0042',
      qrCode: `SRB:${batchQrId}`,
      qrPrintCount: 4,
      lastQrPrintedAt: '2026-12-07T09:00:00.000Z',
      lastQrPrintedBy: 'Stores',
      notes: 'QC cleared',
    },
    batchesSummary: [],
    movements: [
      {
        _id: 'mv1',
        type: 'in',
        deltaQty: 40,
        previousQty: 200,
        newQty: 240,
        sourceNumber: 'PO-2026-0042',
        notes: 'Balance drums received',
        recordedBy: 'Stores',
        recordedAt: '2026-12-08T10:30:00.000Z',
      },
    ],
  };

  let http: HttpTestingController;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ id: batchQrId }));
    await TestBed.configureTestingModule({
      imports: [QrStockModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable() },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads public live stock details without signing in and hides pricing / quick adjustment', async () => {
    const fixture = TestBed.createComponent(QrStockComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    http.expectOne('/api/user/profile').flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(`/api/others/stocks/qr/${batchQrId}`).flush(publicDetail);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('Epoxy Base 500');
    expect(root.textContent).toContain('240 kg');
    expect(root.textContent).toContain('PO-2026-0042');
    expect(root.textContent).toContain('+40 kg');
    expect(root.textContent).toContain('Sign in to update');
    expect(root.textContent).not.toContain('Update Live Stock');
    expect(root.textContent).not.toContain('Batch Purchase Price');
  });

  it('shows quick stock +/- updates for signed-in staff and applies live stock decreases', async () => {
    const fixture = TestBed.createComponent(QrStockComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    http.expectOne('/api/user/profile').flush({
      _id: 'u1',
      name: 'Warehouse Lead',
      mobile: '9999999999',
      role: { _id: 'r1', name: 'admin', label: 'Admin', scopes: ['sales:read', 'sales:update'], s: 'A' },
    });
    http.expectOne(`/api/others/stocks/qr/${batchQrId}`).flush({
      ...publicDetail,
      authenticated: true,
      canUpdate: true,
      product: { ...publicDetail.product, unitCost: 310, stockValue: 74400 },
      batch: { ...publicDetail.batch!, purchasePrice: 310, batchValue: 74400 },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('Batch Purchase Price');
    expect(root.textContent).toContain('Update Live Stock');

    const outBtn = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Stock Out'));
    outBtn?.click();
    fixture.detectChanges();

    const qtyInput = root.querySelector<HTMLInputElement>('section[aria-label="Quick stock adjustment"] input[type="number"]');
    if (!qtyInput) throw new Error('Missing QR qty input');
    qtyInput.value = '25';
    qtyInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const applyBtn = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Apply Stock Update'));
    applyBtn?.click();

    const patchReq = http.expectOne(`/api/others/stocks/qr/${batchQrId}/adjust`);
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({ mode: 'out', quantity: 25, notes: undefined });
    patchReq.flush({
      ...publicDetail,
      authenticated: true,
      canUpdate: true,
      product: { ...publicDetail.product, currentQty: 215, unitCost: 310, stockValue: 66650 },
      batch: { ...publicDetail.batch!, quantity: 215, purchasePrice: 310, batchValue: 66650 },
      movements: [
        {
          _id: 'mv2',
          type: 'out',
          deltaQty: -25,
          previousQty: 240,
          newQty: 215,
          sourceNumber: 'PO-2026-0042',
          notes: 'Deducted via QR page',
          recordedBy: 'Warehouse Lead',
          recordedAt: '2026-12-08T14:15:00.000Z',
        },
        ...publicDetail.movements,
      ],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('215 kg');
    expect(root.textContent).toContain('-25 kg');
    expect(root.textContent).toContain('Live stock updated.');
  });
});
