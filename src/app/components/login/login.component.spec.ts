import { HttpErrorResponse, type HttpInterceptorFn, HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AppRoutingModule } from '../../app-routing-module';
import { LoginComponent, postLoginDestination } from './login.component';

const order = {
  _id: 'synthetic-order',
  orderNumber: 'SO-SYNTHETIC',
  customerId: 'customer-1',
  customerSnapshot: { name: 'Synthetic buyer', shippingAddressText: '' },
  priority: 'normal',
  status: 'in_production',
  items: [{ sku: 'SYN-1', itemName: 'Synthetic resin', unit: 'kg', quantity: 5, unitPrice: 10 }],
};

const purchaseDocuments = {
  orders: { orderNumber: 'PO-SYNTHETIC', status: 'ordered' },
  invoices: { invoiceNumber: 'PI-SYNTHETIC', status: 'unpaid' },
  returns: { returnNumber: 'PR-SYNTHETIC', status: 'initiated', qcStatus: 'pending', reason: 'quality_off_spec' },
  'debit-notes': { debitNoteNumber: 'DN-SYNTHETIC', status: 'draft', reason: 'rate_difference' },
} as const;

function createFixtureApi(catalogUnavailable: boolean) {
  let purchaseOnly = false;
  const catalogCalls: string[] = [];
  const api: HttpInterceptorFn = (req) => {
    if (req.url === '/api/sales/catalog') {
      catalogCalls.push(req.url);
      if (purchaseOnly || catalogUnavailable) {
        return throwError(() => new HttpErrorResponse({ status: purchaseOnly ? 403 : 503 }));
      }
    }
    for (const [page, document] of Object.entries(purchaseDocuments)) {
      if (req.url === '/api/purchase/' + page) {
        return of(new HttpResponse({ body: [{
          ...document,
          _id: page,
          vendorSnapshot: { name: 'Synthetic supplier' },
          totals: { grandTotal: 100 },
          amountPaid: 0,
          balanceDue: 100,
          appliedAmount: 0,
          items: [],
        }] }));
      }
    }
    if (req.url === '/api/user/profile') {
      return throwError(() => new HttpErrorResponse({ status: 401 }));
    }
    if (req.url === '/api/auth/password/login') {
      const body = req.body;
      const identifier = body && typeof body === 'object' && 'identifier' in body ? body.identifier : undefined;
      purchaseOnly = identifier === 'purchase@example.invalid';
      const scopes = identifier === 'denied@example.invalid' ? []
        : purchaseOnly ? ['purchase:read']
        : identifier === 'employees@example.invalid' ? ['employees:read']
        : ['sales:read', 'sales:write', 'purchase:read'];
      return of(new HttpResponse({ body: { user: { name: 'Synthetic staff', role: { scopes } } } }));
    }
    return of(new HttpResponse({ body: req.url === '/api/sales/orders' ? [order] : [] }));
  };
  return { api, catalogCalls };
}

