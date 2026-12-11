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
import { finalize } from 'rxjs';
import type {
  CreateWorkflowBatchPayload,
  CreateWorkflowRawMaterialInput,
  CreateWorkflowStepInput,
  WorkflowBatchRecord,
  WorkflowBatchStatus,
  WorkflowQualityControlRow,
  WorkflowReactorChart,
  WorkflowShift,
  WorkflowShiftSelection,
  WorkflowStepHistoryEntry,
  WorkflowStepItemType,
  WorkflowStepRecord,
  WorkflowYieldTotals,
} from '../../../interface/workflow';
import { SessionService } from '../../../services/session.service';
import { WorkflowApiService, workflowError } from '../../../services/workflow-api.service';
import type { SelectOption } from '../../../shared/ui-select/ui-select.component';
import { formatQty, todayIsoDate } from '../../../utils/format';

const DEFAULT_MARKERS = ['Admin', 'V. Navin', 'J. Arun Pandi', 'Prakash Rao', 'Ganesh Pawar'];

const DEFAULT_CATEGORIES = [
  'Machinery check',
  'Valves before charging',
  'Fuel & power',
  'Charged ON',
  'After charge checks',
  'After reflection',
];

const DEFAULT_QC_PARAMETERS = [
  'Clarity',
  'Colour',
  'Appearance',
  'Viscosity B4 Ford cup',
  'Acid value',
  'Gel time',
  'Peak time from GT',
  'Peak temp',
];

const TOGGLE_PRESETS: readonly { label: string; options: string[]; defaultExpected: string }[] = [
  { label: 'OK / Not OK', options: ['OK', 'Not OK'], defaultExpected: 'OK' },
  { label: 'Open / Closed', options: ['Open', 'Closed'], defaultExpected: 'Closed' },
  { label: 'On / Off', options: ['On', 'Off'], defaultExpected: 'On' },
  { label: 'Yes / No', options: ['Yes', 'No'], defaultExpected: 'Yes' },
  { label: 'Custom', options: [], defaultExpected: '' },
];

interface BatchHistoryFeedItem {
  kind: 'step' | 'breakdown';
  title: string;
  subtitle: string;
  detail: string;
  timestamp: string;
  isDeviation: boolean;
}

@Component({
  selector: 'app-workflow',
  standalone: false,
  templateUrl: './workflow.component.html',
  styleUrl: './workflow.component.scss',
})
export class WorkflowComponent implements OnInit {
  private readonly api = inject(WorkflowApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);

  protected readonly qtyFmt = formatQty;
  protected readonly togglePresets = TOGGLE_PRESETS;
  protected readonly shiftChoices: readonly WorkflowShiftSelection[] = ['Auto', 'A', 'B', 'C'];
  protected readonly batchStatusChoices: readonly WorkflowBatchStatus[] = [
    'Draft',
    'In Progress',
    'Completed',
  ];

  // Page & batch state
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly batches = signal<WorkflowBatchRecord[]>([]);
  protected readonly activeBatch = signal<WorkflowBatchRecord | null>(null);
  private requestedBatchNumber = '';

  // Marking controls
  protected readonly markingAs = signal('V. Navin');
  protected readonly selectedShift = signal<WorkflowShiftSelection>('Auto');
  protected readonly inlineValues = signal<Record<string, string>>({});

  // Detailed entry panel
  protected readonly selectedStepId = signal<string | null>(null);
  protected readonly detailValue = signal('');
  protected readonly detailExpected = signal('');
  protected readonly detailOperator = signal('');
  protected readonly detailKettle = signal('');
  protected readonly detailStartTime = signal('');
  protected readonly detailDeviationNote = signal('');
  protected readonly detailError = signal('');

  // Define process steps sub-panel
  protected readonly defineOpen = signal(false);
  protected readonly newCategoryName = signal('');
  protected readonly singleStepName = signal('');
  protected readonly singleStepCategory = signal('');
  protected readonly singleStepType = signal<WorkflowStepItemType>('toggle');
  protected readonly singleStepPreset = signal('OK / Not OK');
  protected readonly singleStepCustomOptions = signal('OK, Not OK');
  protected readonly singleStepExpected = signal('OK');
  protected readonly singleStepUnit = signal('');
  protected readonly singleStepOperator = signal('');
  protected readonly singleStepKettle = signal('');

  protected readonly bulkStepCategory = signal('');
  protected readonly bulkStepType = signal<WorkflowStepItemType>('toggle');
  protected readonly bulkStepPreset = signal('OK / Not OK');
  protected readonly bulkStepCustomOptions = signal('OK, Not OK');
  protected readonly bulkStepExpected = signal('OK');
  protected readonly bulkStepUnit = signal('');
  protected readonly bulkStepOperator = signal('');
  protected readonly bulkStepKettle = signal('');
  protected readonly bulkStepNames = signal('');

