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
import { Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import type {
  BillOfMaterialRecord,
  ProductionOrderPayload,
  ProductionOrderRecord,
  ProductionOrderStatus,
} from '../../../interface/manufacturing';
import {
  ManufacturingApiService,
  manufacturingError,
} from '../../../services/manufacturing-api.service';
import { dateSorts, earliestUpcoming, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import {
  downloadCsv,
  formatDate,
  formatMoney,
  formatQty,
  todayIsoDate,
} from '../../../utils/format';
import { UNIT_OPTIONS, formatStatusLabel, statusTone } from '../manufacturing-ui';

interface PendingOrderStatusAction {
  order: ProductionOrderRecord;
  nextStatus: ProductionOrderStatus;
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
}

@Component({
  selector: 'app-production-orders',
  standalone: false,
  templateUrl: './production-orders.component.html',
  styleUrl: './production-orders.component.scss',
})
export class ProductionOrdersComponent implements OnInit {
  private readonly api = inject(ManufacturingApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly toneOf = statusTone;
  protected readonly statusLabel = formatStatusLabel;
  protected readonly unitOptions = UNIT_OPTIONS;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly orders = signal<ProductionOrderRecord[]>([]);
  protected readonly boms = signal<BillOfMaterialRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<ProductionOrderRecord>(
    (row) => row.scheduledStartDate || row.createdAt,
    earliestUpcoming<ProductionOrderRecord>('Due soon', (row) => row.scheduledEndDate),
    highestFirst<ProductionOrderRecord>('Highest target qty', (row) => row.targetQty),
    highestFirst<ProductionOrderRecord>('Highest material cost', (row) => row.issuedMaterialCost),
  );

  protected readonly selected = signal<ProductionOrderRecord | null>(null);
  protected readonly deleteTarget = signal<ProductionOrderRecord | null>(null);
  protected readonly pendingStatus = signal<PendingOrderStatusAction | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly editingStatus = signal<ProductionOrderStatus>('planned');
  protected readonly formBomId = signal('');
  protected readonly formTargetQty = signal(1000);
  protected readonly formUnit = signal('kg');
  protected readonly formStartDate = signal(todayIsoDate());
  protected readonly formEndDate = signal(todayIsoDate(3));
  protected readonly formKettle = signal('');
  protected readonly formSupervisor = signal('');
  protected readonly formNotes = signal('');

  protected readonly activeBoms = computed(() => this.boms().filter((b) => b.status === 'active'));

  protected readonly bomOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select active BOM…' },
    ...this.activeBoms().map((b) => ({
      value: b._id,
      label: `${b.bomCode} v${b.version} — ${b.productName} (${b.productSku})`,
    })),
  ]);

  protected readonly selectedFormBom = computed(
    () => this.boms().find((b) => b._id === this.formBomId()) ?? null,
  );

  protected readonly selectedOrderBom = computed(() => {
    const order = this.selected();
    if (!order) return null;
    return this.boms().find((b) => b._id === order.bomId) ?? null;
  });

  protected readonly statusTabs = computed(() => {
    const rows = this.orders();
    const count = (status: ProductionOrderStatus) => rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'planned', label: 'Planned', count: count('planned') },
      { key: 'in_progress', label: 'In Progress', count: count('in_progress') },
      { key: 'completed', label: 'Completed', count: count('completed') },
      { key: 'cancelled', label: 'Cancelled', count: count('cancelled') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.orders().filter((order) => {
      if (st !== 'all' && order.status !== st) return false;
      if (!q) return true;
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.bomCode.toLowerCase().includes(q) ||
        order.productSku.toLowerCase().includes(q) ||
        order.productName.toLowerCase().includes(q) ||
        (order.kettleOrLine || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.orders();
    const planned = rows.filter((r) => r.status === 'planned').length;
    const active = rows.filter((r) => r.status === 'in_progress').length;
    const completed = rows.filter((r) => r.status === 'completed').length;
    const totalIssuedCost = rows
      .filter((r) => r.status !== 'cancelled')
      .reduce((sum, r) => sum + (r.issuedMaterialCost || 0), 0);
    return { planned, active, completed, totalIssuedCost, total: rows.length };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.pendingStatus()) return;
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
      orders: this.api.listProductionOrders(),
      boms: this.api.listBoms(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ orders, boms }) => {
          this.orders.set(orders);
          this.boms.set(boms);
          if (this.selected()) {
            this.selected.set(orders.find((o) => o._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected openCreate(): void {
    const firstBom = this.activeBoms()[0];
    this.editingId.set(null);
    this.editingNumber.set('');
    this.editingStatus.set('planned');
    this.modalError.set('');
    this.formBomId.set(firstBom?._id ?? '');
    this.formTargetQty.set(firstBom?.outputQty ?? 1000);
    this.formUnit.set(firstBom?.outputUnit ?? 'kg');
    this.formStartDate.set(todayIsoDate());
    this.formEndDate.set(todayIsoDate(3));
    this.formKettle.set('Reactor Kettle K-1');
    this.formSupervisor.set('');
    this.formNotes.set('');
    this.editorOpen.set(true);
  }

  protected openEdit(order: ProductionOrderRecord): void {
    this.editingId.set(order._id);
    this.editingNumber.set(order.orderNumber);
    this.editingStatus.set(order.status);
    this.modalError.set('');
    this.formBomId.set(order.bomId);
    this.formTargetQty.set(order.targetQty);
    this.formUnit.set(order.unit || 'kg');
    this.formStartDate.set(order.scheduledStartDate ? order.scheduledStartDate.slice(0, 10) : '');
    this.formEndDate.set(order.scheduledEndDate ? order.scheduledEndDate.slice(0, 10) : '');
    this.formKettle.set(order.kettleOrLine || '');
    this.formSupervisor.set(order.supervisorName || '');
    this.formNotes.set(order.notes || '');
    this.editorOpen.set(true);
  }

  protected onBomChange(bomId: string): void {
    this.formBomId.set(bomId);
    const bom = this.boms().find((b) => b._id === bomId);
    if (bom) {
      this.formUnit.set(bom.outputUnit || 'kg');
      if (!this.editingId()) {
        this.formTargetQty.set(bom.outputQty);
      }
    }
  }

  protected scaledQty(qtyPerBatch: number, bom: BillOfMaterialRecord, targetQty: number): number {
    if (!bom.outputQty || bom.outputQty <= 0) return qtyPerBatch;
    return (qtyPerBatch * targetQty) / bom.outputQty;
  }

  protected progressPct(order: ProductionOrderRecord): number {
    if (!order.targetQty || order.targetQty <= 0) return 0;
    return Math.min(100, Math.round((order.completedQty / order.targetQty) * 100));
  }

  protected canEdit(order: ProductionOrderRecord): boolean {
    return order.status === 'planned' || order.status === 'in_progress';
  }

  protected saveOrder(): void {
    const bomId = this.formBomId();
    const targetQty = Number(this.formTargetQty());
    const startDate = this.formStartDate();
    const endDate = this.formEndDate();

    if (!bomId) {
      this.modalError.set('Select an active Bill of Materials before saving.');
      return;
    }
    if (!Number.isFinite(targetQty) || targetQty <= 0) {
      this.modalError.set('Target quantity must be greater than zero.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      this.modalError.set('Scheduled end date cannot be earlier than the scheduled start date.');
      return;
    }

    const payload: ProductionOrderPayload = {
      bomId,
      targetQty,
      unit: this.formUnit().trim() || 'kg',
      scheduledStartDate: startDate || undefined,
      scheduledEndDate: endDate || undefined,
      kettleOrLine: this.formKettle().trim() || undefined,
      supervisorName: this.formSupervisor().trim() || undefined,
      notes: this.formNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id
      ? this.api.updateProductionOrder(id, payload)
      : this.api.createProductionOrder(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Production Order ${saved.orderNumber} saved.`);
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(manufacturingError(err)),
      });
  }

  protected requestStatusChange(
    order: ProductionOrderRecord,
    nextStatus: ProductionOrderStatus,
  ): void {
    const titles: Record<ProductionOrderStatus, string> = {
      planned: `Reset ${order.orderNumber} to Planned?`,
      in_progress: `Start Production for ${order.orderNumber}?`,
      completed: `Complete ${order.orderNumber}?`,
      cancelled: `Cancel ${order.orderNumber}?`,
    };
    const messages: Record<ProductionOrderStatus, string> = {
      planned: `Move ${order.orderNumber} back to Planned status?`,
      in_progress: `Start batch execution for ${order.orderNumber} (${order.productName})?`,
      completed: `Mark ${order.orderNumber} as Completed? Completed qty is ${this.qtyFmt(order.completedQty)} / ${this.qtyFmt(order.targetQty)} ${order.unit}.`,
      cancelled: `Cancel ${order.orderNumber}? Cancelled orders cannot accept new material issues or production receipts.`,
    };
    const confirmLabels: Record<ProductionOrderStatus, string> = {
      planned: 'Move to Planned',
      in_progress: 'Start Production',
      completed: 'Mark Completed',
      cancelled: 'Cancel Order',
    };

    this.pendingStatus.set({
      order,
      nextStatus,
      title: titles[nextStatus],
      message: messages[nextStatus],
      confirmLabel: confirmLabels[nextStatus],
      tone: nextStatus === 'cancelled' ? 'danger' : 'primary',
    });
  }

  protected confirmStatusChange(): void {
    const action = this.pendingStatus();
    if (!action) return;
    this.saving.set(true);
    this.api
      .updateProductionOrderStatus(action.order._id, action.nextStatus)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.pendingStatus.set(null);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `Production Order ${updated.orderNumber} updated to ${this.statusLabel(updated.status)}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteProductionOrder(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Production Order ${target.orderNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected navigateToChild(subRoute: string, productionOrderId: string): void {
    this.selected.set(null);
    void this.router.navigate(['/manufacturing', subRoute], {
      queryParams: { productionOrderId },
    });
  }

  protected exportCsv(): void {
    const headers = [
      'Order #',
      'BOM',
      'Product SKU',
      'Product Name',
      'Target Qty',
      'Completed Qty',
      'Scrap Qty',
      'Issued Cost',
      'Start Date',
      'End Date',
      'Kettle / Line',
      'Status',
    ];
    const rows = this.filtered().map((o) => [
      o.orderNumber,
      `${o.bomCode} v${o.bomVersion}`,
      o.productSku,
      o.productName,
      `${o.targetQty} ${o.unit}`,
      `${o.completedQty} ${o.unit}`,
      `${o.scrapQty} ${o.unit}`,
      o.issuedMaterialCost,
      o.scheduledStartDate ? this.dateFmt(o.scheduledStartDate) : '',
      o.scheduledEndDate ? this.dateFmt(o.scheduledEndDate) : '',
      o.kettleOrLine || '',
      this.statusLabel(o.status),
    ]);
    downloadCsv(`production-orders-${todayIsoDate()}.csv`, headers, rows);
  }
}
