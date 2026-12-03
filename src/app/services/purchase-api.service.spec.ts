import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PurchaseApiService } from './purchase-api.service';

describe('PurchaseApiService', () => {
  let service: PurchaseApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), PurchaseApiService],
    });
    service = TestBed.inject(PurchaseApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('fetches vendors from GET /api/purchase/vendors', () => {
    service.listVendors({ status: 'active', search: 'Manali' }).subscribe();

    const req = httpMock.expectOne(
      (r) =>
        r.url === '/api/purchase/vendors' &&
        r.params.get('status') === 'active' &&
        r.params.get('search') === 'Manali',
    );
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('creates a purchase order via POST /api/purchase/orders', () => {
    service
      .createPurchaseOrder({
        vendorId: '507f1f77bcf86cd799439011',
        orderDate: '2026-12-03',
        priority: 'normal',
        items: [
          {
            sku: 'RM-ECH-101',
            itemName: 'Epichlorohydrin',
            description: '',
            hsnCode: '29103000',
            unit: 'kg',
            quantity: 100,
            unitPrice: 140,
            discountPercent: 0,
            gstRate: 18,
          },
        ],
        freightCharges: 0,
        packingCharges: 0,
      })
      .subscribe();

    const req = httpMock.expectOne('/api/purchase/orders');
    expect(req.request.method).toBe('POST');
    req.flush({ _id: '1', orderNumber: 'PO-26-0001' });
  });

  it('records vendor payment via POST /api/purchase/invoices/:id/payments', () => {
    service
      .recordPurchasePayment('inv1', {
        paymentDate: '2026-12-03',
        amount: 5000,
        mode: 'neft',
        referenceNumber: 'UTR123',
      })
      .subscribe();

    const req = httpMock.expectOne('/api/purchase/invoices/inv1/payments');
    expect(req.request.method).toBe('POST');
    req.flush({ _id: 'inv1' });
  });

  it('updates purchase return status via PATCH /api/purchase/returns/:id/status', () => {
    service.updatePurchaseReturnStatus('ret1', { qcStatus: 'approved_return' }).subscribe();

    const req = httpMock.expectOne('/api/purchase/returns/ret1/status');
    expect(req.request.method).toBe('PATCH');
    req.flush({ _id: 'ret1', qcStatus: 'approved_return' });
  });

  it('applies a debit note via POST /api/purchase/debit-notes/:id/apply', () => {
    service.issueAndApplyDebitNote('dn1').subscribe();

    const req = httpMock.expectOne('/api/purchase/debit-notes/dn1/apply');
    expect(req.request.method).toBe('POST');
    req.flush({ _id: 'dn1', status: 'applied' });
  });
});
