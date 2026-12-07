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

  it('renders the Sales, Purchase, Operations, and Payments modules with their categories and SVG icons in the side navigation', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const sectionBtns = Array.from(el.querySelectorAll('.nav-section-btn')).map((b) =>
      b.textContent?.trim(),
    );
    expect(sectionBtns.length).toBe(4);
    expect(sectionBtns[0]).toContain('Sales');
    expect(sectionBtns[1]).toContain('Purchase');
    expect(sectionBtns[2]).toContain('Operations');
    expect(sectionBtns[3]).toContain('Payments');

    const labels = Array.from(el.querySelectorAll('.nav-item .nav-label')).map((n) =>
      n.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Quotation',
      'Sales order',
      'Sales invoice',
      'Sales return',
      'Credit note',
      'Customers',
      'Purchase order',
      'Purchase invoice',
      'Purchase return',
      'Debit note',
      'Vendors',
      'Work order',
      'Delivery challan',
      'Stocks',
      'Payment ledger',
    ]);
    expect(el.querySelectorAll('.nav-item .nav-svg').length).toBe(15);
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

      const purchase = el.querySelectorAll<HTMLButtonElement>('.nav-section-btn')[1];
      purchase.click();
      fixture.detectChanges();
      expect(purchase.getAttribute('aria-expanded')).toBe('false');

      const collapse = el.querySelector<HTMLButtonElement>('.collapse-btn')!;
      collapse.click();
      fixture.detectChanges();
      expect(el.querySelector('[role="separator"]')).toBeNull();
      expect(
        Array.from(el.querySelectorAll('.nav-tree-label'), (label) => label.textContent?.trim()),
      ).toEqual(['Sales', 'Purchase', 'Operations', 'Payments']);
      expect(el.querySelectorAll('.nav-section-btn').length).toBe(0);
      expect(el.querySelectorAll('#nav-tree-Sales a').length).toBe(6);
      collapse.click();
      fixture.detectChanges();
      expect(el.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).toBe('360');
      const sections = Array.from(el.querySelectorAll('.nav-section-btn'), (button) =>
        button.getAttribute('aria-expanded'),
      );
      expect(sections).toEqual(['true', 'false', 'true', 'true']);
    } finally {
      localStorage.removeItem(storageKey);
    }
  });
});
