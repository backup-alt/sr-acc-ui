import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PaymentLedgerResponse, PaymentOptionsResponse } from '../../interface/payments';
import { SessionService } from '../../services/session.service';
import { PaymentsComponent } from './payments.component';
import { PaymentsModule } from './payments.module';

describe('Payments > Unified ledger component', () => {
  const baseUrl = '/api/payments';

  const initialLedger: PaymentLedgerResponse = {
    items: [
      {
        id: 'si:507f1f77bcf86cd799439101:507f1f77bcf86cd799439102',
        paymentNumber: 'PAY-IN-001',
        direction: 'in',
        sourceType: 'sales_invoice',
        paymentDate: '2026-12-02T00:00:00.000Z',
        amount: 25000,
        mode: 'neft',
        referenceNumber: 'UTR-IN-1001',
        partyKind: 'customer',
        partyId: '507f1f77bcf86cd799439201',
        partyName: 'Alpha Coatings Pvt Ltd',
        invoiceId: '507f1f77bcf86cd799439101',
        invoiceNumber: 'INV-2026-0001',
        invoiceStatus: 'partial',
        invoiceTotal: 50000,
        invoiceBalanceDue: 25000,
        notes: 'First tranche',
        recordedBy: 'Admin',
        deletable: false,
      },
      {
        id: 'pi:507f1f77bcf86cd799439301:507f1f77bcf86cd799439302',
        paymentNumber: 'PAY-OUT-001',
        direction: 'out',
        sourceType: 'purchase_invoice',
        paymentDate: '2026-12-03T00:00:00.000Z',
        amount: 12000,
        mode: 'rtgs',
        referenceNumber: 'UTR-OUT-2002',
        partyKind: 'vendor',
        partyId: '507f1f77bcf86cd799439401',
        partyName: 'Beta Solvents LLP',
        invoiceId: '507f1f77bcf86cd799439301',
        invoiceNumber: 'PINV-2026-0004',
        invoiceStatus: 'paid',
        invoiceTotal: 12000,
        invoiceBalanceDue: 0,
        notes: 'Settled vendor bill',
        recordedBy: 'Admin',
        deletable: false,
      },
    ],
    summary: {
      totalIn: 25000,
      totalOut: 12000,
      netCashFlow: 13000,
      countIn: 1,
      countOut: 1,
      totalCount: 2,
    },
  };

  const optionsFixture: PaymentOptionsResponse = {
    salesInvoices: [
      {
        _id: '507f1f77bcf86cd799439101',
        invoiceNumber: 'INV-2026-0001',
        partyName: 'Alpha Coatings Pvt Ltd',
        partyId: '507f1f77bcf86cd799439201',
        balanceDue: 25000,
        grandTotal: 50000,
        status: 'partial',
        invoiceDate: '2026-12-01T00:00:00.000Z',
        dueDate: '2026-12-31T00:00:00.000Z',
      },
    ],
    purchaseInvoices: [
      {
        _id: '507f1f77bcf86cd799439399',
        invoiceNumber: 'PINV-2026-0009',
        partyName: 'Gamma Pigments',
        partyId: '507f1f77bcf86cd799439499',
        balanceDue: 15000,
        grandTotal: 15000,
        status: 'unpaid',
        invoiceDate: '2026-12-04T00:00:00.000Z',
        dueDate: '2026-12-31T00:00:00.000Z',
      },
    ],
    customers: [{ _id: '507f1f77bcf86cd799439201', name: 'Alpha Coatings Pvt Ltd', code: 'CUS-001' }],
    vendors: [{ _id: '507f1f77bcf86cd799439499', name: 'Gamma Pigments', code: 'VEN-009' }],
  };

  let fixture: ComponentFixture<PaymentsComponent>;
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
      imports: [PaymentsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SessionService, useValue: { can: () => true } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaymentsComponent);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(baseUrl).flush(initialLedger);
    http.expectOne(`${baseUrl}/options`).flush(optionsFixture);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('displays consolidated Payment In and Payment Out entries with KPI summary cards', () => {
    expect(root.textContent).toContain('Alpha Coatings Pvt Ltd');
    expect(root.textContent).toContain('Beta Solvents LLP');
    expect(root.textContent).toContain('INV-2026-0001');
    expect(root.textContent).toContain('PINV-2026-0004');
    expect(root.textContent).toContain('2 of 2 entries');
  });

  it('filters ledger rows by Payment In / Payment Out summary cards', async () => {
    const outCard = root.querySelectorAll<HTMLElement>('app-stat-card.clickable-card')[1];
    outCard.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.textContent).toContain('1 of 2 entries');
    expect(root.textContent).toContain('Beta Solvents LLP');
    expect(root.textContent).not.toContain('Alpha Coatings Pvt Ltd');

    outCard.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.textContent).toContain('2 of 2 entries');
  });

  it('submits a new standalone Payment Out entry and refreshes the ledger', async () => {
    await click('+ Payment Out');
    expect(root.textContent).toContain('Record Payment Out (Purchase)');

    const partyInput = root.querySelector<HTMLInputElement>(
      'input[placeholder="Enter customer, vendor, or counterparty name"]',
    );
    if (!partyInput) throw new Error('Missing party name input');
    partyInput.value = 'Freight Logistics Co';
    partyInput.dispatchEvent(new Event('input'));

    const amountInput = root.querySelector<HTMLInputElement>('.payment-modal input[type="number"]');
    if (!amountInput) throw new Error('Missing amount input');
    amountInput.value = '3500';
    amountInput.dispatchEvent(new Event('input'));

    const refInput = root.querySelector<HTMLInputElement>('input[placeholder="Transaction reference"]');
    if (refInput) {
      refInput.value = 'IMPS-9911';
      refInput.dispatchEvent(new Event('input'));
    }

    fixture.detectChanges();
    await fixture.whenStable();
    await click('Save Payment Out');

    const postReq = http.expectOne(baseUrl);
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body).toMatchObject({
      direction: 'out',
      amount: 3500,
      partyName: 'Freight Logistics Co',
    });

    const created = {
      ...initialLedger.items[1],
      id: 'entry:507f1f77bcf86cd799439555',
      paymentNumber: 'PAY-OUT-0001',
      sourceType: 'standalone' as const,
      partyName: 'Freight Logistics Co',
      amount: 3500,
      deletable: true,
    };
    postReq.flush(created);

    http.expectOne(baseUrl).flush({
      items: [created, ...initialLedger.items],
      summary: {
        totalIn: 25000,
        totalOut: 15500,
        netCashFlow: 9500,
        countIn: 1,
        countOut: 2,
        totalCount: 3,
      },
    });
    http.expectOne(`${baseUrl}/options`).flush(optionsFixture);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(root.textContent).toContain('Recorded Payment Out PAY-OUT-0001');
    expect(root.textContent).toContain('Freight Logistics Co');
  });
});
