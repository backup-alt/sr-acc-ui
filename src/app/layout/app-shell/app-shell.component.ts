import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { catchError, filter, finalize, of } from 'rxjs';
import type { StockAlertsResponse } from '../../interface/others';
import { accessError } from '../../services/access-api.service';
import { OthersApiService } from '../../services/others-api.service';
import { PayrollPeriodService } from '../../services/payroll/payroll-period.service';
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
  | 'stocks'
  | 'payments'
  | 'operations'
  | 'manufacturing'
  | 'employees';

const SIDEBAR_WIDTH_KEY = 'sr-resins.sidebar-width';

const NAV_SECTIONS = [
  'Customer',
  'Vendor',
  'Sales',
  'Purchase',
  'Operations',
  'Manufacturing',
  'Finished Goods',
  'Payments',
  'Employees',
  'Payroll',
] as const;
type NavSection = (typeof NAV_SECTIONS)[number];

const NAV_SECTION_ICONS: Record<NavSection, SalesNavIcon> = {
  Customer: 'customers',
  Vendor: 'vendors',
  Sales: 'sales-order',
  Purchase: 'purchase-order',
  Operations: 'operations',
  Manufacturing: 'manufacturing',
  'Finished Goods': 'stocks',
  Payments: 'payments',
  Employees: 'employees',
  Payroll: 'payments',
};

interface NavItem {
  section: NavSection;
  route: string;
  label: string;
  icon: SalesNavIcon;
}

interface ExpiringQrItemAlertView {
  _id?: string;
  itemId?: string;
  itemQrId?: string;
  productId?: string;
  productName?: string;
  materialName?: string;
  itemName?: string;
  batchId?: string;
  batchSku?: string;
  productSku?: string;
  drumId?: string;
  unitLabel?: string;
  location?: string;
  expiryDate?: string | null;
  daysToExpiry?: number | null;
  expiryStatus?: string;
  status?: string;
}

type StockAlertsPayload = StockAlertsResponse & {
  expiringQrItems?: ExpiringQrItemAlertView[];
};

const NAV_ITEMS: readonly NavItem[] = [
  { section: 'Customer', route: '/customers/list', label: 'List customers', icon: 'customers' },
  { section: 'Customer', route: '/customers/create', label: 'Create customer', icon: 'quotation' },
  { section: 'Vendor', route: '/vendors/list', label: 'List vendors', icon: 'vendors' },
  { section: 'Vendor', route: '/vendors/create', label: 'Create vendor', icon: 'quotation' },
  { section: 'Sales', route: '/sales/quotations', label: 'Quotation', icon: 'quotation' },
  { section: 'Sales', route: '/sales/orders', label: 'Sales order', icon: 'sales-order' },
  { section: 'Sales', route: '/sales/invoices', label: 'Sales invoice', icon: 'sales-invoice' },
  { section: 'Sales', route: '/sales/returns', label: 'Sales return', icon: 'sales-return' },
  { section: 'Sales', route: '/sales/credit-notes', label: 'Credit note', icon: 'credit-note' },
  {
    section: 'Purchase',
    route: '/purchase/orders',
    label: 'Purchase order',
    icon: 'purchase-order',
  },
  {
    section: 'Purchase',
    route: '/purchase/invoices',
    label: 'Purchase invoice',
    icon: 'purchase-invoice',
  },
  {
    section: 'Purchase',
    route: '/purchase/returns',
    label: 'Purchase return',
    icon: 'purchase-return',
  },
  { section: 'Purchase', route: '/purchase/debit-notes', label: 'Debit note', icon: 'debit-note' },
  { section: 'Operations', route: '/others/work-orders', label: 'Work order', icon: 'work-order' },
  {
    section: 'Operations',
    route: '/others/delivery-challans',
    label: 'Delivery challan',
    icon: 'delivery-challan',
  },
  { section: 'Operations', route: '/others/stocks', label: 'Stocks', icon: 'stocks' },
  {
    section: 'Operations',
    route: '/others/wastage-scrap',
    label: 'Wastage & scrap',
    icon: 'sales-return',
  },
  { section: 'Operations', route: '/others/workflow', label: 'Workflow', icon: 'sales-order' },
  {
    section: 'Manufacturing',
    route: '/manufacturing/bill-of-materials',
    label: 'Bill of materials',
    icon: 'quotation',
  },
  {
    section: 'Manufacturing',
    route: '/manufacturing/production-orders',
    label: 'Production order',
    icon: 'work-order',
  },
  {
    section: 'Manufacturing',
    route: '/manufacturing/material-issues',
    label: 'Material issue',
    icon: 'purchase-order',
  },
  {
    section: 'Manufacturing',
    route: '/manufacturing/work-in-progress',
    label: 'Work in progress',
    icon: 'sales-order',
  },
  {
    section: 'Manufacturing',
    route: '/manufacturing/production-receipts',
    label: 'Production receipt',
    icon: 'delivery-challan',
  },
  {
    section: 'Finished Goods',
    route: '/finished-goods/product-catalogue',
    label: 'Product catalogue',
    icon: 'quotation',
  },
  {
    section: 'Finished Goods',
    route: '/finished-goods/stock',
    label: 'Finished goods stock',
    icon: 'stocks',
  },
  {
    section: 'Finished Goods',
    route: '/finished-goods/quality-control',
    label: 'Quality control',
    icon: 'sales-order',
  },
  {
    section: 'Finished Goods',
    route: '/finished-goods/product-costing',
    label: 'Product costing',
    icon: 'payments',
  },
  {
    section: 'Finished Goods',
    route: '/finished-goods/packaging',
    label: 'Packaging',
    icon: 'delivery-challan',
  },
  { section: 'Payments', route: '/payments', label: 'Payment ledger', icon: 'payments' },
  {
    section: 'Employees',
    route: '/employees/directory',
    label: 'Employee directory',
    icon: 'employees',
  },
  {
    section: 'Employees',
    route: '/employees/departments',
    label: 'Departments',
    icon: 'customers',
  },
  {
    section: 'Employees',
    route: '/employees/designations',
    label: 'Designations',
    icon: 'customers',
  },
  { section: 'Employees', route: '/employees/shifts', label: 'Shifts', icon: 'work-order' },
  { section: 'Employees', route: '/employees/attendance', label: 'Attendance', icon: 'work-order' },
  { section: 'Employees', route: '/employees/leave', label: 'Leave', icon: 'quotation' },
  {
    section: 'Payroll',
    route: '/payroll/salary-structures',
    label: 'Salary structures',
    icon: 'quotation',
  },
  { section: 'Payroll', route: '/payroll/loans', label: 'Loans & advances', icon: 'payments' },
  {
    section: 'Payroll',
    route: '/payroll/processing',
    label: 'Payroll processing',
    icon: 'work-order',
  },
  { section: 'Payroll', route: '/payroll/salary-slips', label: 'Salary slips', icon: 'quotation' },
  {
    section: 'Payroll',
    route: '/payroll/salary-payments',
    label: 'Salary payments',
    icon: 'payments',
  },
];

