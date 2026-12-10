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
  ProductionOrderRecord,
  ProductionReceiptHandoffStatus,
  ProductionReceiptPayload,
  ProductionReceiptRecord,
} from '../../../interface/manufacturing';
import {
  ManufacturingApiService,
  manufacturingError,
} from '../../../services/manufacturing-api.service';
import { dateSorts, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDate, formatQty, todayIsoDate } from '../../../utils/format';
import { UNIT_OPTIONS, formatStatusLabel, statusTone } from '../manufacturing-ui';

@Component({
  selector: 'app-production-receipts',
  standalone: false,
  templateUrl: './production-receipts.component.html',
  styleUrl: './production-receipts.component.scss',
})
export class ProductionReceiptsComponent implements OnInit {
  private readonly api = inject(ManufacturingApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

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

  protected readonly receipts = signal<ProductionReceiptRecord[]>([]);
  protected readonly orders = signal<ProductionOrderRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<ProductionReceiptRecord>(
    (row) => row.receiptDate || row.createdAt,
    highestFirst<ProductionReceiptRecord>('Highest produced qty', (row) => row.producedQty),
  );

  protected readonly selected = signal<ProductionReceiptRecord | null>(null);
  protected readonly deleteTarget = signal<ProductionReceiptRecord | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formOrderId = signal('');
  protected readonly formBatchNumber = signal('');
  protected readonly formProducedQty = signal(0);
  protected readonly formUnit = signal('kg');
  protected readonly formReceiptDate = signal(todayIsoDate());
  protected readonly formReceivedBy = signal('');
  protected readonly formNotes = signal('');

  protected readonly eligibleOrders = computed(() =>
    this.orders().filter((o) => o.status === 'planned' || o.status === 'in_progress'),
  );

  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select active Production Order…' },
    ...this.eligibleOrders().map((o) => ({
      value: o._id,
      label: `${o.orderNumber} — ${o.productName} (${this.qtyFmt(o.completedQty)}/${this.qtyFmt(o.targetQty)} ${o.unit})`,
    })),
  ]);

  protected readonly selectedFormOrder = computed(
    () => this.orders().find((o) => o._id === this.formOrderId()) ?? null,
  );

  protected readonly statusTabs = computed(() => {
    const rows = this.receipts();
    const count = (status: ProductionReceiptHandoffStatus) =>
      rows.filter((r) => r.handoffStatus === status).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'pending_qc', label: 'Pending QC', count: count('pending_qc') },
      { key: 'qc_released', label: 'QC Released', count: count('qc_released') },
      { key: 'qc_rejected', label: 'QC Rejected', count: count('qc_rejected') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.receipts().filter((row) => {
      if (st !== 'all' && row.handoffStatus !== st) return false;
      if (!q) return true;
      return (
        row.receiptNumber.toLowerCase().includes(q) ||
        row.productionOrderNumber.toLowerCase().includes(q) ||
        row.productSku.toLowerCase().includes(q) ||
        row.productName.toLowerCase().includes(q) ||
        row.batchNumber.toLowerCase().includes(q) ||
        (row.qcNumber || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.receipts();
    const totalQty = rows.reduce((sum, r) => sum + r.producedQty, 0);
    const pendingQc = rows.filter((r) => r.handoffStatus === 'pending_qc');
    const released = rows.filter((r) => r.handoffStatus === 'qc_released');
    const rejected = rows.filter((r) => r.handoffStatus === 'qc_rejected');
    return {
      total: rows.length,
      totalQty,
      pendingCount: pendingQc.length,
      pendingQty: pendingQc.reduce((sum, r) => sum + r.producedQty, 0),
      releasedCount: released.length,
      releasedQty: released.reduce((sum, r) => sum + r.producedQty, 0),
      rejectedCount: rejected.length,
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
    const orderIdParam = this.route.snapshot.queryParamMap.get('productionOrderId');
    this.loadAll(orderIdParam ?? undefined);
  }

  protected loadAll(preselectOrderId?: string): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      receipts: this.api.listProductionReceipts(),
      orders: this.api.listProductionOrders(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ receipts, orders }) => {
          this.receipts.set(receipts);
          this.orders.set(orders);
          if (this.selected()) {
            this.selected.set(receipts.find((r) => r._id === this.selected()?._id) ?? null);
          }
          if (preselectOrderId) {
            const matchOrder = orders.find((o) => o._id === preselectOrderId);
            if (matchOrder) this.searchTerm.set(matchOrder.orderNumber);
          }
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected openCreate(): void {
    const firstOrder = this.eligibleOrders()[0];
    this.editingId.set(null);
    this.editingNumber.set('');
    this.modalError.set('');
    this.formReceiptDate.set(todayIsoDate());
    this.formReceivedBy.set('');
    this.formNotes.set('');
    this.onOrderChange(firstOrder?._id ?? '');
    this.editorOpen.set(true);
  }

  protected openEdit(receipt: ProductionReceiptRecord): void {
    this.editingId.set(receipt._id);
    this.editingNumber.set(receipt.receiptNumber);
    this.modalError.set('');
    this.formOrderId.set(receipt.productionOrderId);
    this.formBatchNumber.set(receipt.batchNumber);
    this.formProducedQty.set(receipt.producedQty);
    this.formUnit.set(receipt.unit || 'kg');
    this.formReceiptDate.set(
      receipt.receiptDate ? receipt.receiptDate.slice(0, 10) : todayIsoDate(),
    );
    this.formReceivedBy.set(receipt.receivedBy || '');
    this.formNotes.set(receipt.notes || '');
    this.editorOpen.set(true);
  }

  protected onOrderChange(orderId: string): void {
    this.formOrderId.set(orderId);
    if (this.editingId()) return;

    const order = this.orders().find((o) => o._id === orderId);
    if (!order) {
      this.formBatchNumber.set('');
      this.formProducedQty.set(0);
      this.formUnit.set('kg');
      return;
    }
    const remaining = Math.max(1, order.targetQty - order.completedQty);
    const seq = this.receipts().filter((r) => r.productionOrderId === orderId).length + 1;
    const dateStamp = todayIsoDate().replace(/-/g, '').slice(2);
    this.formBatchNumber.set(`${order.productSku}-${dateStamp}-${String(seq).padStart(2, '0')}`);
    this.formProducedQty.set(remaining);
    this.formUnit.set(order.unit || 'kg');
  }

  protected saveReceipt(): void {
    const productionOrderId = this.formOrderId();
    const batchNumber = this.formBatchNumber().trim().toUpperCase();
    const producedQty = Number(this.formProducedQty());

    if (!productionOrderId) {
      this.modalError.set('Select an active Production Order.');
      return;
    }
    if (!batchNumber) {
      this.modalError.set('Batch number is required for traceability.');
      return;
    }
    if (!Number.isFinite(producedQty) || producedQty <= 0) {
      this.modalError.set('Produced quantity must be greater than zero.');
      return;
    }

    const payload: ProductionReceiptPayload = {
      productionOrderId,
      batchNumber,
      producedQty,
      unit: this.formUnit().trim() || 'kg',
      receiptDate: this.formReceiptDate() || undefined,
      receivedBy: this.formReceivedBy().trim() || undefined,
      notes: this.formNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id
      ? this.api.updateProductionReceipt(id, payload)
      : this.api.createProductionReceipt(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          const qcInfo = saved.qcNumber ? ` (QC ${saved.qcNumber} created in Pending QC)` : '';
          this.notice.set(`Production Receipt ${saved.receiptNumber} recorded${qcInfo}.`);
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(manufacturingError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteProductionReceipt(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Production Receipt ${target.receiptNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected openQualityControl(): void {
    this.selected.set(null);
    void this.router.navigate(['/finished-goods/quality-control']);
  }

  protected exportCsv(): void {
    const headers = [
      'Receipt #',
      'Production Order',
      'Product SKU',
      'Product Name',
      'Batch Number',
      'Produced Qty',
      'Receipt Date',
      'QC Number',
      'Handoff Status',
    ];
    const rows = this.filtered().map((r) => [
      r.receiptNumber,
      r.productionOrderNumber,
      r.productSku,
      r.productName,
      r.batchNumber,
      `${r.producedQty} ${r.unit}`,
      this.dateFmt(r.receiptDate),
      r.qcNumber || '',
      this.statusLabel(r.handoffStatus),
    ]);
    downloadCsv(`production-receipts-${todayIsoDate()}.csv`, headers, rows);
  }
}
