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
  QcStatus,
  SalesOrderRecord,
  WorkOrderItem,
  WorkOrderPriority,
  WorkOrderRecord,
  WorkOrderStatus,
  WorkOrderType,
} from '../../../interface/sales';
import { OthersApiService } from '../../../services/others-api.service';
import { SalesApiService, salesError } from '../../../services/sales-api.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, todayIsoDate } from '../../../utils/format';
import { alphabetical, dateSorts, earliestUpcoming } from '../../../shared/list-sort';

@Component({
  selector: 'app-work-orders',
  standalone: false,
  templateUrl: './work-orders.component.html',
  styleUrl: './work-orders.component.scss',
})
export class WorkOrdersComponent implements OnInit {
  private readonly api = inject(SalesApiService);
  private readonly othersApi = inject(OthersApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private prefillHandled = false;

  protected readonly dateFmt = formatDate;
  protected readonly kettles = [
    '12 MT Kettle - K1',
    '12 MT Kettle - K2',
    '1 MT Kettle - K3',
    'Blending Tank - B1',
    'Drum Packing Line',
  ];
  protected readonly kettleOptions: readonly SelectOption[] = this.kettles.map((k) => ({
    value: k,
    label: k,
  }));
  protected readonly orderTypeOptions: readonly SelectOption[] = [
    { value: 'make_to_order', label: 'Make to Order' },
    { value: 'make_to_stock', label: 'Make to Stock' },
    { value: 'rework', label: 'Rework Batch' },
  ];
  protected readonly priorityOptions: readonly SelectOption[] = [
    { value: 'low', label: 'Low' },
    { value: 'normal', label: 'Normal' },
    { value: 'high', label: 'High', badge: 'High', badgeTone: 'amber' },
    { value: 'urgent', label: 'Urgent', badge: 'Urgent', badgeTone: 'amber' },
  ];
  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Standalone (Make-to-Stock / Rework)' },
    ...this.orders().map((so) => ({
      value: so._id,
      label: `${so.orderNumber} — ${so.customerSnapshot.name}`,
    })),
  ]);
  protected readonly catalogOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Custom…' },
    ...this.catalog().map((c) => ({ value: c._id, label: `${c.sku} — ${c.name}` })),
  ]);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly workOrders = signal<WorkOrderRecord[]>([]);
  protected readonly orders = signal<SalesOrderRecord[]>([]);
  protected readonly catalog = signal<CatalogItemRecord[]>([]);

  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<WorkOrderRecord>(
    (row) => row.plannedStartDate,
    earliestUpcoming<WorkOrderRecord>('Planned start soon', (row) => row.plannedStartDate),
    alphabetical<WorkOrderRecord>('Kettle or line A–Z', (row) => row.kettleOrLine),
  );
  protected readonly selected = signal<WorkOrderRecord | null>(null);
  protected readonly deleteTarget = signal<WorkOrderRecord | null>(null);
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
  protected readonly formCustomerName = signal('');
  protected readonly formOrderType = signal<WorkOrderType>('make_to_order');
  protected readonly formKettle = signal('');
  protected readonly formBatch = signal('');
  protected readonly formSupervisor = signal('');
  protected readonly formStartDate = signal(todayIsoDate());
  protected readonly formEndDate = signal('');
  protected readonly formPriority = signal<WorkOrderPriority>('normal');
  protected readonly formInstructions = signal('');
  protected readonly formDelayReason = signal('');
  protected readonly formNotes = signal('');
  protected readonly formItems = signal<WorkOrderItem[]>([]);

  protected readonly statusTabs = computed(() => {
    const rows = this.workOrders();
    const count = (s: WorkOrderStatus) => rows.filter((r) => r.status === s).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'planned', label: 'Planned', count: count('planned') },
      { key: 'released', label: 'Released', count: count('released') },
      { key: 'in_progress', label: 'In Progress', count: count('in_progress') },
      { key: 'qc_pending', label: 'QC Pending', count: count('qc_pending') },
      { key: 'completed', label: 'Completed', count: count('completed') },
      { key: 'on_hold', label: 'On Hold', count: count('on_hold') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.workOrders().filter((w) => {
      if (st !== 'all' && w.status !== st) return false;
      if (!q) return true;
      return (
        w.workOrderNumber.toLowerCase().includes(q) ||
        w.salesOrderNumber.toLowerCase().includes(q) ||
        w.batchNumber.toLowerCase().includes(q) ||
        w.kettleOrLine.toLowerCase().includes(q) ||
        w.customerName.toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.workOrders();
    return {
      planned: rows.filter((r) => r.status === 'planned' || r.status === 'released').length,
      inProgress: rows.filter((r) => r.status === 'in_progress').length,
      qcPending: rows.filter((r) => r.status === 'qc_pending' || r.qcStatus === 'pending').length,
      completed: rows.filter((r) => r.status === 'completed').length,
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
      workOrders: this.othersApi.listWorkOrders(),
      orders: this.api.listOrders(),
      catalog: this.api.listCatalog(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ workOrders, orders, catalog }) => {
          this.workOrders.set(workOrders);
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
            this.selected.set(workOrders.find((w) => w._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openCreate(prefillOrderId = ''): void {
    this.editingId.set(null);
    this.editingNumber.set('');
    this.formSalesOrderId.set(prefillOrderId);
    this.formOrderType.set(prefillOrderId ? 'make_to_order' : 'make_to_stock');
    this.formKettle.set('');
    this.formBatch.set('');
    this.formSupervisor.set('');
    this.formStartDate.set(todayIsoDate());
    this.formEndDate.set('');
    this.formPriority.set('normal');
    this.formInstructions.set('');
    this.formDelayReason.set('');
    this.formNotes.set('');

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

  protected openEdit(w: WorkOrderRecord, event?: Event): void {
    event?.stopPropagation();
    this.editingId.set(w._id);
    this.editingNumber.set(w.workOrderNumber);
    this.formSalesOrderId.set(w.salesOrderId || '');
    this.formCustomerName.set(w.customerName);
    this.formOrderType.set(w.orderType);
    this.formKettle.set(w.kettleOrLine);
    this.formBatch.set(w.batchNumber);
    this.formSupervisor.set(w.supervisorName);
    this.formStartDate.set(w.plannedStartDate.slice(0, 10));
    this.formEndDate.set(w.plannedEndDate ? w.plannedEndDate.slice(0, 10) : '');
    this.formPriority.set(w.priority);
    this.formInstructions.set(w.instructions);
    this.formDelayReason.set(w.delayReason);
    this.formNotes.set(w.notes);
    this.formItems.set(w.items.map((i) => ({ ...i })));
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
    this.formOrderType.set('make_to_order');
    this.formCustomerName.set(so.customerSnapshot.name);
    this.formPriority.set(so.priority);
    this.formItems.set(
      so.items.filter((item) => item.quantity - (item.producedQty ?? 0) >= 0.001).map((item) => ({
        catalogItemId: item.catalogItemId,
        sku: item.sku,
        itemName: item.itemName,
        gradeCode: item.sku,
        unit: item.unit,
        plannedQty: item.quantity - (item.producedQty ?? 0),
        completedQty: 0,
        rejectedQty: 0,
        targetSpecs: '',
      })),
    );
  }

  protected pickCatalogItem(index: number, catId: string): void {
    const cat = this.catalog().find((c) => c._id === catId);
    if (!cat) return;
    const next = this.formItems().map((item, i) =>
      i === index
        ? {
            ...item,
            catalogItemId: cat._id,
            sku: cat.sku,
            itemName: cat.name,
            gradeCode: cat.gradeCode,
            unit: cat.unit,
          }
        : item,
    );
    this.formItems.set(next);
  }

  protected addItem(): void {
    this.formItems.update((list) => [
      ...list,
      {
        sku: '',
        itemName: '',
        gradeCode: '',
        unit: '',
        plannedQty: 0,
        completedQty: 0,
        rejectedQty: 0,
        targetSpecs: '',
      },
    ]);
  }

  protected removeItem(idx: number): void {
    this.formItems.update((list) => list.filter((_, i) => i !== idx));
  }

  protected saveWorkOrder(): void {
    if (this.saving()) return;
    if (!this.canSaveWorkOrder()) {
      this.error.set('Include at least one production item.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const editId = this.editingId();
    const payload = {
      orderType: this.formOrderType(),
      kettleOrLine: this.formKettle(),
      batchNumber: this.formBatch().trim(),
      supervisorName: this.formSupervisor().trim(),
      plannedStartDate: this.formStartDate(),
      plannedEndDate: this.formEndDate() || undefined,
      priority: this.formPriority(),
      items: this.formItems(),
      instructions: this.formInstructions(),
      delayReason: this.formDelayReason(),
      notes: this.formNotes(),
    };

    const req$ = editId
      ? this.othersApi.updateWorkOrder(editId, payload)
      : this.othersApi.createWorkOrder({
          ...payload,
          salesOrderId: this.formSalesOrderId() || undefined,
          customerName: this.formCustomerName().trim() || 'Internal Stock',
          status: 'released',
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
              message: `You are now in Work Orders — Created ${saved.workOrderNumber} from ${src.sourceLabel}.`,
              backLabel: src.backLabel,
              backRoute: src.backRoute,
            });
            this.notice.set('');
          } else {
            this.notice.set(
              editId
                ? `Updated Work Order ${saved.workOrderNumber}.`
                : `Created Work Order ${saved.workOrderNumber} (Batch ${saved.batchNumber}).`,
            );
          }
          this.selected.set(saved);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected updateStatus(w: WorkOrderRecord, status: WorkOrderStatus): void {
    this.saving.set(true);
    this.error.set('');
    this.othersApi
      .updateWorkOrderStatus(w._id, { status })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `Work Order ${updated.workOrderNumber} marked as ${updated.status.replace('_', ' ')}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected updateQc(w: WorkOrderRecord, qcStatus: QcStatus): void {
    this.saving.set(true);
    this.othersApi
      .updateWorkOrderQc(w._id, qcStatus)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `QC status for ${updated.workOrderNumber} updated to ${updated.qcStatus}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected requestDelete(w: WorkOrderRecord, event?: Event): void {
    event?.stopPropagation();
    this.deleteTarget.set(w);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.othersApi
      .deleteWorkOrder(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleteTarget.set(null);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.notice.set(`Deleted Work Order ${target.workOrderNumber}.`);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.deleteTarget.set(null);
          this.error.set(salesError(err));
        },
      });
  }

  protected exportCsv(): void {
    downloadCsv(
      `work-orders-${todayIsoDate()}.csv`,
      [
        'Work Order #',
        'Batch #',
        'Kettle / Line',
        'Sales Order #',
        'Customer',
        'Start Date',
        'QC',
        'Status',
      ],
      this.filtered().map((w) => [
        w.workOrderNumber,
        w.batchNumber,
        w.kettleOrLine,
        w.salesOrderNumber || 'Stock',
        w.customerName,
        this.dateFmt(w.plannedStartDate),
        w.qcStatus,
        w.status,
      ]),
    );
  }

  protected pillClass(status: WorkOrderStatus): string {
    switch (status) {
      case 'completed':
        return 'pill green';
      case 'in_progress':
      case 'qc_pending':
        return 'pill amber';
      case 'released':
        return 'pill blue';
      case 'on_hold':
      case 'cancelled':
        return 'pill red';
      default:
        return 'pill';
    }
  }

  private resetSourceFields(): void {
    this.formCustomerName.set('');
    this.formOrderType.set('make_to_stock');
    this.formPriority.set('normal');
    this.formItems.set([]);
  }

  protected setQuantity(index: number, value: number | null): void {
    this.formItems.update((items) => items.map((item, i) =>
      i === index ? { ...item, plannedQty: value ?? 0 } : item,
    ));
  }

  protected canSaveWorkOrder(): boolean {
    const items = this.formItems();
    const completeItems = items.length > 0 && items.every((item) =>
      !!item.itemName.trim() && Number.isFinite(item.plannedQty) && item.plannedQty >= 0.001,
    );
    return !!this.formKettle() && (this.formOrderType() !== 'make_to_order' || !!this.formSalesOrderId()) && completeItems;
  }

  protected canComplete(w: WorkOrderRecord): boolean {
    return w.qcStatus === 'passed' && w.items.some((item) => item.completedQty > 0) &&
      w.items.every((item) => item.rejectedQty <= item.completedQty);
  }
}
