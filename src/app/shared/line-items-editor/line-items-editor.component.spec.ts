import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';
import type { CatalogItemRecord, TaxLineItemInput } from '../../interface/sales';
import { SharedModule } from '../shared.module';
import { UiSelectComponent } from '../ui-select/ui-select.component';
import { LineItemsEditorComponent } from './line-items-editor.component';

describe('procurement catalog suggestions', () => {
  const product: CatalogItemRecord = {
    _id: 'synthetic-catalog', sku: 'SYN-1', name: 'Synthetic resin', unit: 'kg', defaultPrice: 100,
    gstRate: 18, description: '', category: '', gradeCode: '', hsnCode: '39073010', isActive: true,
  };
  const manual: TaxLineItemInput = {
    itemName: 'Manually entered', quantity: 4, unitPrice: 35, unit: 'kg', gstRate: 18,
    sku: '', description: '', hsnCode: '39073010', discountPercent: 0,
  };

  it.each([true, false])('only copies the Sales price when useCatalogPrice is %s', (useCatalogPrice) => {
    TestBed.configureTestingModule({ imports: [SharedModule] });
    const fixture = TestBed.createComponent(LineItemsEditorComponent);
    fixture.componentRef.setInput('catalog', [product]);
    fixture.componentRef.setInput('items', [manual]);
    fixture.componentRef.setInput('useCatalogPrice', useCatalogPrice);
    fixture.detectChanges();
    let emitted: TaxLineItemInput[] = [];
    fixture.componentInstance.itemsChange.subscribe((items) => emitted = items);
    fixture.debugElement.query(By.directive(UiSelectComponent)).triggerEventHandler('valueChange', product._id);
    expect(emitted[0]).toMatchObject({ catalogItemId: product._id, itemName: product.name });
    expect(emitted[0].unitPrice).toBe(useCatalogPrice ? 100 : Number.NaN);
  });
});
