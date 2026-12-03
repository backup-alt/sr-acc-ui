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

  it('renders the Sales, Purchase, and Others modules with their categories and SVG icons in the side navigation', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const sectionBtns = Array.from(el.querySelectorAll('.nav-section-btn')).map((b) =>
      b.textContent?.trim(),
    );
    expect(sectionBtns.length).toBe(3);
    expect(sectionBtns[0]).toContain('Sales');
    expect(sectionBtns[1]).toContain('Purchase');
    expect(sectionBtns[2]).toContain('Others');

    const labels = Array.from(el.querySelectorAll('.nav-item .nav-label')).map((n) =>
      n.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Quotation',
      'Sales Order',
      'Sales Invoice',
      'Sales Return',
      'Credit Note',
      'Customers',
      'Purchase Order',
      'Purchase Invoice',
      'Purchase Return',
      'Debit Note',
      'Vendors',
      'Work Order',
      'Delivery Challan',
      'Stocks',
    ]);
    expect(el.querySelectorAll('.nav-item .nav-svg').length).toBe(14);
  });
});
