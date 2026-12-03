import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { filter, finalize } from 'rxjs';
import { accessError } from '../../services/access-api.service';
import { SessionService } from '../../services/session.service';

export type SalesNavIcon =
  | 'quotation'
  | 'sales-order'
  | 'work-order'
  | 'delivery-challan'
  | 'sales-invoice'
  | 'sales-return'
  | 'credit-note'
  | 'customers'
  | 'purchase-order'
  | 'purchase-invoice'
  | 'purchase-return'
  | 'debit-note'
  | 'vendors'
  | 'stocks';

export interface SalesNavItem {
  route: string;
  label: string;
  icon: SalesNavIcon;
}

const SALES_NAV_ITEMS: readonly SalesNavItem[] = [
  { route: '/sales/quotations', label: 'Quotation', icon: 'quotation' },
  { route: '/sales/orders', label: 'Sales Order', icon: 'sales-order' },
  { route: '/sales/invoices', label: 'Sales Invoice', icon: 'sales-invoice' },
  { route: '/sales/returns', label: 'Sales Return', icon: 'sales-return' },
  { route: '/sales/credit-notes', label: 'Credit Note', icon: 'credit-note' },
  { route: '/sales/customers', label: 'Customers', icon: 'customers' },
];

const PURCHASE_NAV_ITEMS: readonly SalesNavItem[] = [
  { route: '/purchase/orders', label: 'Purchase Order', icon: 'purchase-order' },
  { route: '/purchase/invoices', label: 'Purchase Invoice', icon: 'purchase-invoice' },
  { route: '/purchase/returns', label: 'Purchase Return', icon: 'purchase-return' },
  { route: '/purchase/debit-notes', label: 'Debit Note', icon: 'debit-note' },
  { route: '/purchase/vendors', label: 'Vendors', icon: 'vendors' },
];

const OTHERS_NAV_ITEMS: readonly SalesNavItem[] = [
  { route: '/others/work-orders', label: 'Work Order', icon: 'work-order' },
  { route: '/others/delivery-challans', label: 'Delivery Challan', icon: 'delivery-challan' },
  { route: '/others/stocks', label: 'Stocks', icon: 'stocks' },
];

@Component({
  selector: 'app-shell',
  standalone: false,
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.scss',
})
export class AppShellComponent {
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly salesItems = SALES_NAV_ITEMS;
  protected readonly purchaseItems = PURCHASE_NAV_ITEMS;
  protected readonly othersItems = OTHERS_NAV_ITEMS;
  protected readonly allNavItems = [...SALES_NAV_ITEMS, ...PURCHASE_NAV_ITEMS, ...OTHERS_NAV_ITEMS];
  protected readonly collapsed = signal(false);
  protected readonly mobileOpen = signal(false);
  protected readonly accountMenuOpen = signal(false);
  protected readonly salesOpen = signal(true);
  protected readonly purchaseOpen = signal(true);
  protected readonly othersOpen = signal(true);
  protected readonly switchMode = signal(false);
  protected readonly signingOut = signal(false);
  protected readonly switching = signal(false);
  protected readonly error = signal('');
  protected readonly switchError = signal('');
  protected readonly currentPath = signal(this.router.url.split('?')[0]);

  protected readonly todayLabel = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  protected readonly switchForm = inject(FormBuilder).nonNullable.group({
    identifier: ['', [Validators.required, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.maxLength(128)]],
  });

  protected readonly initials = computed(() => {
    const name = this.session.user()?.name?.trim() ?? 'A';
    const parts = name.split(/\s+/).slice(0, 2);
    return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A';
  });

  protected readonly breadcrumb = computed(() => {
    const path = this.currentPath();
    const salesMatch = this.salesItems.find((item) => path.startsWith(item.route));
    if (salesMatch) return { group: 'Sales', page: salesMatch.label };
    const purchaseMatch = this.purchaseItems.find((item) => path.startsWith(item.route));
    if (purchaseMatch) return { group: 'Purchase', page: purchaseMatch.label };
    const othersMatch = this.othersItems.find((item) => path.startsWith(item.route));
    if (othersMatch) return { group: 'Others', page: othersMatch.label };
    return { group: 'Sales', page: 'Workspace' };
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.currentPath.set(event.urlAfterRedirects.split('?')[0]);
        this.mobileOpen.set(false);
        this.accountMenuOpen.set(false);
      });
  }

  @HostListener('window:keydown', ['$event'])
  protected onGlobalKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeMenus();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      const searchInput = document.querySelector<HTMLInputElement>('input[type="search"]');
      if (searchInput) {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    }
  }

  protected focusSearch(): void {
    const searchInput = document.querySelector<HTMLInputElement>('input[type="search"]');
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    } else {
      void this.router.navigate(['/sales/quotations']);
    }
  }

  protected toggleAccountMenu(): void {
    this.switchError.set('');
    this.switchMode.set(false);
    this.accountMenuOpen.update((open) => !open);
  }

  protected openSwitchForm(): void {
    this.switchError.set('');
    this.switchForm.reset({ identifier: '', password: '' });
    this.switchMode.set(true);
  }

  protected submitSwitch(): void {
    if (this.switchForm.invalid || this.switching()) return;
    this.switchError.set('');
    this.switching.set(true);
    this.session
      .login(this.switchForm.getRawValue())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.switching.set(false)),
      )
      .subscribe({
        next: () => {
          this.switchMode.set(false);
          this.accountMenuOpen.set(false);
          void this.router.navigateByUrl('/sales/quotations');
        },
        error: (err: unknown) => this.switchError.set(accessError(err)),
      });
  }

  protected signOut(): void {
    if (this.signingOut()) return;
    this.error.set('');
    this.signingOut.set(true);
    this.session
      .logout()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.signingOut.set(false)),
      )
      .subscribe({
        next: () => {
          this.closeMenus();
          void this.router.navigate(['/login']);
        },
        error: (err: unknown) => this.error.set(accessError(err)),
      });
  }

  protected toggleSales(): void {
    this.salesOpen.update((open) => !open);
  }

  protected togglePurchase(): void {
    this.purchaseOpen.update((open) => !open);
  }

  protected toggleOthers(): void {
    this.othersOpen.update((open) => !open);
  }

  protected closeMenus(): void {
    this.mobileOpen.set(false);
    this.accountMenuOpen.set(false);
    this.switchMode.set(false);
  }
}
