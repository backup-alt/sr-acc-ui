import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { RouterModule } from '@angular/router';
import { AppShellComponent } from './app-shell.component';

describe('AppShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommonModule, RouterModule.forRoot([])],
      declarations: [AppShellComponent],
      providers: [provideHttpClient()],
    }).compileComponents();
  });

  it('renders all workspace modules including Customer, Vendor, Manufacturing, and Finished Goods with their categories and SVG icons in the side navigation', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const sectionBtns = Array.from(el.querySelectorAll('.nav-section-btn')).map((b) =>
      b.textContent?.trim(),
    );
    expect(sectionBtns.length).toBe(8);
    expect(sectionBtns[0]).toContain('Customer');
    expect(sectionBtns[1]).toContain('Vendor');
    expect(sectionBtns[2]).toContain('Sales');
    expect(sectionBtns[3]).toContain('Purchase');
    expect(sectionBtns[4]).toContain('Operations');
    expect(sectionBtns[5]).toContain('Manufacturing');
    expect(sectionBtns[6]).toContain('Finished Goods');
    expect(sectionBtns[7]).toContain('Payments');

    const labels = Array.from(el.querySelectorAll('.nav-item .nav-label')).map((n) =>
      n.textContent?.trim(),
    );
    expect(labels).toEqual([
      'List customers',
      'Create customer',
      'List vendors',
      'Create vendor',
      'Quotation',
      'Sales order',
      'Sales invoice',
      'Sales return',
      'Credit note',
      'Purchase order',
      'Purchase invoice',
      'Purchase return',
      'Debit note',
      'Work order',
      'Delivery challan',
      'Stocks',
      'Bill of materials',
      'Production order',
      'Material issue',
      'Work in progress',
      'Production receipt',
      'Wastage & scrap',
      'Product catalogue',
      'Finished goods stock',
      'Quality control',
      'Product costing',
      'Packaging',
      'Payment ledger',
    ]);
    expect(el.querySelectorAll('.nav-item .nav-svg').length).toBe(28);
  });

  it('resizes the sidebar with the keyboard, saves the width, and preserves it when collapsed', () => {
    const storageKey = 'sr-resins.sidebar-width';
    localStorage.setItem(storageKey, '248');
    try {
      const fixture = TestBed.createComponent(AppShellComponent);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const handle = el.querySelector<HTMLElement>('[role="separator"]')!;
      const press = (key: string) => {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        fixture.detectChanges();
      };

      press('ArrowRight');
      expect(handle.getAttribute('aria-valuenow')).toBe('256');
      press('End');
      press('ArrowRight');
      expect(handle.getAttribute('aria-valuenow')).toBe('360');
      expect(localStorage.getItem(storageKey)).toBe('360');

      const purchase = el.querySelectorAll<HTMLButtonElement>('.nav-section-btn')[3];
      purchase.click();
      fixture.detectChanges();
      expect(purchase.getAttribute('aria-expanded')).toBe('false');

      const collapse = el.querySelector<HTMLButtonElement>('.collapse-btn')!;
      collapse.click();
      fixture.detectChanges();
      expect(el.querySelector('[role="separator"]')).toBeNull();
      expect(
        Array.from(el.querySelectorAll('.nav-tree-label'), (label) => label.textContent?.trim()),
      ).toEqual([
        'Customer',
        'Vendor',
        'Sales',
        'Purchase',
        'Operations',
        'Manufacturing',
        'Finished Goods',
        'Payments',
      ]);
      expect(el.querySelectorAll('.nav-section-btn').length).toBe(0);
      expect(el.querySelectorAll('#nav-tree-Sales a').length).toBe(5);
      collapse.click();
      fixture.detectChanges();
      expect(el.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).toBe('360');
      const sections = Array.from(el.querySelectorAll('.nav-section-btn'), (button) =>
        button.getAttribute('aria-expanded'),
      );
      expect(sections).toEqual(['true', 'true', 'true', 'false', 'true', 'true', 'true', 'true']);
    } finally {
      localStorage.removeItem(storageKey);
    }
  });
});