  // Modals
  protected readonly newBatchOpen = signal(false);
  protected readonly headerEditOpen = signal(false);
  protected readonly batchHistoryOpen = signal(false);
  protected readonly stepHistoryTarget = signal<WorkflowStepRecord | null>(null);
  protected readonly breakdownOpen = signal(false);
  protected readonly deleteConfirmOpen = signal(false);
  protected readonly modalError = signal('');

  // New batch builder modal state
  protected readonly nbNumber = signal('');
  protected readonly nbProduct = signal('');
  protected readonly nbGrade = signal('');
  protected readonly nbKettle = signal('R12MT');
  protected readonly nbShift = signal<WorkflowShift>('A');
  protected readonly nbSupervisor = signal('V. Navin');
  protected readonly nbPlannedQty = signal(12000);
  protected readonly nbUnit = signal('kg');
  protected readonly nbStartedAt = signal(todayIsoDate());
  protected readonly nbStatus = signal<WorkflowBatchStatus>('In Progress');
  protected readonly nbCategories = signal<string[]>([...DEFAULT_CATEGORIES]);
  protected readonly nbNewCategory = signal('');
  protected readonly nbSteps = signal<CreateWorkflowStepInput[]>([]);
  protected readonly nbStepCategory = signal(DEFAULT_CATEGORIES[0]);
  protected readonly nbStepName = signal('');
  protected readonly nbStepType = signal<WorkflowStepItemType>('toggle');
  protected readonly nbStepPreset = signal('OK / Not OK');
  protected readonly nbStepCustomOptions = signal('OK, Not OK');
  protected readonly nbStepExpected = signal('OK');
  protected readonly nbStepUnit = signal('');
  protected readonly nbStepOperator = signal('');
  protected readonly nbStepKettle = signal('');

  // Edit header modal state
  protected readonly hdrProduct = signal('');
  protected readonly hdrGrade = signal('');
  protected readonly hdrKettle = signal('');
  protected readonly hdrShift = signal<WorkflowShift>('A');
  protected readonly hdrSupervisor = signal('');
  protected readonly hdrPlannedQty = signal(0);
  protected readonly hdrActualQty = signal(0);
  protected readonly hdrUnit = signal('kg');
  protected readonly hdrStartedAt = signal('');
  protected readonly hdrStatus = signal<WorkflowBatchStatus>('In Progress');

  // Breakdown modal state
  protected readonly bdStepNumber = signal<number | null>(null);
  protected readonly bdKettle = signal('');
  protected readonly bdReason = signal('');
  protected readonly bdReportedBy = signal('');

  // Section inline editing states
  protected readonly editingRm = signal(false);
  protected readonly rmDraft = signal<CreateWorkflowRawMaterialInput[]>([]);

  protected readonly editingChart = signal(false);
  protected readonly chartDraft = signal<WorkflowReactorChart>({
    title: '',
    productCode: '',
    dated: '',
    maxMaterialTemp: '',
    maxCondenserTemp: '',
    maxTransferTemp: '',
    finalReactorViscosity: '',
    acidValue4thHour: '',
    acidValue6thHour: '',
    maxDiluterTemp: '',
  });

  protected readonly editingQc = signal(false);
  protected readonly qcSup1Name = signal('Supervisor 1');
  protected readonly qcSup2Name = signal('Supervisor 2');
  protected readonly qcRowsDraft = signal<WorkflowQualityControlRow[]>([]);

  protected readonly editingYield = signal(false);
  protected readonly yieldDraft = signal<WorkflowYieldTotals>({
    theoreticalDistillateOutKg: 0,
    expectedYieldKg: 0,
    actualYieldKg: 0,
    shortageKg: 0,
    grandTotalChargedKg: 0,
    signedBy: '',
  });

  // Computed helpers
  protected readonly markerOptions = computed<string[]>(() => {
    const userName = this.session.user()?.name?.trim();
    if (userName && !DEFAULT_MARKERS.includes(userName)) {
      return [userName, ...DEFAULT_MARKERS];
    }
    return DEFAULT_MARKERS;
  });

  protected readonly markerSelectOptions = computed<SelectOption[]>(() =>
    this.markerOptions().map((person) => ({ value: person, label: person })),
  );

  protected readonly batchOptions = computed<SelectOption[]>(() =>
    this.batches().map((b) => ({
      value: b.batchNumber,
      label: `${b.batchNumber} — ${b.productName} (${b.status})`,
    })),
  );

  protected readonly categoryList = computed<string[]>(() => {
    const batch = this.activeBatch();
    if (!batch) return [];
    const seen = new Set<string>(batch.categories ?? []);
    for (const step of batch.steps ?? []) {
      if (step.category && !seen.has(step.category)) {
        seen.add(step.category);
      }
    }
    return Array.from(seen);
  });

