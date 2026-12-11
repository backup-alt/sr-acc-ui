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
import { ActivatedRoute } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import type {
  ProductionOrderRecord,
  ProductionReceiptRecord,
  WastageScrapDisposition,
  WastageScrapPayload,
  WastageScrapReason,
  WastageScrapRecord,
} from '../../../interface/manufacturing';
import {
  ManufacturingApiService,
  manufacturingError,
} from '../../../services/manufacturing-api.service';
import { dateSorts, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import {
  downloadCsv,
  formatDate,
  formatMoney,
  formatQty,
  todayIsoDate,
} from '../../../utils/format';
import {
  SCRAP_DISPOSITION_OPTIONS,
  SCRAP_REASON_LABELS,
  SCRAP_REASON_OPTIONS,
  UNIT_OPTIONS,
  formatStatusLabel,
  statusTone,
} from '../../manufacturing/manufacturing-ui';

@Component({
  selector: 'app-wastage-scrap',
  standalone: false,
  templateUrl: './wastage-scrap.component.html',
  styleUrl: './wastage-scrap.component.scss',
})
export class WastageScrapComponent implements OnInit {
  private readonly api = inject(ManufacturingApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly toneOf = statusTone;
  protected readonly statusLabel = formatStatusLabel;
  protected readonly reasonLabels = SCRAP_REASON_LABELS;
  protected readonly reasonOptions = SCRAP_REASON_OPTIONS;
  protected readonly dispositionOptions = SCRAP_DISPOSITION_OPTIONS;
  protected readonly unitOptions = UNIT_OPTIONS;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly records = signal<WastageScrapRecord[]>([]);
  protected readonly orders = signal<ProductionOrderRecord[]>([]);
  protected readonly receipts = signal<ProductionReceiptRecord[]>([]);
  protected readonly dispositionFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<WastageScrapRecord>(
    (row) => row.recordedDate || row.createdAt,
    highestFirst<WastageScrapRecord>('Highest net loss', (row) => row.netLossCost),
    highestFirst<WastageScrapRecord>('Highest scrap qty', (row) => row.scrapQty),
  );

  protected readonly selected = signal<WastageScrapRecord | null>(null);
  protected readonly deleteTarget = signal<WastageScrapRecord | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formOrderId = signal('');
  protected readonly formReceiptId = signal('');
  protected readonly formCode = signal('');
  protected readonly formName = signal('');
  protected readonly formScrapQty = signal(1);
  protected readonly formUnit = signal('kg');
  protected readonly formReason = signal<WastageScrapReason>('process_loss');
  protected readonly formDisposition = signal<WastageScrapDisposition>('disposed');
  protected readonly formUnitCost = signal(0);
  protected readonly formRecoveryValue = signal(0);
  protected readonly formRecordedBy = signal('');
  protected readonly formRecordedDate = signal(todayIsoDate());
  protected readonly formNotes = signal('');

  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select Production Order…' },
    ...this.orders()
      .filter((o) => o.status !== 'cancelled')
      .map((o) => ({
        value: o._id,
        label: `${o.orderNumber} — ${o.productName} (${o.productSku})`,
      })),
  ]);

  protected readonly receiptOptions = computed<SelectOption[]>(() => {
    const orderId = this.formOrderId();
    const matching = this.receipts().filter((r) => !orderId || r.productionOrderId === orderId);
    return [
      { value: '', label: 'None (general batch loss)' },
      ...matching.map((r) => ({
        value: r._id,
        label: `${r.receiptNumber} · Batch ${r.batchNumber} (${this.qtyFmt(r.producedQty)} ${r.unit})`,
      })),
    ];
  });

  protected readonly liveGrossScrapCost = computed(
    () => (Number(this.formScrapQty()) || 0) * (Number(this.formUnitCost()) || 0),
  );

  protected readonly liveNetLossCost = computed(() =>
    Math.max(0, this.liveGrossScrapCost() - (Number(this.formRecoveryValue()) || 0)),
  );

  protected readonly selectedOrderReconciliation = computed(() => {
    const rec = this.selected();
    if (!rec) return null;
    const order = this.orders().find((o) => o._id === rec.productionOrderId);
    if (!order) return null;
    const orderScrap = this.records()
      .filter((r) => r.productionOrderId === order._id)
      .reduce((sum, r) => sum + r.scrapQty, 0);
    const totalAccounted = order.completedQty + orderScrap;
    const yieldPct =
      totalAccounted > 0 ? Math.round((order.completedQty / totalAccounted) * 1000) / 10 : 0;
    const targetAchievementPct =
      order.targetQty > 0 ? Math.round((order.completedQty / order.targetQty) * 1000) / 10 : 0;
    return {
      order,
      orderScrap,
      yieldPct,
      targetAchievementPct,
    };
  });

  protected readonly dispositionTabs = computed(() => {
    const rows = this.records();
    const count = (disposition: WastageScrapDisposition) =>
      rows.filter((r) => r.disposition === disposition).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'disposed', label: 'Disposed', count: count('disposed') },
      { key: 'rework', label: 'Rework', count: count('rework') },
      { key: 'recycled', label: 'Recycled', count: count('recycled') },
    ];
  });

  protected readonly filtered = computed(() => {
    const disp = this.dispositionFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.records().filter((row) => {
      if (disp !== 'all' && row.disposition !== disp) return false;
      if (!q) return true;
      return (
        row.scrapNumber.toLowerCase().includes(q) ||
        row.productionOrderNumber.toLowerCase().includes(q) ||
        row.materialOrProductCode.toLowerCase().includes(q) ||
        row.materialOrProductName.toLowerCase().includes(q) ||
        this.reasonText(row.reason).toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.records();
    const totalScrapQty = rows.reduce((sum, r) => sum + r.scrapQty, 0);
    const grossCost = rows.reduce((sum, r) => sum + r.scrapCost, 0);
    const recoveryValue = rows.reduce((sum, r) => sum + r.recoveryValue, 0);
    const netLossCost = rows.reduce((sum, r) => sum + r.netLossCost, 0);
    const activeOrders = this.orders().filter((o) => o.status !== 'cancelled');
    const totalCompleted = activeOrders.reduce((sum, o) => sum + o.completedQty, 0);
    const denom = totalCompleted + totalScrapQty;
    const avgYieldPct = denom > 0 ? Math.round((totalCompleted / denom) * 1000) / 10 : 100;
    return {
      total: rows.length,
      totalScrapQty,
      grossCost,
      recoveryValue,
      netLossCost,
      avgYieldPct,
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
      records: this.api.listWastageScrap(),
      orders: this.api.listProductionOrders(),
      receipts: this.api.listProductionReceipts(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ records, orders, receipts }) => {
          this.records.set(records);
          this.orders.set(orders);
          this.receipts.set(receipts);
          if (this.selected()) {
            this.selected.set(records.find((r) => r._id === this.selected()?._id) ?? null);
          }
          if (preselectOrderId) {
            const matchOrder = orders.find((o) => o._id === preselectOrderId);
            if (matchOrder) this.searchTerm.set(matchOrder.orderNumber);
          }
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected reasonText(reason: string): string {
    return this.reasonLabels[reason] ?? reason;
  }

  protected openCreate(): void {
    const firstOrder = this.orders().find((o) => o.status !== 'cancelled');
    this.editingId.set(null);
    this.editingNumber.set('');
    this.modalError.set('');
    this.formReceiptId.set('');
    this.formScrapQty.set(1);
    this.formReason.set('process_loss');
    this.formDisposition.set('disposed');
    this.formUnitCost.set(0);
    this.formRecoveryValue.set(0);
    this.formRecordedBy.set('');
    this.formRecordedDate.set(todayIsoDate());
    this.formNotes.set('');
    this.onOrderChange(firstOrder?._id ?? '');
    this.editorOpen.set(true);
  }

  protected openEdit(row: WastageScrapRecord): void {
    this.editingId.set(row._id);
    this.editingNumber.set(row.scrapNumber);
    this.modalError.set('');
    this.formOrderId.set(row.productionOrderId);
    this.formReceiptId.set(row.productionReceiptId || '');
    this.formCode.set(row.materialOrProductCode);
    this.formName.set(row.materialOrProductName);
    this.formScrapQty.set(row.scrapQty);
    this.formUnit.set(row.unit || 'kg');
    this.formReason.set(row.reason);
    this.formDisposition.set(row.disposition);
    this.formUnitCost.set(row.unitCost);
    this.formRecoveryValue.set(row.recoveryValue);
    this.formRecordedBy.set(row.recordedBy || '');
    this.formRecordedDate.set(row.recordedDate ? row.recordedDate.slice(0, 10) : todayIsoDate());
    this.formNotes.set(row.notes || '');
    this.editorOpen.set(true);
  }

  protected onOrderChange(orderId: string): void {
    this.formOrderId.set(orderId);
    this.formReceiptId.set('');
    if (this.editingId()) return;

    const order = this.orders().find((o) => o._id === orderId);
    if (order) {
      this.formCode.set(order.productSku);
      this.formName.set(order.productName);
      this.formUnit.set(order.unit || 'kg');
    } else {
      this.formCode.set('');
      this.formName.set('');
      this.formUnit.set('kg');
    }
  }

  protected saveScrap(): void {
    const productionOrderId = this.formOrderId();
    const code = this.formCode().trim().toUpperCase();
    const name = this.formName().trim();
    const scrapQty = Number(this.formScrapQty());
    const unitCost = Number(this.formUnitCost());
    const recoveryValue = Number(this.formRecoveryValue()) || 0;

    if (!productionOrderId) {
      this.modalError.set('Select a Production Order.');
      return;
    }
    if (!code || !name) {
      this.modalError.set('Material or Product code and name are required.');
      return;
    }
    if (!Number.isFinite(scrapQty) || scrapQty <= 0) {
      this.modalError.set('Scrap quantity must be greater than zero.');
      return;
    }
    if (!Number.isFinite(unitCost) || unitCost < 0 || recoveryValue < 0) {
      this.modalError.set('Unit cost and recovery value cannot be negative.');
      return;
    }

    const payload: WastageScrapPayload = {
      productionOrderId,
      productionReceiptId: this.formReceiptId() || undefined,
      materialOrProductCode: code,
      materialOrProductName: name,
      scrapQty,
      unit: this.formUnit().trim() || 'kg',
      reason: this.formReason(),
      disposition: this.formDisposition(),
      unitCost,
      recoveryValue,
      recordedBy: this.formRecordedBy().trim() || undefined,
      recordedDate: this.formRecordedDate() || undefined,
      notes: this.formNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id
      ? this.api.updateWastageScrap(id, payload)
      : this.api.createWastageScrap(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Wastage / Scrap ${saved.scrapNumber} saved.`);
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
      .deleteWastageScrap(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Wastage / Scrap ${target.scrapNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected exportCsv(): void {
    const headers = [
      'Scrap #',
      'Production Order',
      'Code',
      'Item Name',
      'Scrap Qty',
      'Reason',
      'Disposition',
      'Gross Scrap Cost',
      'Recovery Value',
      'Net Loss Cost',
      'Recorded Date',
    ];
    const rows = this.filtered().map((r) => [
      r.scrapNumber,
      r.productionOrderNumber,
      r.materialOrProductCode,
      r.materialOrProductName,
      `${r.scrapQty} ${r.unit}`,
      this.reasonText(r.reason),
      this.statusLabel(r.disposition),
      r.scrapCost,
      r.recoveryValue,
      r.netLossCost,
      this.dateFmt(r.recordedDate),
    ]);
    downloadCsv(`wastage-scrap-${todayIsoDate()}.csv`, headers, rows);
  }
}