@Component({
  selector: 'app-shell',
  standalone: false,
  templateUrl: './app-shell.component.html',
})
export class AppShellComponent implements OnInit {
  protected readonly session = inject(SessionService);
  protected readonly payrollPeriod = inject(PayrollPeriodService);
  private readonly othersApi = inject(OthersApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly allNavGroups = NAV_SECTIONS.map((section) => ({
    section,
    icon: NAV_SECTION_ICONS[section],
    items: NAV_ITEMS.filter((item) => item.section === section),
    open: signal(true),
  }));
  protected readonly navGroups = computed(() =>
    this.allNavGroups.filter(
      (group) =>
        (group.section !== 'Employees' || this.session.can('employees:read')) &&
        (group.section !== 'Payroll' || this.session.can('payroll:read')),
    ),
  );
  protected readonly collapsed = signal(false);
  protected readonly sidebarBounds = { min: 200, max: 360, defaultWidth: 248 };
  protected readonly sidebarWidth = signal(this.loadSidebarWidth());
  private readonly sidebarDrag = signal<{ pointerId: number; offset: number } | null>(null);
  protected readonly resizingSidebar = computed(() => this.sidebarDrag() !== null);
  protected readonly mobileOpen = signal(false);
  protected readonly accountMenuOpen = signal(false);
  protected readonly stockAlertsOpen = signal(false);
  protected readonly stockAlerts = signal<StockAlertsPayload | null>(null);
  protected readonly expiringQrItems = computed<ExpiringQrItemAlertView[]>(() => {
    const items = this.stockAlerts()?.expiringQrItems;
    return Array.isArray(items) ? items : [];
  });
  protected readonly totalAlertCount = computed(() => {
    const alerts = this.stockAlerts();
    if (!alerts) return 0;
    const summaryCount = alerts.summary?.totalAlerts ?? 0;
    const fallbackCount =
      (alerts.lowStockProducts?.length ?? 0) +
      (alerts.expiringBatches?.length ?? 0) +
      this.expiringQrItems().length;
    return Math.max(summaryCount, fallbackCount);
  });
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
    const match = NAV_ITEMS.find((item) => path.startsWith(item.route));
    return match
      ? { group: match.section, page: match.label }
      : { group: 'Sales', page: 'Workspace' };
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
        this.stockAlertsOpen.set(false);
        this.refreshStockAlerts();
      });
  }

  ngOnInit(): void {
    this.refreshStockAlerts();
  }

  protected refreshStockAlerts(): void {
    if (!this.session.can('sales:read')) return;
    this.othersApi
      .getStockAlerts()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of(null)),
      )
      .subscribe((alerts) => {
        if (alerts) this.stockAlerts.set(alerts);
      });
  }

  protected expiryBadgeLabel(expiryStatus?: string, daysToExpiry?: number | null): string {
    if (expiryStatus === 'expired') return 'Expired';
    if (typeof daysToExpiry === 'number') {
      return daysToExpiry <= 0 ? 'Expired' : `Expires in ${daysToExpiry}d`;
    }
    return 'Expiring soon';
  }

  protected toggleStockAlerts(): void {
    this.accountMenuOpen.set(false);
    this.stockAlertsOpen.update((open) => !open);
  }

  protected goToStocks(): void {
    this.stockAlertsOpen.set(false);
    void this.router.navigate(['/others/stocks']);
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

  @HostListener('window:resize')
  protected closeMobileSidebarOnDesktop(): void {
    if (!this.mobileOpen()) return;
    const breakpoint = getComputedStyle(document.documentElement)
      .getPropertyValue('--sidebar-breakpoint')
      .trim();
    if (breakpoint && window.matchMedia(`(min-width: ${breakpoint})`).matches) {
      this.mobileOpen.set(false);
    }
  }

  protected positionNavTree(trigger: HTMLElement, menu: HTMLElement): void {
    if (CSS.supports('position-area: inline-end span-block-end')) return;
    const { right, top } = trigger.getBoundingClientRect();
    menu.style.setProperty('--nav-tree-left', `${right + 8}px`);
    menu.style.setProperty(
      '--nav-tree-top',
      `${Math.max(8, Math.min(top, window.innerHeight - 280))}px`,
    );
  }

  protected startSidebarResize(event: PointerEvent): void {
    if (event.button !== 0 || this.sidebarDrag()) return;
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    handle.focus({ preventScroll: true });
    this.sidebarDrag.set({
      pointerId: event.pointerId,
      offset: event.clientX - this.sidebarWidth(),
    });
    event.preventDefault();
  }

  protected moveSidebarResize(event: PointerEvent): void {
    const drag = this.sidebarDrag();
    if (drag?.pointerId === event.pointerId) {
      this.sidebarWidth.set(this.clampSidebarWidth(event.clientX - drag.offset));
    }
  }

  protected endSidebarResize(event: PointerEvent): void {
    if (this.sidebarDrag()?.pointerId !== event.pointerId) return;
    this.sidebarDrag.set(null);
    this.saveSidebarWidth();
  }

  protected resizeSidebarWithKey(event: KeyboardEvent): void {
    const width = this.sidebarWidth();
    const step = event.shiftKey ? 32 : 8;
    let nextWidth: number;
    switch (event.key) {
      case 'ArrowLeft':
        nextWidth = width - step;
        break;
      case 'ArrowRight':
        nextWidth = width + step;
        break;
      case 'Home':
        nextWidth = this.sidebarBounds.min;
        break;
      case 'End':
        nextWidth = this.sidebarBounds.max;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.sidebarWidth.set(this.clampSidebarWidth(nextWidth));
    this.saveSidebarWidth();
  }

  protected resetSidebarWidth(): void {
    this.sidebarWidth.set(this.sidebarBounds.defaultWidth);
    this.saveSidebarWidth();
  }

  private clampSidebarWidth(width: number): number {
    return Math.round(Math.min(this.sidebarBounds.max, Math.max(this.sidebarBounds.min, width)));
  }

  private loadSidebarWidth(): number {
    try {
      const width = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
      if (Number.isFinite(width) && width > 0) return this.clampSidebarWidth(width);
    } catch {
      // The sidebar can still be resized when browser storage is unavailable.
    }
    return this.sidebarBounds.defaultWidth;
  }

  private saveSidebarWidth(): void {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(this.sidebarWidth()));
    } catch {
      // Keep the width selected for this session if it cannot be saved.
    }
  }

  protected focusSearch(): void {
    const searchInput = document.querySelector<HTMLInputElement>('input[type="search"]');
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    } else {
      void this.router.navigateByUrl(this.session.workspaceHome());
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
          void this.router.navigateByUrl(this.session.workspaceHome());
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

  protected closeMenus(): void {
    this.mobileOpen.set(false);
    this.accountMenuOpen.set(false);
    this.stockAlertsOpen.set(false);
    this.switchMode.set(false);
  }
}
