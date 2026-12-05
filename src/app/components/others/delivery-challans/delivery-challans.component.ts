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
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import type {
  CatalogItemRecord,
  ChallanType,
  CustomerRecord,
  DeliveryChallanRecord,
  DeliveryChallanStatus,
  SalesOrderRecord,
} from '../../../interface/sales';
import { OthersApiService } from '../../../services/others-api.service';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatMoney, todayIsoDate } from '../../../utils/format';

interface ChallanLineForm {
  catalogItemId?: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  batchNumber: string;
  packingDetails: string;
  dispatchedQty: number;
  unitPrice: number;
  discountPercent: number;
  gstRate: number;
}
import { alphabetical, dateSorts, earliestUpcoming } from '../../../shared/list-sort';

@Component({
  selector: 'app-delivery-challans',
  standalone: false,
  templateUrl: './delivery-challans.component.html',
  styleUrl: './delivery-challans.component.scss',
})
export class DeliveryChallansComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  private readonly othersApi = inject(OthersApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly dateFmt = formatDate;
  protected readonly money = formatMoney;
  protected readonly challanTypeOptions: readonly SelectOption[] = [
    { value: 'supply', label: 'Supply against Order' },
    { value: 'job_work', label: 'Job Work' },
    { value: 'sample', label: 'Lab / Trial Sample' },
    { value: 'returnable', label: 'Returnable' },
  ];
  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Standalone Dispatch / Sample' },
    ...this.orders().map((so) => ({
      value: so._id,
      label: `${so.orderNumber} — ${so.customerSnapshot.name}`,
    })),
  ]);
  protected readonly customerOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select customer…' },
    ...this.customers().map((c) => ({ value: c._id, label: `${c.name} (${c.customerCode})` })),
  ]);
  protected readonly catalogOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Custom…' },
    ...this.catalog().map((c) => ({ value: c._id, label: `${c.sku} — ${c.name}` })),
  ]);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly challans = signal<DeliveryChallanRecord[]>([]);
  protected readonly customers = signal<CustomerRecord[]>([]);
  protected readonly orders = signal<SalesOrderRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<DeliveryChallanRecord>(
    (row) => row.challanDate,
    earliestUpcoming<DeliveryChallanRecord>('Delivery soon', (row) => row.expectedDeliveryDate),
    alphabetical<DeliveryChallanRecord>('Customer A–Z', (row) => row.customerSnapshot.name),
  );
  protected readonly selected = signal<DeliveryChallanRecord | null>(null);
  protected readonly deleteTarget = signal<DeliveryChallanRecord | null>(null);
  protected readonly invoiceTarget = signal<DeliveryChallanRecord | null>(null);
  protected readonly conversionSource = signal<{
    sourceLabel: string;
    backLabel: string;
    backRoute: string;
  } | null>(null);
  protected readonly transitionBanner = signal<{
    message: string;
    backLabel: string;
    backRoute: string;
  } | null>(null);

  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formSalesOrderId = signal('');
  protected readonly formCustomerId = signal('');
  protected readonly formChallanType = signal<ChallanType>('supply');
  protected readonly formDate = signal(todayIsoDate());
  protected readonly formExpectedDate = signal('');
  protected readonly formTransporter = signal('');
  protected readonly formVehicle = signal('');
  protected readonly formDriver = signal('');
  protected readonly formDriverPhone = signal('');
  protected readonly formLrNumber = signal('');
  protected readonly formEwayBill = signal('');
  protected readonly formPackages = signal(0);
  protected readonly formGrossKg = signal(0);
  protected readonly formTareKg = signal(0);
  protected readonly formAddress = signal('');
  protected readonly formReceiver = signal('');
  protected readonly formRemarks = signal('');
  protected readonly formItems = signal<ChallanLineForm[]>([]);

  protected readonly netWeightPreview = computed(() =>
    Math.max(0, (Number(this.formGrossKg()) || 0) - (Number(this.formTareKg()) || 0)),
  );

  protected readonly statusTabs = computed(() => {
    const rows = this.challans();
    const count = (s: DeliveryChallanStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'draft', label: 'Draft', count: count('draft') },
      { key: 'dispatched', label: 'Dispatched', count: count('dispatched') },
      { key: 'in_transit', label: 'In Transit', count: count('in_transit') },
      { key: 'delivered', label: 'Delivered', count: count('delivered') },
      { key: 'invoiced', label: 'Invoiced', count: count('invoiced') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.challans().filter((dc) => {
      if (st !== 'all' && dc.status !== st) return false;
      if (!q) return true;
      return (
        dc.challanNumber.toLowerCase().includes(q) ||
        dc.salesOrderNumber.toLowerCase().includes(q) ||
        dc.customerSnapshot.name.toLowerCase().includes(q) ||
        dc.vehicleNumber.toLowerCase().includes(q) ||
        dc.ewayBillNumber.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.challans();
    return {
      total: rows.length,
      inTransit: rows.filter((r) => r.status === 'dispatched' || r.status === 'in_transit').length,
      delivered: rows.filter((r) => r.status === 'delivered').length,
      pendingBilling: rows.filter(
        (r) =>
          r.challanType === 'supply' &&
          ['dispatched', 'in_transit', 'delivered'].includes(r.status),
      ).length,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.editorOpen() && !this.saving()) {
      this.editorOpen.set(false);
    } else if (this.selected()) {
      this.selected.set(null);
    }
  }

  ngOnInit(): void {
    this.loadAll();
  }

  protected loadAll(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      challans: this.othersApi.listDeliveryChallans(),
      customers: this.api.listCustomers({ status: 'active' }),
      orders: this.api.listOrders(),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ challans, customers, orders, catalog }) => {
          this.challans.set(challans);
          this.customers.set(customers);
          this.orders.set(orders);
          this.catalog.set(catalog);

          const fromOrderId = this.route.snapshot.queryParamMap.get('fromOrderId');
          if (fromOrderId && !this.prefillHandled) {
            this.prefillHandled = true;
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: {},
              replaceUrl: true,
            });
            this.openCreate(fromOrderId);
          } else if (this.selected()) {
            this.selected.set(challans.find((c) => c._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(prefillOrderId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.formSalesOrderId.set(prefillOrderId);
    this.formChallanType.set('supply');
    this.formDate.set(todayIsoDate());
    this.formExpectedDate.set('');
    this.formTransporter.set('');
    this.formVehicle.set('');
    this.formDriver.set('');
    this.formDriverPhone.set('');
    this.formLrNumber.set('');
    this.formEwayBill.set('');
    this.formPackages.set(0);
    this.formGrossKg.set(0);
    this.formTareKg.set(0);
    this.formReceiver.set('');
    this.formRemarks.set('');

    if (prefillOrderId) {
      this.onOrderPicked(prefillOrderId);
      const so = this.orders().find((o) => o._id === prefillOrderId);
      this.conversionSource.set({
        sourceLabel: so ? `Sales Order · ${so.orderNumber}` : 'Sales Order',
        backLabel: 'Back to Sales Orders',
        backRoute: '/sales/orders',
      });
    } else {
      this.conversionSource.set(null);
      this.resetSourceFields();
    }
    this.editorOpen.set(true);
  }

  protected openEdit(dc: DeliveryChallanRecord, event?: Event): void {
    event?.stopPropagation();
    this.editingId.set(dc._id);
    this.editingNumber.set(dc.challanNumber);
    this.formSalesOrderId.set(dc.salesOrderId || '');
    this.formCustomerId.set(dc.customerId);
    this.formChallanType.set(dc.challanType);
    this.formDate.set(dc.challanDate.slice(0, 10));
    this.formExpectedDate.set(dc.expectedDeliveryDate ? dc.expectedDeliveryDate.slice(0, 10) : '');
    this.formTransporter.set(dc.transporterName);
    this.formVehicle.set(dc.vehicleNumber);
    this.formDriver.set(dc.driverName);
    this.formDriverPhone.set(dc.driverPhone);
    this.formLrNumber.set(dc.lrNumber);
    this.formEwayBill.set(dc.ewayBillNumber);
    this.formPackages.set(dc.totalPackages);
    this.formGrossKg.set(dc.grossWeightKg);
    this.formTareKg.set(dc.tareWeightKg);
    this.formAddress.set(dc.deliveryAddress);
    this.formReceiver.set(dc.receiverName);
    this.formRemarks.set(dc.remarks);
    this.formItems.set(dc.items.map((i) => ({ ...i })));
    this.selected.set(null);
    this.editorOpen.set(true);
  }

  protected onOrderPicked(orderId: string): void {
    this.formSalesOrderId.set(orderId);
    const so = this.orders().find((o) => o._id === orderId);
    if (!so) {
      this.resetSourceFields();
      return;
    }
    this.formCustomerId.set(so.customerId);
    this.formAddress.set(so.customerSnapshot.shippingAddressText);
    this.formItems.set(
      so.items.filter((item) => item.quantity - (item.dispatchedQty ?? 0) >= 0.001).map((item) => ({
        catalogItemId: item.catalogItemId,
        sku: item.sku,
        itemName: item.itemName,
        hsnCode: item.hsnCode,
        unit: item.unit,
        batchNumber: '',
        packingDetails: '',
        dispatchedQty: item.quantity - (item.dispatchedQty ?? 0),
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        gstRate: item.gstRate,
      })),
    );
  }

  protected pickCatalogItem(index: number, catId: string): void {
    const cat = this.catalog().find((c) => c._id === catId);
    if (!cat) return;
    this.formItems.update((list) =>
      list.map((item, i) =>
        i === index
          ? {
              ...item,
              catalogItemId: cat._id,
              sku: cat.sku,
              itemName: cat.name,
              hsnCode: cat.hsnCode,
              unit: cat.unit,
              unitPrice: cat.defaultPrice,
              gstRate: cat.gstRate,
            }
          : item,
      ),
    );
  }

  protected addItem(): void {
    this.formItems.update((list) => [
      ...list,
      {
        sku: '',
        itemName: '',
        hsnCode: '',
        unit: '',
        batchNumber: '',
        packingDetails: '',
        dispatchedQty: 0,
        unitPrice: 0,
        discountPercent: 0,
        gstRate: 0,
      },
    ]);
  }

  protected removeItem(idx: number): void {
    this.formItems.update((list) => list.filter((_, i) => i !== idx));
  }

  protected saveChallan(): void {
    if (this.saving()) return;
    if (!this.canSaveChallan()) {
      this.error.set('Select a customer and include at least one dispatch item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const payload = {
      challanType: this.formChallanType(),
      challanDate: this.formDate(),
      expectedDeliveryDate: this.formExpectedDate() || undefined,
      transporterName: this.formTransporter().trim(),
      vehicleNumber: this.formVehicle().trim(),
      driverName: this.formDriver().trim(),
      driverPhone: this.formDriverPhone().trim(),
      lrNumber: this.formLrNumber().trim(),
      ewayBillNumber: this.formEwayBill().trim(),
      totalPackages: Number(this.formPackages()) || 0,
      grossWeightKg: Number(this.formGrossKg()) || 0,
      tareWeightKg: Number(this.formTareKg()) || 0,
      netWeightKg: this.netWeightPreview(),
      deliveryAddress: this.formAddress().trim(),
      receiverName: this.formReceiver().trim(),
      remarks: this.formRemarks().trim(),
    };

    const req$ = editId
      ? this.othersApi.updateDeliveryChallan(editId, payload)
      : this.othersApi.createDeliveryChallan({
          ...payload,
          salesOrderId: this.formSalesOrderId() || undefined,
          customerId: this.formCustomerId(),
          items: this.formItems(),
          status: 'dispatched',
        });

    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          const src = this.conversionSource();
          this.editorOpen.set(false);
          this.editingId.set(null);
          this.conversionSource.set(null);
          if (!editId && src) {
            this.transitionBanner.set({
              message: `You are now in Delivery Challans — Issued ${saved.challanNumber} from ${src.sourceLabel}.`,
              backLabel: src.backLabel,
              backRoute: src.backRoute,
            });
            this.notice.set('');
          } else {
            this.notice.set(
              editId
                ? `Updated Delivery Challan ${saved.challanNumber}.`
                : `Dispatched Delivery Challan ${saved.challanNumber}.`,
            );
          }
          this.selected.set(saved);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected updateStatus(dc: DeliveryChallanRecord, status: DeliveryChallanStatus): void {
    this.saving.set(true);
    this.othersApi
      .updateDeliveryChallanStatus(dc._id, {
        status,
        deliveredDate: status === 'delivered' ? todayIsoDate() : undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `Delivery Challan ${updated.challanNumber} marked as ${updated.status.replace('_', ' ')}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected requestDelete(dc: DeliveryChallanRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(dc);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.othersApi
      .deleteDeliveryChallan(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.notice.set(`Deleted Delivery Challan ${target.challanNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected requestConvertToInvoice(dc: DeliveryChallanRecord): void {
    this.invoiceTarget.set(dc);
  }

  protected confirmConvertToInvoice(): void {
    const dc = this.invoiceTarget();
    if (!dc) return;
    this.invoiceTarget.set(null);
    this.selected.set(null);
    void this.router.navigate(['/sales/invoices'], { queryParams: { fromChallanId: dc._id } });
  }

  protected exportCsv(): void {
    downloadCsv(
      `delivery-challans-${todayIsoDate()}.csv`,
      [
        'Challan #',
        'Type',
        'Customer',
        'Sales Order #',
        'Date',
        'Transporter',
        'Vehicle',
        'e-Way Bill',
        'Status',
      ],
      this.filtered().map((dc) => [
        dc.challanNumber,
        dc.challanType,
        dc.customerSnapshot.name,
        dc.salesOrderNumber || 'Standalone',
        this.dateFmt(dc.challanDate),
        dc.transporterName,
        dc.vehicleNumber,
        dc.ewayBillNumber,
        dc.status,
      ]),
    );
  }

  protected pillClass(status: DeliveryChallanStatus): string {
    switch (status) {
      case 'delivered':
      case 'invoiced':
        return 'pill green';
      case 'dispatched':
      case 'in_transit':
        return 'pill blue';
      case 'cancelled':
        return 'pill red';
      default:
        return 'pill';
    }
  }

  private resetSourceFields(): void {
    this.formCustomerId.set('');
    this.formAddress.set('');
    this.formItems.set([]);
  }

  protected setQuantity(index: number, value: number | null): void {
    this.formItems.update((items) => items.map((item, i) =>
      i === index ? { ...item, dispatchedQty: value ?? 0 } : item,
    ));
  }

  protected canSaveChallan(): boolean {
    const items = this.formItems();
    const completeItems = items.length > 0 && items.every((item) =>
      !!item.itemName.trim() && Number.isFinite(item.dispatchedQty) && item.dispatchedQty >= 0.001,
    );
    return !!this.formCustomerId() && (this.editingId() !== null || completeItems);
  }
}
