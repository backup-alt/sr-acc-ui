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
import { finalize } from 'rxjs';
import type {
  BillOfMaterialPayload,
  BillOfMaterialRecord,
  BomComponentLineInput,
  BomStatus,
} from '../../../interface/manufacturing';
import {
  ManufacturingApiService,
  manufacturingError,
} from '../../../services/manufacturing-api.service';
import { alphabetical, dateSorts, highestFirst } from '../../../shared/list-sort';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import {
  downloadCsv,
  formatDate,
  formatMoney,
  formatQty,
  todayIsoDate,
} from '../../../utils/format';
import { UNIT_OPTIONS, formatStatusLabel, statusTone } from '../manufacturing-ui';

interface PendingBomStatusAction {
  bom: BillOfMaterialRecord;
  nextStatus: BomStatus;
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
}

function emptyBomLine(): BomComponentLineInput {
  return {
    materialCode: '',
    materialName: '',
    qtyPerBatch: 1,
    unit: 'kg',
    unitCost: 0,
    tolerancePct: 2,
    notes: '',
  };
}

@Component({
  selector: 'app-bill-of-materials',
  standalone: false,
  templateUrl: './bill-of-materials.component.html',
  styleUrl: './bill-of-materials.component.scss',
})
export class BillOfMaterialsComponent implements OnInit {
  private readonly api = inject(ManufacturingApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly money = formatMoney;
  protected readonly qtyFmt = formatQty;
  protected readonly dateFmt = formatDate;
  protected readonly toneOf = statusTone;
  protected readonly statusLabel = formatStatusLabel;
  protected readonly unitOptions = UNIT_OPTIONS;
  protected readonly bomStatusOptions: readonly SelectOption[] = [
    { value: 'draft', label: 'Draft' },
    { value: 'active', label: 'Active' },
    { value: 'archived', label: 'Archived' },
  ];

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly modalError = signal('');
  protected readonly notice = signal('');

  protected readonly boms = signal<BillOfMaterialRecord[]>([]);
  protected readonly statusFilter = signal('all');
  protected readonly searchTerm = signal('');
  protected readonly sortOptions = dateSorts<BillOfMaterialRecord>(
    (row) => row.updatedAt || row.createdAt,
    highestFirst<BillOfMaterialRecord>('Highest std cost', (row) => row.standardMaterialCost),
    alphabetical<BillOfMaterialRecord>('Product A–Z', (row) => row.productName),
  );

  protected readonly selected = signal<BillOfMaterialRecord | null>(null);
  protected readonly deleteTarget = signal<BillOfMaterialRecord | null>(null);
  protected readonly pendingStatus = signal<PendingBomStatusAction | null>(null);

  // Create / Edit modal state
  protected readonly editorOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingCode = signal('');
  protected readonly formBomCode = signal('');
  protected readonly formVersion = signal(1);
  protected readonly formProductSku = signal('');
  protected readonly formProductName = signal('');
  protected readonly formProductCategory = signal('Epoxy Resin');
  protected readonly formOutputQty = signal(1000);
  protected readonly formOutputUnit = signal('kg');
  protected readonly formStatus = signal<BomStatus>('draft');
  protected readonly formNotes = signal('');
  protected readonly formComponents = signal<BomComponentLineInput[]>([emptyBomLine()]);

  protected readonly liveStandardCost = computed(() =>
    this.formComponents().reduce(
      (sum, line) => sum + (Number(line.qtyPerBatch) || 0) * (Number(line.unitCost) || 0),
      0,
    ),
  );

  protected readonly statusTabs = computed(() => {
    const rows = this.boms();
    const count = (status: BomStatus) => rows.filter((r) => r.status === status).length;
    return [
      { key: 'all', label: 'All', count: rows.length },
      { key: 'active', label: 'Active', count: count('active') },
      { key: 'draft', label: 'Draft', count: count('draft') },
      { key: 'archived', label: 'Archived', count: count('archived') },
    ];
  });

  protected readonly filtered = computed(() => {
    const st = this.statusFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.boms().filter((bom) => {
      if (st !== 'all' && bom.status !== st) return false;
      if (!q) return true;
      return (
        bom.bomCode.toLowerCase().includes(q) ||
        bom.productSku.toLowerCase().includes(q) ||
        bom.productName.toLowerCase().includes(q) ||
        (bom.productCategory || '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly kpis = computed(() => {
    const rows = this.boms();
    const active = rows.filter((r) => r.status === 'active');
    const draft = rows.filter((r) => r.status === 'draft');
    const avgCost =
      active.length > 0
        ? active.reduce((sum, r) => sum + r.standardMaterialCost, 0) / active.length
        : 0;
    const totalIngredients = active.reduce((sum, r) => sum + r.components.length, 0);
    return {
      total: rows.length,
      activeCount: active.length,
      draftCount: draft.length,
      avgCost,
      totalIngredients,
    };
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
    this.api
      .listBoms()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (rows) => {
          this.boms.set(rows);
          if (this.selected()) {
            this.selected.set(rows.find((r) => r._id === this.selected()?._id) ?? null);
          }
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.editingCode.set('');
    this.modalError.set('');
    this.formBomCode.set('');
    this.formVersion.set(1);
    this.formProductSku.set('');
    this.formProductName.set('');
    this.formProductCategory.set('Epoxy Resin');
    this.formOutputQty.set(1000);
    this.formOutputUnit.set('kg');
    this.formStatus.set('draft');
    this.formNotes.set('');
    this.formComponents.set([emptyBomLine()]);
    this.editorOpen.set(true);
  }

  protected openEdit(bom: BillOfMaterialRecord): void {
    this.editingId.set(bom._id);
    this.editingCode.set(`${bom.bomCode} v${bom.version}`);
    this.modalError.set('');
    this.formBomCode.set(bom.bomCode);
    this.formVersion.set(bom.version);
    this.formProductSku.set(bom.productSku);
    this.formProductName.set(bom.productName);
    this.formProductCategory.set(bom.productCategory || '');
    this.formOutputQty.set(bom.outputQty);
    this.formOutputUnit.set(bom.outputUnit || 'kg');
    this.formStatus.set(bom.status);
    this.formNotes.set(bom.notes || '');
    this.formComponents.set(
      bom.components.length > 0
        ? bom.components.map((line) => ({
            materialCode: line.materialCode,
            materialName: line.materialName,
            qtyPerBatch: line.qtyPerBatch,
            unit: line.unit,
            unitCost: line.unitCost,
            tolerancePct: line.tolerancePct,
            notes: line.notes || '',
          }))
        : [emptyBomLine()],
    );
    this.editorOpen.set(true);
  }

  protected addComponentLine(): void {
    this.formComponents.update((lines) => [...lines, emptyBomLine()]);
  }

  protected removeComponentLine(index: number): void {
    if (this.formComponents().length <= 1) return;
    this.formComponents.update((lines) => lines.filter((_, idx) => idx !== index));
  }

  protected updateLineField<K extends keyof BomComponentLineInput>(
    index: number,
    field: K,
    value: BomComponentLineInput[K],
  ): void {
    this.formComponents.update((lines) =>
      lines.map((line, idx) => (idx === index ? { ...line, [field]: value } : line)),
    );
  }

  protected saveBom(): void {
    const sku = this.formProductSku().trim().toUpperCase();
    const productName = this.formProductName().trim();
    const outputQty = Number(this.formOutputQty());
    if (!sku || !productName) {
      this.modalError.set('Product SKU and Product Name are required.');
      return;
    }
    if (!Number.isFinite(outputQty) || outputQty <= 0) {
      this.modalError.set('Batch output quantity must be greater than zero.');
      return;
    }

    const lines = this.formComponents().map((line) => ({
      materialCode: line.materialCode.trim().toUpperCase(),
      materialName: line.materialName.trim(),
      qtyPerBatch: Number(line.qtyPerBatch),
      unit: line.unit.trim() || 'kg',
      unitCost: Number(line.unitCost) || 0,
      tolerancePct: Number(line.tolerancePct) || 0,
      notes: (line.notes || '').trim(),
    }));

    if (lines.length === 0) {
      this.modalError.set('Add at least one component ingredient line.');
      return;
    }
    const invalidLine = lines.find(
      (l) =>
        !l.materialCode ||
        !l.materialName ||
        !Number.isFinite(l.qtyPerBatch) ||
        l.qtyPerBatch <= 0 ||
        l.unitCost < 0 ||
        l.tolerancePct < 0 ||
        l.tolerancePct > 100,
    );
    if (invalidLine) {
      this.modalError.set(
        'Each component requires a code, name, positive qty, non-negative cost, and 0–100% tolerance.',
      );
      return;
    }

    const payload: BillOfMaterialPayload = {
      bomCode: this.formBomCode().trim().toUpperCase() || undefined,
      version: Number(this.formVersion()) || 1,
      productSku: sku,
      productName,
      productCategory: this.formProductCategory().trim() || undefined,
      outputQty,
      outputUnit: this.formOutputUnit().trim() || 'kg',
      status: this.formStatus(),
      components: lines,
      notes: this.formNotes().trim() || undefined,
    };

    this.saving.set(true);
    this.modalError.set('');
    const id = this.editingId();
    const req$ = id ? this.api.updateBom(id, payload) : this.api.createBom(payload);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.editorOpen.set(false);
          this.notice.set(`Bill of Materials ${saved.bomCode} v${saved.version} saved.`);
          this.loadAll();
        },
        error: (err: unknown) => this.modalError.set(manufacturingError(err)),
      });
  }

  protected requestStatusChange(bom: BillOfMaterialRecord, nextStatus: BomStatus): void {
    const actionLabel =
      nextStatus === 'active'
        ? 'Activate'
        : nextStatus === 'archived'
          ? 'Archive'
          : 'Move to Draft';
    this.pendingStatus.set({
      bom,
      nextStatus,
      title: `${actionLabel} ${bom.bomCode} v${bom.version}?`,
      message:
        nextStatus === 'active'
          ? `Mark ${bom.bomCode} v${bom.version} (${bom.productName}) as Active? Only active BOMs can be linked to new Production Orders.`
          : nextStatus === 'archived'
            ? `Archive ${bom.bomCode} v${bom.version}? Archived recipes cannot be selected for new Production Orders.`
            : `Move ${bom.bomCode} v${bom.version} back to Draft for formulation edits?`,
      confirmLabel: actionLabel,
      tone: nextStatus === 'archived' ? 'danger' : 'primary',
    });
  }

  protected confirmStatusChange(): void {
    const action = this.pendingStatus();
    if (!action) return;
    this.saving.set(true);
    this.api
      .updateBomStatus(action.bom._id, action.nextStatus)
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
            `BOM ${updated.bomCode} v${updated.version} updated to ${this.statusLabel(updated.status)}.`,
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
      .deleteBom(target._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteTarget.set(null);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`BOM ${target.bomCode} v${target.version} deleted.`);
          if (this.selected()?._id === target._id) this.selected.set(null);
          this.loadAll();
        },
        error: (err: unknown) => this.error.set(manufacturingError(err)),
      });
  }

  protected exportCsv(): void {
    const headers = [
      'BOM Code',
      'Version',
      'Product SKU',
      'Product Name',
      'Category',
      'Batch Output',
      'Components',
      'Std Material Cost',
      'Status',
    ];
    const rows = this.filtered().map((b) => [
      b.bomCode,
      `v${b.version}`,
      b.productSku,
      b.productName,
      b.productCategory || '',
      `${b.outputQty} ${b.outputUnit}`,
      b.components.length,
      b.standardMaterialCost,
      this.statusLabel(b.status),
    ]);
    downloadCsv(`bill-of-materials-${todayIsoDate()}.csv`, headers, rows);
  }
}
