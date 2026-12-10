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
  MaterialIssueRecord,
  ProductionOrderRecord,
  WipConsumedMaterial,
  WipStageStatus,
  WorkInProgressPayload,
  WorkInProgressRecord,
  WorkInProgressStageUpdatePayload,
} from '../../../interface/manufacturing';
import {
  ManufacturingApiService,
  manufacturingError,
} from '../../../services/manufacturing-api.service';
import { dateSorts, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { downloadCsv, formatDateTime, formatQty, todayIsoDate } from '../../../utils/format';
import { WIP_STAGE_SUGGESTIONS, formatStatusLabel, statusTone } from '../manufacturing-ui';

@Component({
  selector: 'app-work-in-progress',
  standalone: false,
  templateUrl: './work-in-progress.component.html',
  styleUrl: './work-in-progress.component.scss',
})
export class WorkInProgressComponent implements OnInit {
  private readonly api = inject(ManufacturingApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly qtyFmt = formatQty;
  protected readonly dateTimeFmt = formatDateTime;
  protected readonly toneOf = statusTone;
  protected readonly statusLabel = formatStatusLabel;
  protected readonly Math = Math;
  protected readonly stagePresets = WIP_STAGE_SUGGESTIONS;
  protected readonly wipStatusOptions: readonly SelectOption[] = [
    { value: 'pending', label: 'Pending' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'completed', label: 'Completed' },
    { value: 'on_hold', label: 'On Hold' },
  ];

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly records = signal<WorkInProgressRecord[]>([]);
  protected readonly orders = signal<ProductionOrderRecord[]>([]);
  protected readonly issues = signal<MaterialIssueRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<WorkInProgressRecord>(
    (row) => row.startedAt || row.createdAt,
    highestFirst<WorkInProgressRecord>('Highest completion %', (row) => row.completionPct),
  );

  protected readonly selected = signal<WorkInProgressRecord | null>(null);
  protected readonly deleteTarget = signal<WorkInProgressRecord | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingNumber = signal('');
  protected readonly formOrderId = signal('');
  protected readonly formStageName = signal('Charging');
  protected readonly formStageSequence = signal(1);
  protected readonly formStatus = signal<WipStageStatus>('pending');
  protected readonly formCompletionPct = signal(0);
  protected readonly formPlannedHours = signal(4);
  protected readonly formActualHours = signal(0);
  protected readonly formOperatorName = signal('');
  protected readonly formNotes = signal('');
  protected readonly formConsumed = signal<WipConsumedMaterial[]>([]);

  // Quick Stage Progress Modal
  protected readonly stageTarget = signal<WorkInProgressRecord | null>(null);
  protected readonly stageStatus = signal<WipStageStatus>('in_progress');
  protected readonly stageCompletionPct = signal(0);
  protected readonly stageActualHours = signal(0);
  protected readonly stageOperator = signal('');
  protected readonly stageNotes = signal('');
  protected readonly stageConsumed = signal<WipConsumedMaterial[]>([]);
  protected readonly stageError = signal('');

  protected readonly eligibleOrders = computed(() =>
    this.orders().filter((o) => o.status === 'planned' || o.status === 'in_progress'),
  );

  protected readonly orderOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select active Production Order…' },
    ...this.eligibleOrders().map((o) => ({
      value: o._id,
      label: `${o.orderNumber} — ${o.productName} (${o.kettleOrLine || 'Main Line'})`,
    })),
  ]);

  protected readonly statusTabs = computed(() => {
    const rows = this.records();
    const count = (status: WipStageStatus) => rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'pending', label: 'Pending', count: count('pending') },
      { key: 'in_progress', label: 'In Progress', count: count('in_progress') },
      { key: 'on_hold', label: 'On Hold', count: count('on_hold') },
      { key: 'completed', label: 'Completed', count: count('completed') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.records().filter((row) => {
      if (st !== 'all' && row.status !== st) return false;
      if (!q) return true;
      return (
        row.wipNumber.toLowerCase().includes(q) ||
        row.productionOrderNumber.toLowerCase().includes(q) ||
        row.stageName.toLowerCase().includes(q) ||
        (row.operatorName || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.records();
    const inProgress = rows.filter((r) => r.status === 'in_progress');
    const onHold = rows.filter((r) => r.status === 'on_hold');
    const completed = rows.filter((r) => r.status === 'completed');
    const avgPct =
      rows.length > 0
        ? Math.round(rows.reduce((sum, r) => sum + r.completionPct, 0) / rows.length)
        : 0;
    return {
      total: rows.length,
      inProgressCount: inProgress.length,
      onHoldCount: onHold.length,
      completedCount: completed.length,
      avgPct,
    };
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteTarget()) return;
    if (this.stageTarget() && !this.saving()) {
      this.stageTarget.set(null);
    } else if (this.editorOpen() && !this.saving()) {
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
      records: this.api.listWorkInProgress(),
      orders: this.api.listProductionOrders(),
      issues: this.api.listMaterialIssues({ status: 'issued' }),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ records, orders, issues }) => {
          this.records.set(records);
          this.orders.set(orders);
          this.issues.set(issues);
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

  protected openCreate(): void {
    const firstOrder = this.eligibleOrders()[0];
    this.editingId.set(null);
    this.editingNumber.set('');
    this.modalError.set('');
    this.formStageName.set('Charging');
    this.formStageSequence.set(1);
    this.formStatus.set('pending');
    this.formCompletionPct.set(0);
    this.formPlannedHours.set(4);
    this.formActualHours.set(0);
    this.formOperatorName.set('');
    this.formNotes.set('');
    this.onOrderChange(firstOrder?._id ?? '');
    this.editorOpen.set(true);
  }

  protected openEdit(row: WorkInProgressRecord): void {
    this.editingId.set(row._id);
    this.editingNumber.set(row.wipNumber);
    this.modalError.set('');
    this.formOrderId.set(row.productionOrderId);
    this.formStageName.set(row.stageName);
    this.formStageSequence.set(row.stageSequence);
    this.formStatus.set(row.status);
    this.formCompletionPct.set(row.completionPct);
    this.formPlannedHours.set(row.plannedHours);
    this.formActualHours.set(row.actualHours);
    this.formOperatorName.set(row.operatorName || '');
    this.formNotes.set(row.notes || '');
    this.formConsumed.set(row.consumedMaterials.map((m) => ({ ...m })));
    this.editorOpen.set(true);
  }

  protected onOrderChange(orderId: string): void {
    this.formOrderId.set(orderId);
    if (this.editingId()) return;

    const existingCount = this.records().filter((r) => r.productionOrderId === orderId).length;
    this.formStageSequence.set(existingCount + 1);
    if (existingCount < this.stagePresets.length) {
      this.formStageName.set(this.stagePresets[existingCount]);
    }

    const issuedForOrder = this.issues().filter((i) => i.productionOrderId === orderId);
    const byCode = new Map<string, WipConsumedMaterial>();
    for (const issue of issuedForOrder) {
      for (const line of issue.lines) {
        const current = byCode.get(line.materialCode);
        if (current) {
          current.issuedQty += line.issuedQty;
        } else {
          byCode.set(line.materialCode, {
            materialCode: line.materialCode,
            materialName: line.materialName,
            issuedQty: line.issuedQty,
            consumedQty: 0,
            unit: line.unit,
          });
        }
      }
    }
    this.formConsumed.set([...byCode.values()]);
  }

  protected addConsumedLine(target: 'editor' | 'stage'): void {
    const empty: WipConsumedMaterial = {
      materialCode: '',
      materialName: '',
      issuedQty: 0,
      consumedQty: 0,
      unit: 'kg',
    };
    if (target === 'editor') {
      this.formConsumed.update((list) => [...list, empty]);
    } else {
      this.stageConsumed.update((list) => [...list, empty]);
    }
  }

  protected removeConsumedLine(target: 'editor' | 'stage', index: number): void {
    const sig = target === 'editor' ? this.formConsumed : this.stageConsumed;
    sig.update((list) => list.filter((_, idx) => idx !== index));
  }

  protected updateConsumedField<K extends keyof WipConsumedMaterial>(
    target: 'editor' | 'stage',
    index: number,
    field: K,
    value: WipConsumedMaterial[K],
  ): void {
    const sig = target === 'editor' ? this.formConsumed : this.stageConsumed;
    sig.update((list) =>
      list.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  }

  private validateConsumed(lines: WipConsumedMaterial[]): string | null {
    for (const line of lines) {
      if (!line.materialCode.trim() || !line.materialName.trim()) {
        return 'Each consumed material row requires a material code and name.';
      }
      if (line.consumedQty < 0 || line.issuedQty < 0) {
        return 'Issued and consumed quantities cannot be negative.';
      }
      if (line.issuedQty > 0 && line.consumedQty > line.issuedQty) {
        return `Consumed qty (${line.consumedQty}) cannot exceed issued qty (${line.issuedQty}) for ${line.materialCode}.`;
      }
    }
    return null;
  }

  protected saveWip(): void {
    const productionOrderId = this.formOrderId();
    const stageName = this.formStageName().trim();
    const stageSequence = Math.max(1, Math.round(Number(this.formStageSequence()) || 1));
    const completionPct = Math.max(0, Math.min(100, Number(this.formCompletionPct()) || 0));

    if (!productionOrderId) {
      this.modalError.set('Select an active Production Order.');
      return;
    }
    if (!stageName) {
      this.modalError.set('Stage name is required.');
      return;
    }

    const consumed = this.formConsumed().map((m) => ({
      materialCode: m.materialCode.trim().toUpperCase(),
      materialName: m.materialName.trim(),
      issuedQty: Number(m.issuedQty) || 0,
      consumedQty: Number(m.consumedQty) || 0,
      unit: m.unit.trim() || 'kg',
    }));
    const consumedErr = this.validateConsumed(consumed);
    if (consumedErr) {
      this.modalError.set(consumedErr);
      return;
    }

    const payload: WorkInProgressPayload = {
      productionOrderId,
      stageName,
      stageSequence,
      status: this.formStatus(),
      completionPct,
      consumedMaterials: consumed,
      plannedHours: Math.max(0, Number(this.formPlannedHours()) || 0),
      actualHours: Math.max(0, Number(this.formActualHours()) || 0),
      operatorName: this.formOperatorName().trim() || undefined,
      notes: this.formNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id
      ? this.api.updateWorkInProgress(id, payload)
      : this.api.createWorkInProgress(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`WIP stage ${saved.wipNumber} (${saved.stageName}) saved.`);
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(manufacturingError(err)),
      });
  }

  protected openStageUpdate(row: WorkInProgressRecord): void {
    this.stageTarget.set(row);
    this.stageStatus.set(row.status === 'pending' ? 'in_progress' : row.status);
    this.stageCompletionPct.set(row.completionPct);
    this.stageActualHours.set(row.actualHours);
    this.stageOperator.set(row.operatorName || '');
    this.stageNotes.set(row.notes || '');
    this.stageConsumed.set(row.consumedMaterials.map((m) => ({ ...m })));
    this.stageError.set('');
  }

  protected onStageCompletionChange(pct: number): void {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    this.stageCompletionPct.set(clamped);
    if (clamped === 100) {
      this.stageStatus.set('completed');
    } else if (clamped > 0 && this.stageStatus() === 'pending') {
      this.stageStatus.set('in_progress');
    }
  }

  protected submitStageUpdate(): void {
    const target = this.stageTarget();
    if (!target) return;

    const consumed = this.stageConsumed().map((m) => ({
      materialCode: m.materialCode.trim().toUpperCase(),
      materialName: m.materialName.trim(),
      issuedQty: Number(m.issuedQty) || 0,
      consumedQty: Number(m.consumedQty) || 0,
      unit: m.unit.trim() || 'kg',
    }));
    const consumedErr = this.validateConsumed(consumed);
    if (consumedErr) {
      this.stageError.set(consumedErr);
      return;
    }

    const payload: WorkInProgressStageUpdatePayload = {
      status: this.stageStatus(),
      completionPct: Math.max(0, Math.min(100, Number(this.stageCompletionPct()) || 0)),
      actualHours: Math.max(0, Number(this.stageActualHours()) || 0),
      operatorName: this.stageOperator().trim() || undefined,
      consumedMaterials: consumed,
      notes: this.stageNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.stageError.set('');
    this.api
      .updateWorkInProgressStage(target._id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.stageTarget.set(null);
          this.notice.set(
            `${updated.wipNumber} updated: ${this.statusLabel(updated.status)} (${updated.completionPct}%).`,
          );
          this.loadAll();
        },
        error: (err: unknown) => this.stageError.set(manufacturingError(err)),
      });
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.saving.set(true);
    this.api
      .deleteWorkInProgress(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`WIP stage ${target.wipNumber} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected exportCsv(): void {
    const headers = [
      'WIP #',
      'Production Order',
      'Sequence',
      'Stage Name',
      'Completion %',
      'Planned Hours',
      'Actual Hours',
      'Operator',
      'Status',
    ];
    const rows = this.filtered().map((r) => [
      r.wipNumber,
      r.productionOrderNumber,
      r.stageSequence,
      r.stageName,
      `${r.completionPct}%`,
      r.plannedHours,
      r.actualHours,
      r.operatorName || '',
      this.statusLabel(r.status),
    ]);
    downloadCsv(`work-in-progress-${todayIsoDate()}.csv`, headers, rows);
  }
}