  protected readonly groupedSteps = computed(() => {
    const batch = this.activeBatch();
    if (!batch) return [];
    const categories = this.categoryList();
    return categories.map((category) => {
      const steps = [...(batch.steps ?? [])]
        .filter((s) => s.category === category)
        .sort((a, b) => a.stepNumber - b.stepNumber);
      const markedCount = steps.filter((s) => Boolean(s.value?.trim())).length;
      const deviationCount = steps.filter((s) => s.isDeviation).length;
      return { category, steps, markedCount, deviationCount };
    });
  });

  protected readonly progressStats = computed(() => {
    const steps = this.activeBatch()?.steps ?? [];
    const total = steps.length;
    const marked = steps.filter((s) => Boolean(s.value?.trim())).length;
    const deviations = steps.filter((s) => s.isDeviation).length;
    const pct = total > 0 ? Math.round((marked / total) * 100) : 0;
    return { total, marked, deviations, pct };
  });

  protected readonly selectedStep = computed<WorkflowStepRecord | null>(() => {
    const id = this.selectedStepId();
    if (!id) return null;
    return this.activeBatch()?.steps.find((s) => s._id === id) ?? null;
  });

  protected readonly detailRequiresDeviationNote = computed(() => {
    const expected = this.detailExpected().trim();
    const val = this.detailValue().trim();
    return Boolean(expected && val && val !== expected);
  });

  protected readonly batchHistoryFeed = computed<BatchHistoryFeedItem[]>(() => {
    const batch = this.activeBatch();
    if (!batch) return [];
    const entries: BatchHistoryFeedItem[] = [];
    for (const step of batch.steps ?? []) {
      for (const h of step.history ?? []) {
        entries.push({
          kind: 'step',
          title: `#${step.stepNumber} ${step.name}`,
          subtitle: `${step.category} · ${h.markedBy || 'Operator'} (Shift ${h.markedShift || batch.shift})`,
          detail: h.deviationNote
            ? `Marked "${h.value}" — Deviation: ${h.deviationNote}`
            : `Marked "${h.value}"${h.expectedSetting ? ` (Standard: ${h.expectedSetting})` : ''}`,
          timestamp: `${h.markedDay || ''} ${h.markedTime || ''}`.trim() || 'Recorded',
          isDeviation: Boolean(h.isDeviation),
        });
      }
    }
    for (const bd of batch.breakdowns ?? []) {
      entries.push({
        kind: 'breakdown',
        title: bd.stepNumber ? `Breakdown at Step #${bd.stepNumber}` : 'Breakdown Reported',
        subtitle: `Kettle ${bd.kettle || batch.kettle} · Reported by ${bd.reportedBy || 'Operator'}`,
        detail: bd.reason,
        timestamp: bd.reportedAt || 'Logged',
        isDeviation: true,
      });
    }
    return entries.reverse();
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteConfirmOpen()) {
      this.deleteConfirmOpen.set(false);
      return;
    }
    if (this.stepHistoryTarget()) {
      this.stepHistoryTarget.set(null);
      return;
    }
    if (this.batchHistoryOpen()) {
      this.batchHistoryOpen.set(false);
      return;
    }
    if (this.breakdownOpen() && !this.saving()) {
      this.breakdownOpen.set(false);
      return;
    }
    if (this.headerEditOpen() && !this.saving()) {
      this.headerEditOpen.set(false);
      return;
    }
    if (this.newBatchOpen() && !this.saving()) {
      this.newBatchOpen.set(false);
    }
  }