describe('workspace links through sign-in', () => {
  async function signIn(bookmark: string, identifier = 'staff@example.invalid', catalogUnavailable = false) {
    const { api, catalogCalls } = createFixtureApi(catalogUnavailable);
    TestBed.configureTestingModule({
      imports: [AppRoutingModule],
      providers: [provideHttpClient(withInterceptors([api]))],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(bookmark, LoginComponent);
    const form = harness.routeNativeElement!.querySelector('form')!;
    for (const [key, value] of Object.entries({ identifier, password: 'placeholder' })) {
      const input = form.querySelector<HTMLInputElement>(`input[formcontrolname="${key}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const router = TestBed.inject(Router);
    const navigation = firstValueFrom(router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const { urlAfterRedirects } = await navigation;
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { harness, urlAfterRedirects, catalogCalls };
  }

  it.each([
    '/others/work-orders',
    '/others/delivery-challans',
    '/sales/work-orders',
    '/sales/delivery-challans',
  ])('restores the order prefill from %s', async (bookmark) => {
    const page = bookmark.split('/').at(-1);
    const { harness, urlAfterRedirects } = await signIn(bookmark + '?fromOrderId=synthetic-order');
    expect(urlAfterRedirects).toBe('/others/' + page + '?fromOrderId=synthetic-order');
    expect(harness.routeNativeElement?.querySelector('[role="dialog"]')?.textContent).toContain('SO-SYNTHETIC');
  });

  it('requires Sales read access even when an old bookmark redirects to Others', async () => {
    const { harness, urlAfterRedirects } = await signIn('/sales/work-orders?fromOrderId=synthetic-order', 'denied@example.invalid');
    expect(urlAfterRedirects).toBe('/access-denied');
    expect(harness.routeNativeElement?.textContent).toContain('Access denied');
  });

  it('returns Purchase-only staff to a Purchase bookmark after sign-in', async () => {
    const { urlAfterRedirects } = await signIn('/purchase/orders', 'purchase@example.invalid');
    expect(urlAfterRedirects).toBe('/purchase/orders');
  });

  it.each(Object.entries(purchaseDocuments))(
    'loads a real row on the Purchase-only %s page without Sales access',
    async (page, document) => {
      const path = '/purchase/' + page;
      const { harness, urlAfterRedirects, catalogCalls } = await signIn(path, 'purchase@example.invalid');
      expect(urlAfterRedirects).toBe(path);
      expect(harness.routeNativeElement?.querySelector('tbody')?.textContent ?? '')
        .toContain(Object.values(document)[0]);
      expect(catalogCalls).toHaveLength(0);
    },
  );

  it('still loads Purchase orders if the optional catalog is unavailable for multi-module staff', async () => {
    const { harness, catalogCalls } = await signIn('/purchase/orders', 'staff@example.invalid', true);
    expect(catalogCalls).toEqual(['/api/sales/catalog']);
    expect(harness.routeNativeElement?.querySelector('tbody')?.textContent).toContain('PO-SYNTHETIC');
  });

  it('denies Sales pages to Purchase-only staff', async () => {
    const { harness, urlAfterRedirects } = await signIn('/sales/quotations', 'purchase@example.invalid');
    expect(urlAfterRedirects).toBe('/access-denied');
    expect(harness.routeNativeElement?.textContent).toContain('Access denied');
  });

  it.each(['/login', '/employees/directory'])('opens the directory for Employees-only staff through %s', async (start) => {
    const { harness, urlAfterRedirects } = await signIn(start, 'employees@example.invalid');
    expect(urlAfterRedirects).toBe('/employees/directory');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Employee directory');
  });

  it('lands Purchase-only staff in Purchase after a fresh sign-in', async () => {
    const { urlAfterRedirects } = await signIn('/login', 'purchase@example.invalid');
    expect(urlAfterRedirects).toBe('/purchase/orders');
  });

  it('permits resuming live QR, Payments, Customer, Vendor, Manufacturing, and Finished Goods URLs after sign-in', () => {
    expect(postLoginDestination('/qr/507f1f77bcf86cd799439022')).toBe('/qr/507f1f77bcf86cd799439022');
    expect(postLoginDestination('/payments')).toBe('/payments');
    expect(postLoginDestination('/customers/list')).toBe('/customers/list');
    expect(postLoginDestination('/customers/create')).toBe('/customers/create');
    expect(postLoginDestination('/vendors/list')).toBe('/vendors/list');
    expect(postLoginDestination('/vendors/create')).toBe('/vendors/create');
    expect(postLoginDestination('/manufacturing/production-orders')).toBe('/manufacturing/production-orders');
    expect(postLoginDestination('/finished-goods/quality-control')).toBe('/finished-goods/quality-control');
  });

  it.each([
    null, '/login', '/sales-tools', '/othersales/work-orders', '//example.invalid/sales',
    'https://example.invalid/sales', '/others/../login', '/others%2Fwork-orders', '/qr/../../login',
  ])('falls back from a destination outside the workspace: %s', (destination) => {
    expect(postLoginDestination(destination)).toBe('/sales/quotations');
  });
});
