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
  BillOfMaterialRecord,
  MaterialIssueLineInput,
  MaterialIssuePayload,
  MaterialIssueRecord,
  MaterialIssueStatus,
  ProductionOrderRecord,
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
import { formatStatusLabel, statusTone } from '../manufacturing-ui';

function emptyIssueLine(): MaterialIssueLineInput {
  return {
    materialCode: '',
    materialName: '',
    plannedQty: 0,
    issuedQty: 1,
    unit: 'kg',
    unitCost: 0,
    batchLot: '',
    notes: '',
  };
}

@Component({
  selector: 'app-material-issues',
  standalone: false,
  templateUrl: './material-issues.component.html',
  styleUrl: './material-issues.component.scss',
})
export class MaterialIssuesComponent implements OnInit {
  private readonly api = inject(ManufacturingApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly toneOf = statusTone;
  protected readonly statusLabel = formatStatusLabel;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly issues = signal<MaterialIssueRecord[]>([]);
  protected readonly orders = signal<ProductionOrderRecord[]>([]);
  protected readonly boms = signal<BillOfMaterialRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<MaterialIssueRecord>(
    (row) => row.issueDate || row.createdAt,
    highestFirst<MaterialIssueRecord>('Highest issue cost', (row) => row.totalIssueCost),
  );

  protected readonly selected = signal<MaterialIssueRecord | null>(null);
  protected readonly deleteTarget = signal<MaterialIssueRecord | null>(null);
  protected readonly dispatchTarget = signal<MaterialIssueRecord | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formOrderId = signal('');
  protected readonly formIssueDate = signal(todayIsoDate());
  protected readonly formIssuedBy = signal('');
  protected readonly formNotes = signal('');
  protected readonly formLines = signal<MaterialIssueLineInput[]>([emptyIssueLine()]);

  protected readonly eligibleOrders = computed(() =>
    this.orders().filter((o) => o.status === 'planned' || o.status === 'in_progress'),
  );

  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select active Production Order…' },
    ...this.eligibleOrders().map((o) => ({
      value: o._id,
      label: `${o.orderNumber} — ${o.productName} (${this.qtyFmt(o.targetQty)} ${o.unit})`,
    })),
  ]);

  protected readonly liveTotalCost = computed(() =>
    this.formLines().reduce(
      (sum, line) => sum + (Number(line.issuedQty) || 0) * (Number(line.unitCost) || 0),
      0,
    ),
  );

  protected readonly statusTabs = computed(() => {
    const rows = this.issues();
    const count = (status: MaterialIssueStatus) => rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'draft', label: 'Draft', count: count('draft') },
      { key: 'issued', label: 'Issued', count: count('issued') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.issues().filter((issue) => {
      if (st !== 'all' && issue.status !== st) return false;
      if (!q) return true;
      return (
        issue.issueNumber.toLowerCase().includes(q) ||
        issue.productionOrderNumber.toLowerCase().includes(q) ||
        (issue.issuedBy || '').toLowerCase().includes(q) ||
        issue.lines.some(
          (l) =>
            l.materialCode.toLowerCase().includes(q) || l.materialName.toLowerCase().includes(q),
        )
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.issues();
    const issued = rows.filter((r) => r.status === 'issued');
    const draft = rows.filter((r) => r.status === 'draft');
    const totalCost = issued.reduce((sum, r) => sum + r.totalIssueCost, 0);
    const totalLines = issued.reduce((sum, r) => sum + r.lines.length, 0);
    return {
      total: rows.length,
      issuedCount: issued.length,
      draftCount: draft.length,
      totalCost,
      totalLines,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget() || this.dispatchTarget()) return;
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
      issues: this.api.listMaterialIssues(),
      orders: this.api.listProductionOrders(),
      boms: this.api.listBoms(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ issues, orders, boms }) => {
          this.issues.set(issues);
          this.orders.set(orders);
          this.boms.set(boms);
          if (this.selected()) {
            this.selected.set(issues.find((i) => i._id === this.selected()?._id) ?? null);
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
    this.formIssueDate.set(todayIsoDate());
    this.formIssuedBy.set('');
    this.formNotes.set('');
    this.onOrderChange(firstOrder?._id ?? '');
    this.editorOpen.set(true);
  }

  protected openEdit(issue: MaterialIssueRecord): void {
    this.editingId.set(issue._id);
    this.editingNumber.set(issue.issueNumber);
    this.modalError.set('');
    this.formOrderId.set(issue.productionOrderId);
    this.formIssueDate.set(issue.issueDate ? issue.issueDate.slice(0, 10) : todayIsoDate());
    this.formIssuedBy.set(issue.issuedBy || '');
    this.formNotes.set(issue.notes || '');
    this.formLines.set(
      issue.lines.length > 0
        ? issue.lines.map((l) => ({
            materialCode: l.materialCode,
            materialName: l.materialName,
            plannedQty: l.plannedQty,
            issuedQty: l.issuedQty,
            unit: l.unit,
            unitCost: l.unitCost,
            batchLot: l.batchLot || '',
            notes: l.notes || '',
          }))
        : [emptyIssueLine()],
    );
    this.editorOpen.set(true);
  }

  protected onOrderChange(orderId: string): void {
    this.formOrderId.set(orderId);
    if (this.editingId()) return;

    const order = this.orders().find((o) => o._id === orderId);
    if (!order) {
      this.formLines.set([emptyIssueLine()]);
      return;
    }
    const bom = this.boms().find((b) => b._id === order.bomId);
    if (!bom || bom.components.length === 0) {
      this.formLines.set([emptyIssueLine()]);
      return;
    }
    const scale = bom.outputQty > 0 ? order.targetQty / bom.outputQty : 1;
    this.formLines.set(
      bom.components.map((c) => {
        const planned = Number((c.qtyPerBatch * scale).toFixed(3));
        return {
          materialCode: c.materialCode,
          materialName: c.materialName,
          plannedQty: planned,
          issuedQty: planned > 0 ? planned : 1,
          unit: c.unit,
          unitCost: c.unitCost,
          batchLot: '',
          notes: '',
        };
      }),
    );
  }

  protected addLine(): void {
    this.formLines.update((lines) => [...lines, emptyIssueLine()]);
  }

  protected removeLine(index: number): void {
    if (this.formLines().length <= 1) return;
    this.formLines.update((lines) => lines.filter((_, idx) => idx !== index));
  }

  protected updateLineField<K extends keyof MaterialIssueLineInput>(
    index: number,
    field: K,
    value: MaterialIssueLineInput[K],
  ): void {
    this.formLines.update((lines) =>
      lines.map((line, idx) => (idx === index ? { ...line, [field]: value } : line)),
    );
  }

  protected varianceLabel(planned: number, issued: number): string {
    const diff = Number(issued) - Number(planned);
    if (Math.abs(diff) < 0.001) return 'On plan';
    return diff > 0 ? `+${this.qtyFmt(diff)} over` : `${this.qtyFmt(diff)} short`;
  }

  protected saveIssue(status: MaterialIssueStatus): void {
    const productionOrderId = this.formOrderId();
    if (!productionOrderId) {
      this.modalError.set('Select an active Production Order before saving.');
      return;
    }

    const lines = this.formLines().map((l) => ({
      materialCode: l.materialCode.trim().toUpperCase(),
      materialName: l.materialName.trim(),
      plannedQty: Number(l.plannedQty) || 0,
      issuedQty: Number(l.issuedQty),
      unit: l.unit.trim() || 'kg',
      unitCost: Number(l.unitCost) || 0,
      batchLot: (l.batchLot || '').trim() || undefined,
      notes: (l.notes || '').trim() || undefined,
    }));

    if (lines.length === 0) {
      this.modalError.set('Add at least one material line.');
      return;
    }
    const invalid = lines.find(
      (l) =>
        !l.materialCode ||
        !l.materialName ||
        l.plannedQty < 0 ||
        !Number.isFinite(l.issuedQty) ||
        l.issuedQty <= 0 ||
        l.unitCost < 0,
    );
    if (invalid) {
      this.modalError.set(
        'Each line requires material code, name, non-negative planned qty, positive issued qty, and non-negative unit cost.',
      );
      return;
    }

    const payload: MaterialIssuePayload = {
      productionOrderId,
      issueDate: this.formIssueDate() || undefined,
      issuedBy: this.formIssuedBy().trim() || undefined,
      status,
      lines,
      notes: this.formNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id
      ? this.api.updateMaterialIssue(id, payload)
      : this.api.createMaterialIssue(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(
            `Material Issue ${saved.issueNumber} ${saved.status === 'issued' ? 'dispatched' : 'saved as draft'}.`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(manufacturingError(err)),
      });
  }

  protected confirmDispatch(): void {
    const target = this.dispatchTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .dispatchMaterialIssue(target._id, {})
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.dispatchTarget.set(null);
        }),
      )
      .subscribe({
        next: (updated) => {
          this.notice.set(
            `Material Issue ${updated.issueNumber} dispatched to ${updated.productionOrderNumber}.`,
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
      .deleteMaterialIssue(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Material Issue ${target.issueNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected exportCsv(): void {
    const headers = [
      'Issue #',
      'Production Order',
      'Issue Date',
      'Issued By',
      'Lines',
      'Total Cost',
      'Status',
    ];
    const rows = this.filtered().map((i) => [
      i.issueNumber,
      i.productionOrderNumber,
      this.dateFmt(i.issueDate),
      i.issuedBy || '',
      i.lines.length,
      i.totalIssueCost,
      this.statusLabel(i.status),
    ]);
    downloadCsv(`material-issues-${todayIsoDate()}.csv`, headers, rows);
  }
}
