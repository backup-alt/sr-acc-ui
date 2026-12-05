import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { SalesApiService } from '../../../services/sales-api.service';
import { SessionService } from '../../../services/session.service';
import { SalesModule } from '../sales.module';
import { SalesOrdersComponent } from './sales-orders.component';

describe('SalesOrder editor after dispatch', () => {
  it('allows notes without re-submitting fulfilled product lines', async () => {
    const order = {
      _id: 'order-1', orderNumber: 'SO-SYNTHETIC', quotationNumber: '',
      status: 'in_production', customerId: 'customer-1', customerSnapshot: { name: 'Synthetic buyer' },
      customerPoNumber: '', orderDate: '2026-12-03', placeOfSupplyCode: '33',
      priority: 'normal', deliveryTerms: '', notes: '',
      items: [{ sku: 'DEMO', itemName: 'Synthetic product', quantity: 10, unit: 'kg', dispatchedQty: 4 }],
      totals: { grandTotal: 100, freightCharges: 0, packingCharges: 0 },
    };
    const update = vi.fn().mockReturnValue(of(order));
    TestBed.configureTestingModule({
      imports: [SalesModule],
      providers: [
        provideRouter([]),
        { provide: SessionService, useValue: { can: () => true } },
        { provide: SalesApiService, useValue: {
          listOrders: () => of([order]), listCustomers: () => of([]), listCatalog: () => of([]), updateOrder: update,
        } },
      ],
    });
    const fixture = TestBed.createComponent(SalesOrdersComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const dom = fixture.nativeElement as HTMLElement;
    Array.from(dom.querySelectorAll('button')).find((button) => button.textContent.trim() === 'Edit')!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const editor = dom.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(editor.textContent).toContain('Fulfillment has started');
    expect(editor.querySelector('app-line-items-editor')).toBeNull();
    const notes = editor.querySelectorAll('textarea')[1];
    notes.value = 'Keep the second shipment separate';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    Array.from(editor.querySelectorAll('button')).find((button) => button.textContent.trim() === 'Save Changes')!.click();
    expect(update).toHaveBeenCalledTimes(1);
    const [id, payload] = update.mock.calls[0];
    expect(id).toBe(order._id);
    expect(payload.notes).toBe('Keep the second shipment separate');
    for (const key of ['items', 'customerId', 'placeOfSupplyCode', 'freightCharges', 'packingCharges']) {
      expect(payload[key]).toBeUndefined();
    }
  });
});
