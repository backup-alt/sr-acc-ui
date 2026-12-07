import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { StockItemRecord } from '../../../interface/others';
import { SessionService } from '../../../services/session.service';
import { OthersModule } from '../others.module';
import { StocksComponent } from './stocks.component';

describe('Others > Stocks forms', () => {
  const url = '/api/others/stocks';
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