  ngOnInit(): void {
    const currentUser = this.session.user()?.name?.trim();
    if (currentUser) {
      this.markingAs.set(currentUser);
    }
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const batchParam = params.get('batchNumber')?.trim() ?? '';
      this.requestedBatchNumber = batchParam;
      if (this.batches().length > 0 && batchParam) {
        this.loadBatchDetail(batchParam);
      } else {
        this.loadAllBatches();
      }
    });
  }

  protected loadAllBatches(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .listBatches()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (list) => {
          this.batches.set(list);
          const byParam = this.requestedBatchNumber
            ? list.find(
                (b) =>
                  b.batchNumber === this.requestedBatchNumber || b._id === this.requestedBatchNumber,
              )
            : undefined;
          const target = byParam ?? list.find((b) => b.batchNumber === 'B-0725') ?? list[0] ?? null;
          if (target) {
            this.applyActiveBatch(target);
          } else if (this.requestedBatchNumber) {
            this.loadBatchDetail(this.requestedBatchNumber);
          } else {
            this.activeBatch.set(null);
          }
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  protected loadBatchDetail(idOrBatchNumber: string): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .getBatch(idOrBatchNumber)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (batch) => this.applyActiveBatch(batch),
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  protected onBatchSwitch(batchNumber: string): void {
    if (!batchNumber || batchNumber === this.activeBatch()?.batchNumber) return;
    void this.router.navigate(['/others/workflow', batchNumber]);
  }

  private applyActiveBatch(batch: WorkflowBatchRecord): void {
    this.activeBatch.set(batch);
    this.batches.update((list) => {
      const idx = list.findIndex((b) => b._id === batch._id);
      if (idx === -1) return [batch, ...list];
      const next = [...list];
      next[idx] = batch;
      return next;
    });

    const values: Record<string, string> = {};
    for (const step of batch.steps ?? []) {
      values[step._id] = step.value ?? '';
    }
    this.inlineValues.set(values);

    const cats = this.categoryList();
    if (cats.length > 0) {
      if (!cats.includes(this.singleStepCategory())) this.singleStepCategory.set(cats[0]);
      if (!cats.includes(this.bulkStepCategory())) this.bulkStepCategory.set(cats[0]);
    }

    const currentSelectedId = this.selectedStepId();
    if (currentSelectedId) {
      const refreshed = batch.steps.find((s) => s._id === currentSelectedId);
      if (refreshed) {
        this.populateDetailPanel(refreshed);
      } else {
        this.selectedStepId.set(null);
      }
    }

    this.editingRm.set(false);
    this.editingChart.set(false);
    this.editingQc.set(false);
    this.editingYield.set(false);
  }

  protected resolveShift(): WorkflowShift {
    const sel = this.selectedShift();
    if (sel !== 'Auto') return sel;
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 14) return 'A';
    if (hour >= 14 && hour < 22) return 'B';
    return 'C';
  }

  private currentStamp(): { day: string; shift: WorkflowShift; time: string } {
    const now = new Date();
    const day = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(now);
    const time = now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return { day, shift: this.resolveShift(), time };
  }

  // ── Step Selection & Marking ───────────────────────────────────────────────

  protected selectStep(step: WorkflowStepRecord): void {
    this.selectedStepId.set(step._id);
    this.populateDetailPanel(step);
  }

  private populateDetailPanel(step: WorkflowStepRecord): void {
    this.detailValue.set(step.value || '');
    this.detailExpected.set(step.expectedSetting || '');
    this.detailOperator.set(step.operator || '');
    this.detailKettle.set(step.kettle || this.activeBatch()?.kettle || '');
    this.detailStartTime.set(step.startTime || '');
    this.detailDeviationNote.set(step.deviationNote || '');
    this.detailError.set('');
  }

  protected stepToggleOptions(step: WorkflowStepRecord): string[] {
    return step.toggleOptions?.length ? step.toggleOptions : ['OK', 'Not OK'];
  }

  protected setInlineValue(stepId: string, val: string): void {
    this.inlineValues.update((prev) => ({ ...prev, [stepId]: val }));
  }

  protected clickToggleOption(step: WorkflowStepRecord, option: string): void {
    const expected = (step.expectedSetting || '').trim();
    if (expected && option !== expected) {
      this.selectedStepId.set(step._id);
      this.populateDetailPanel(step);
      this.detailValue.set(option);
      this.detailError.set(
        `Value "${option}" differs from standard "${expected}". Enter a deviation note and click Save step.`,
      );
      return;
    }
    this.submitStepMark(step, {
      value: option,
      expectedSetting: step.expectedSetting,
      operator: step.operator,
      kettle: step.kettle || this.activeBatch()?.kettle || '',
      startTime: step.startTime,
      deviationNote: '',
    });
  }

  protected saveInlineStep(step: WorkflowStepRecord): void {
    const raw = (this.inlineValues()[step._id] ?? '').trim();
    if (!raw) {
      this.selectedStepId.set(step._id);
      this.populateDetailPanel(step);
      this.detailError.set('Enter a value before saving.');
      return;
    }
    const expected = (step.expectedSetting || '').trim();
    if (expected && raw !== expected) {
      this.selectedStepId.set(step._id);
      this.populateDetailPanel(step);
      this.detailValue.set(raw);
      this.detailError.set(
        `Value "${raw}" differs from standard "${expected}". Enter a deviation note to save.`,
      );
      return;
    }
    this.submitStepMark(step, {
      value: raw,
      expectedSetting: step.expectedSetting,
      operator: step.operator,
      kettle: step.kettle || this.activeBatch()?.kettle || '',
      startTime: step.startTime,
      deviationNote: '',
    });
  }

  protected saveDetailStep(): void {
    const step = this.selectedStep();
    if (!step) return;
    const value = this.detailValue().trim();
    const expected = this.detailExpected().trim();
    const deviationNote = this.detailDeviationNote().trim();

    if (!value) {
      this.detailError.set('Step value is required.');
      return;
    }
    if (expected && value !== expected && !deviationNote) {
      this.detailError.set(
        `Deviation note is required when value ("${value}") differs from standard ("${expected}").`,
      );
      return;
    }

    this.submitStepMark(step, {
      value,
      expectedSetting: expected,
      operator: this.detailOperator().trim(),
      kettle: this.detailKettle().trim(),
      startTime: this.detailStartTime().trim(),
      deviationNote,
    });
  }

  private submitStepMark(
    step: WorkflowStepRecord,
    data: {
      value: string;
      expectedSetting?: string;
      operator?: string;
      kettle?: string;
      startTime?: string;
      deviationNote?: string;
    },
  ): void {
    const batch = this.activeBatch();
    if (!batch) return;
    const stamp = this.currentStamp();
    this.saving.set(true);
    this.detailError.set('');
    this.error.set('');

    this.api
      .markStep(batch._id, step._id, {
        ...data,
        markedBy: this.markingAs(),
        markedDay: stamp.day,
        markedShift: stamp.shift,
        markedTime: stamp.time,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.applyActiveBatch(updated);
          this.notice.set(`Step #${step.stepNumber} (${step.name}) saved as "${data.value}".`);
        },
        error: (err: unknown) => {
          const msg = workflowError(err);
          this.detailError.set(msg);
          this.error.set(msg);
        },
      });
  }

  protected removeStep(step: WorkflowStepRecord): void {
    const batch = this.activeBatch();
    if (!batch || step.value?.trim()) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .deleteStep(batch._id, step._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          if (this.selectedStepId() === step._id) this.selectedStepId.set(null);
          this.applyActiveBatch(updated);
          this.notice.set(`Removed unmarked step "${step.name}".`);
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  // ── Define Process Steps (Owner / R&D) ─────────────────────────────────────

  protected onSinglePresetChange(presetLabel: string): void {
    this.singleStepPreset.set(presetLabel);
    const found = TOGGLE_PRESETS.find((p) => p.label === presetLabel);
    if (found && found.options.length > 0) {
      this.singleStepCustomOptions.set(found.options.join(', '));
      this.singleStepExpected.set(found.defaultExpected);
    }
  }

  protected onBulkPresetChange(presetLabel: string): void {
    this.bulkStepPreset.set(presetLabel);
    const found = TOGGLE_PRESETS.find((p) => p.label === presetLabel);
    if (found && found.options.length > 0) {
      this.bulkStepCustomOptions.set(found.options.join(', '));
      this.bulkStepExpected.set(found.defaultExpected);
    }
  }

  private parseOptionList(raw: string): string[] {
    return raw
      .split(/[,/|]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  protected addCategory(): void {
    const batch = this.activeBatch();
    const name = this.newCategoryName().trim();
    if (!batch || !name) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .addCategory(batch._id, name)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.newCategoryName.set('');
          this.applyActiveBatch(updated);
          this.singleStepCategory.set(name);
          this.bulkStepCategory.set(name);
          this.notice.set(`Category "${name}" added.`);
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  protected addSingleStep(): void {
    const batch = this.activeBatch();
    const name = this.singleStepName().trim();
    const category = this.singleStepCategory().trim();
    if (!batch || !name || !category) {
      this.error.set('Step name and category are required.');
      return;
    }
    const itemType = this.singleStepType();
    const toggleOptions =
      itemType === 'toggle' ? this.parseOptionList(this.singleStepCustomOptions()) : [];
    this.saving.set(true);
    this.error.set('');
    this.api
      .addStep(batch._id, {
        category,
        name,
        itemType,
        toggleOptions: toggleOptions.length ? toggleOptions : undefined,
        expectedSetting: this.singleStepExpected().trim(),
        unitLabel: this.singleStepUnit().trim(),
        operator: this.singleStepOperator().trim(),
        kettle: this.singleStepKettle().trim(),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.singleStepName.set('');
          this.applyActiveBatch(updated);
          this.notice.set(`Added step "${name}" to ${category}.`);
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  protected addBulkSteps(): void {
    const batch = this.activeBatch();
    const category = this.bulkStepCategory().trim();
    const names = this.bulkStepNames().trim();
    if (!batch || !category || !names) {
      this.error.set('Category and at least one step name are required for bulk add.');
      return;
    }
    const itemType = this.bulkStepType();
    const toggleOptions =
      itemType === 'toggle' ? this.parseOptionList(this.bulkStepCustomOptions()) : [];
    this.saving.set(true);
    this.error.set('');
    this.api
      .bulkAddSteps(batch._id, {
        category,
        names,
        itemType,
        toggleOptions: toggleOptions.length ? toggleOptions : undefined,
        expectedSetting: this.bulkStepExpected().trim(),
        unitLabel: this.bulkStepUnit().trim(),
        operator: this.bulkStepOperator().trim(),
        kettle: this.bulkStepKettle().trim(),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.bulkStepNames.set('');
          this.applyActiveBatch(updated);
          this.notice.set(`Bulk steps added to ${category}.`);
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  // ── New Batch Builder Modal ────────────────────────────────────────────────

  protected openNewBatchModal(): void {
    this.modalError.set('');
    const nextNum = `B-${String(726 + this.batches().length).padStart(4, '0')}`;
    this.nbNumber.set(nextNum);
    this.nbProduct.set('');
    this.nbGrade.set('');
    this.nbKettle.set('R12MT');
    this.nbShift.set('A');
    this.nbSupervisor.set(this.markingAs() || 'V. Navin');
    this.nbPlannedQty.set(12000);
    this.nbUnit.set('kg');
    this.nbStartedAt.set(todayIsoDate());
    this.nbStatus.set('In Progress');
    this.nbCategories.set([...DEFAULT_CATEGORIES]);
    this.nbNewCategory.set('');
    this.nbSteps.set([]);
    this.nbStepCategory.set(DEFAULT_CATEGORIES[0]);
    this.nbStepName.set('');
    this.nbStepType.set('toggle');
    this.nbStepPreset.set('OK / Not OK');
    this.nbStepCustomOptions.set('OK, Not OK');
    this.nbStepExpected.set('OK');
    this.nbStepUnit.set('');
    this.nbStepOperator.set('');
    this.nbStepKettle.set('R12MT');
    this.newBatchOpen.set(true);
  }

  protected onNbPresetChange(presetLabel: string): void {
    this.nbStepPreset.set(presetLabel);
    const found = TOGGLE_PRESETS.find((p) => p.label === presetLabel);
    if (found && found.options.length > 0) {
      this.nbStepCustomOptions.set(found.options.join(', '));
      this.nbStepExpected.set(found.defaultExpected);
    }
  }

  protected addNbCategory(): void {
    const cat = this.nbNewCategory().trim();
    if (!cat || this.nbCategories().includes(cat)) return;
    this.nbCategories.update((list) => [...list, cat]);
    this.nbStepCategory.set(cat);
    this.nbNewCategory.set('');
  }

  protected removeNbCategory(cat: string): void {
    this.nbCategories.update((list) => list.filter((c) => c !== cat));
    this.nbSteps.update((steps) => steps.filter((s) => s.category !== cat));
    const remaining = this.nbCategories();
    if (this.nbStepCategory() === cat) {
      this.nbStepCategory.set(remaining[0] ?? '');
    }
  }

  protected addNbStep(): void {
    const name = this.nbStepName().trim();
    const category = this.nbStepCategory().trim();
    if (!name || !category) {
      this.modalError.set('Select a category and enter a step name.');
      return;
    }
    this.modalError.set('');
    const itemType = this.nbStepType();
    const toggleOptions =
      itemType === 'toggle' ? this.parseOptionList(this.nbStepCustomOptions()) : [];
    this.nbSteps.update((list) => [
      ...list,
      {
        category,
        name,
        itemType,
        toggleOptions: toggleOptions.length ? toggleOptions : undefined,
        expectedSetting: this.nbStepExpected().trim(),
        unitLabel: this.nbStepUnit().trim(),
        operator: this.nbStepOperator().trim(),
        kettle: this.nbStepKettle().trim(),
      },
    ]);
    this.nbStepName.set('');
  }

  protected removeNbStep(index: number): void {
    this.nbSteps.update((list) => list.filter((_, i) => i !== index));
  }

  protected createNewBatch(): void {
    const batchNumber = this.nbNumber().trim();
    const productName = this.nbProduct().trim();
    if (!batchNumber || !productName) {
      this.modalError.set('Batch number and product name are required.');
      return;
    }
    const payload: CreateWorkflowBatchPayload = {
      batchNumber,
      productName,
      grade: this.nbGrade().trim() || undefined,
      kettle: this.nbKettle().trim() || undefined,
      shift: this.nbShift(),
      supervisor: this.nbSupervisor().trim() || undefined,
      plannedQty: Number(this.nbPlannedQty()) || 0,
      actualQty: 0,
      unit: this.nbUnit().trim() || 'kg',
      startedAt: this.nbStartedAt().trim() || undefined,
      status: this.nbStatus(),
      categories: this.nbCategories(),
      steps: this.nbSteps(),
      qualityControl: {
        supervisor1Name: this.nbSupervisor().trim() || 'Supervisor 1',
        supervisor2Name: 'QA Supervisor 2',
        rows: DEFAULT_QC_PARAMETERS.map((parameter) => ({
          parameter,
          supervisor1Value: '',
          supervisor2Value: '',
        })),
      },
    };

    this.saving.set(true);
    this.modalError.set('');
    this.api
      .createBatch(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (created) => {
          this.newBatchOpen.set(false);
          this.notice.set(`Batch ${created.batchNumber} created.`);
          this.applyActiveBatch(created);
          void this.router.navigate(['/others/workflow', created.batchNumber]);
        },
        error: (err: unknown) => this.modalError.set(workflowError(err)),
      });
  }

  // ── Header Edit, Breakdown, Delete ─────────────────────────────────────────

  protected openHeaderEdit(): void {
    const batch = this.activeBatch();
    if (!batch) return;
    this.modalError.set('');
    this.hdrProduct.set(batch.productName);
    this.hdrGrade.set(batch.grade);
    this.hdrKettle.set(batch.kettle);
    this.hdrShift.set(batch.shift);
    this.hdrSupervisor.set(batch.supervisor);
    this.hdrPlannedQty.set(batch.plannedQty);
    this.hdrActualQty.set(batch.actualQty);
    this.hdrUnit.set(batch.unit || 'kg');
    this.hdrStartedAt.set(batch.startedAt);
    this.hdrStatus.set(batch.status);
    this.headerEditOpen.set(true);
  }

  protected saveHeaderEdit(): void {
    const batch = this.activeBatch();
    if (!batch) return;
    if (!this.hdrProduct().trim()) {
      this.modalError.set('Product name is required.');
      return;
    }
    this.saving.set(true);
    this.modalError.set('');
    this.api
      .updateBatch(batch._id, {
        productName: this.hdrProduct().trim(),
        grade: this.hdrGrade().trim(),
        kettle: this.hdrKettle().trim(),
        shift: this.hdrShift(),
        supervisor: this.hdrSupervisor().trim(),
        plannedQty: Number(this.hdrPlannedQty()) || 0,
        actualQty: Number(this.hdrActualQty()) || 0,
        unit: this.hdrUnit().trim() || 'kg',
        startedAt: this.hdrStartedAt().trim(),
        status: this.hdrStatus(),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.headerEditOpen.set(false);
          this.applyActiveBatch(updated);
          this.notice.set(`Batch ${updated.batchNumber} header updated.`);
        },
        error: (err: unknown) => this.modalError.set(workflowError(err)),
      });
  }

  protected openBreakdownModal(step?: WorkflowStepRecord): void {
    const batch = this.activeBatch();
    if (!batch) return;
    this.modalError.set('');
    this.bdStepNumber.set(step?.stepNumber ?? null);
    this.bdKettle.set(step?.kettle || batch.kettle || '');
    this.bdReason.set('');
    this.bdReportedBy.set(this.markingAs() || batch.supervisor || '');
    this.breakdownOpen.set(true);
  }

  protected submitBreakdown(): void {
    const batch = this.activeBatch();
    const reason = this.bdReason().trim();
    if (!batch || !reason) {
      this.modalError.set('Breakdown reason is required.');
      return;
    }
    const stepNo = this.bdStepNumber();
    this.saving.set(true);
    this.modalError.set('');
    this.api
      .reportBreakdown(batch._id, {
        stepNumber: stepNo && stepNo > 0 ? stepNo : undefined,
        kettle: this.bdKettle().trim() || batch.kettle,
        reason,
        reportedBy: this.bdReportedBy().trim() || this.markingAs(),
        reportedAt: new Date().toLocaleString('en-IN'),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.breakdownOpen.set(false);
          this.applyActiveBatch(updated);
          this.notice.set('Breakdown logged on batch record.');
        },
        error: (err: unknown) => this.modalError.set(workflowError(err)),
      });
  }

  protected confirmDeleteBatch(): void {
    const batch = this.activeBatch();
    if (!batch || batch.isWorkedExample) return;
    this.saving.set(true);
    this.api
      .deleteBatch(batch._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.deleteConfirmOpen.set(false);
        }),
      )
      .subscribe({
        next: () => {
          this.notice.set(`Batch ${batch.batchNumber} deleted.`);
          const remaining = this.batches().filter((b) => b._id !== batch._id);
          this.batches.set(remaining);
          const next = remaining.find((b) => b.batchNumber === 'B-0725') ?? remaining[0];
          if (next) {
            void this.router.navigate(['/others/workflow', next.batchNumber]);
          } else {
            this.loadAllBatches();
          }
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  // ── Raw Materials: Standard vs Actual ──────────────────────────────────────

  protected startEditRm(): void {
    const rows = this.activeBatch()?.rawMaterials ?? [];
    this.rmDraft.set(
      rows.map((r) => ({
        materialName: r.materialName,
        workOrderNumber: r.workOrderNumber,
        stdKg: r.stdKg,
        actualKg: r.actualKg,
        note: r.note,
      })),
    );
    this.editingRm.set(true);
  }

  protected addRmRow(): void {
    const batch = this.activeBatch();
    this.rmDraft.update((rows) => [
      ...rows,
      {
        materialName: '',
        workOrderNumber: batch ? `WO-${batch.batchNumber.replace(/^B-/, '')}` : '',
        stdKg: 0,
        actualKg: 0,
        note: '',
      },
    ]);
  }

  protected removeRmRow(index: number): void {
    this.rmDraft.update((rows) => rows.filter((_, i) => i !== index));
  }

  protected updateRmCell(
    index: number,
    field: keyof CreateWorkflowRawMaterialInput,
    value: string | number,
  ): void {
    this.rmDraft.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  protected rmVariance(row: { stdKg: number; actualKg: number }): {
    varianceKg: number;
    variancePct: number;
    flagged: boolean;
  } {
    const std = Number(row.stdKg) || 0;
    const actual = Number(row.actualKg) || 0;
    const varianceKg = Math.round((actual - std) * 100) / 100;
    const variancePct = std > 0 ? Math.round((varianceKg / std) * 1000) / 10 : 0;
    return { varianceKg, variancePct, flagged: Math.abs(variancePct) > 2 };
  }

  protected saveRm(): void {
    const batch = this.activeBatch();
    if (!batch) return;
    const cleaned = this.rmDraft()
      .filter((r) => r.materialName.trim())
      .map((r) => ({
        materialName: r.materialName.trim(),
        workOrderNumber: r.workOrderNumber?.trim() || '',
        stdKg: Number(r.stdKg) || 0,
        actualKg: Number(r.actualKg) || 0,
        note: r.note?.trim() || '',
      }));

    this.saving.set(true);
    this.error.set('');
    this.api
      .updateBatch(batch._id, { rawMaterials: cleaned })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.editingRm.set(false);
          this.applyActiveBatch(updated);
          this.notice.set('Raw material standard vs actual weights saved.');
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  // ── Reactor Operation Chart ────────────────────────────────────────────────

  protected startEditChart(): void {
    const chart = this.activeBatch()?.reactorChart;
    if (!chart) return;
    this.chartDraft.set({ ...chart });
    this.editingChart.set(true);
  }

  protected updateChartField(field: keyof WorkflowReactorChart, value: string): void {
    this.chartDraft.update((c) => ({ ...c, [field]: value }));
  }

  protected saveChart(): void {
    const batch = this.activeBatch();
    if (!batch) return;
    this.saving.set(true);
    this.error.set('');
    this.api
      .updateBatch(batch._id, { reactorChart: this.chartDraft() })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.editingChart.set(false);
          this.applyActiveBatch(updated);
          this.notice.set('Reactor operation chart updated.');
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  // ── Quality Control — Diluted Sample ───────────────────────────────────────

  protected startEditQc(): void {
    const qc = this.activeBatch()?.qualityControl;
    this.qcSup1Name.set(qc?.supervisor1Name || 'Supervisor 1');
    this.qcSup2Name.set(qc?.supervisor2Name || 'Supervisor 2');
    this.qcRowsDraft.set((qc?.rows ?? []).map((r) => ({ ...r })));
    this.editingQc.set(true);
  }

  protected addQcRow(): void {
    this.qcRowsDraft.update((rows) => [
      ...rows,
      { parameter: '', supervisor1Value: '', supervisor2Value: '' },
    ]);
  }

  protected removeQcRow(index: number): void {
    this.qcRowsDraft.update((rows) => rows.filter((_, i) => i !== index));
  }

  protected updateQcRow(index: number, field: keyof WorkflowQualityControlRow, value: string): void {
    this.qcRowsDraft.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  protected saveQc(): void {
    const batch = this.activeBatch();
    if (!batch) return;
    const rows = this.qcRowsDraft()
      .filter((r) => r.parameter.trim())
      .map((r) => ({
        parameter: r.parameter.trim(),
        supervisor1Value: r.supervisor1Value.trim(),
        supervisor2Value: r.supervisor2Value.trim(),
      }));
    this.saving.set(true);
    this.error.set('');
    this.api
      .updateBatch(batch._id, {
        qualityControl: {
          supervisor1Name: this.qcSup1Name().trim() || 'Supervisor 1',
          supervisor2Name: this.qcSup2Name().trim() || 'Supervisor 2',
          rows,
        },
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.editingQc.set(false);
          this.applyActiveBatch(updated);
          this.notice.set('Quality control readings saved.');
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  // ── Yield & Totals ─────────────────────────────────────────────────────────

  protected startEditYield(): void {
    const y = this.activeBatch()?.yieldTotals;
    if (!y) return;
    this.yieldDraft.set({ ...y });
    this.editingYield.set(true);
  }

  protected updateYieldField(field: keyof WorkflowYieldTotals, value: string | number): void {
    this.yieldDraft.update((y) => ({ ...y, [field]: value }));
  }

  protected saveYield(): void {
    const batch = this.activeBatch();
    if (!batch) return;
    const d = this.yieldDraft();
    this.saving.set(true);
    this.error.set('');
    this.api
      .updateBatch(batch._id, {
        yieldTotals: {
          theoreticalDistillateOutKg: Number(d.theoreticalDistillateOutKg) || 0,
          expectedYieldKg: Number(d.expectedYieldKg) || 0,
          actualYieldKg: Number(d.actualYieldKg) || 0,
          shortageKg: Number(d.shortageKg) || 0,
          grandTotalChargedKg: Number(d.grandTotalChargedKg) || 0,
          signedBy: String(d.signedBy || '').trim(),
        },
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.editingYield.set(false);
          this.applyActiveBatch(updated);
          this.notice.set('Yield and totals saved.');
        },
        error: (err: unknown) => this.error.set(workflowError(err)),
      });
  }

  protected batchStatusTone(status: WorkflowBatchStatus): string {
    switch (status) {
      case 'Completed':
        return 'converted';
      case 'In Progress':
        return 'sent';
      default:
        return 'draft';
    }
  }

  protected stepHistoryList(step: WorkflowStepRecord): WorkflowStepHistoryEntry[] {
    return [...(step.history ?? [])].reverse();
  }
}
