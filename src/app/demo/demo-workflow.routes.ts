import type { HttpInterceptorFn } from '@angular/common/http';
import type {
  BulkAddWorkflowStepsPayload,
  CreateWorkflowBatchPayload,
  CreateWorkflowBreakdownPayload,
  CreateWorkflowRawMaterialInput,
  CreateWorkflowStepInput,
  MarkWorkflowStepPayload,
  UpdateWorkflowBatchPayload,
  WorkflowBatchRecord,
  WorkflowBatchStatus,
  WorkflowBreakdownRecord,
  WorkflowRawMaterialRow,
  WorkflowShift,
  WorkflowStepRecord,
} from '../interface/workflow';
import { round2 } from '../utils/gst';
import type { DemoRouteHelpers } from './demo-purchase-stocks.routes';

const B0725_CATEGORIES = [
  'Machinery check',
  'Valves before charging',
  'Fuel & power',
  'Charged ON',
  'After charge checks',
  'After reflection',
] as const;

interface SeedStepBlueprint {
  stepNumber: number;
  category: (typeof B0725_CATEGORIES)[number];
  name: string;
  itemType: 'toggle' | 'number' | 'text';
  toggleOptions: string[];
  expectedSetting: string;
  value: string;
  unitLabel?: string;
  markedTime?: string;
  operator?: string;
}

const B0725_STEP_BLUEPRINTS: readonly SeedStepBlueprint[] = [
  { stepNumber: 1, category: 'Machinery check', name: 'Agitator motor & gearbox check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:05' },
  { stepNumber: 2, category: 'Machinery check', name: 'Reactor heating & cooling jacket check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:08' },
  { stepNumber: 3, category: 'Machinery check', name: 'Condenser & packed column check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:10' },
  { stepNumber: 4, category: 'Machinery check', name: 'Thermocouple & temperature indicator check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:12' },
  { stepNumber: 5, category: 'Machinery check', name: 'Vacuum pump & seal water check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:15' },
  { stepNumber: 6, category: 'Machinery check', name: 'Nitrogen blanketing line pressure check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:18' },
  { stepNumber: 7, category: 'Machinery check', name: 'Diluter tank & transfer pump check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:20' },

  { stepNumber: 8, category: 'Valves before charging', name: 'Bottom discharge valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Closed', value: 'Closed', markedTime: '14:25' },
  { stepNumber: 9, category: 'Valves before charging', name: 'Condenser cooling water inlet valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Open', value: 'Open', markedTime: '14:26' },
  { stepNumber: 10, category: 'Valves before charging', name: 'Condenser cooling water outlet valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Open', value: 'Open', markedTime: '14:27' },
  { stepNumber: 11, category: 'Valves before charging', name: 'Vacuum line isolation valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Closed', value: '' },
  { stepNumber: 12, category: 'Valves before charging', name: 'Nitrogen purge inlet valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Open', value: 'Open', markedTime: '14:29' },
  { stepNumber: 13, category: 'Valves before charging', name: 'Transfer line to diluter valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Closed', value: 'Closed', markedTime: '14:30' },
  { stepNumber: 14, category: 'Valves before charging', name: 'Glycol / solvent drain valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Closed', value: 'Closed', markedTime: '14:31' },
  { stepNumber: 15, category: 'Valves before charging', name: 'Receiver tank vent valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Open', value: 'Open', markedTime: '14:32' },
  { stepNumber: 16, category: 'Valves before charging', name: 'Scrubber bypass valve', itemType: 'toggle', toggleOptions: ['Open', 'Closed'], expectedSetting: 'Closed', value: '' },

  { stepNumber: 17, category: 'Fuel & power', name: 'Diesel / fuel oil meter reading', itemType: 'number', toggleOptions: [], expectedSetting: '', value: '400', unitLabel: 'L', markedTime: '14:35' },
  { stepNumber: 18, category: 'Fuel & power', name: 'Power meter reading', itemType: 'number', toggleOptions: [], expectedSetting: '', value: '495.020', unitLabel: 'kWh', markedTime: '14:36' },

  { stepNumber: 19, category: 'Charged ON', name: 'Maleic Anhydride (MA) charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:45' },
  { stepNumber: 20, category: 'Charged ON', name: 'Phthalic Anhydride (PA) charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '14:55' },
  { stepNumber: 21, category: 'Charged ON', name: 'Propylene Glycol (PG) charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '15:05' },
  { stepNumber: 22, category: 'Charged ON', name: 'Monoethylene Glycol (MEG) charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '15:15' },
  { stepNumber: 23, category: 'Charged ON', name: 'Diethylene Glycol (DEG) charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '15:25' },
  { stepNumber: 24, category: 'Charged ON', name: 'Hydroquinone (HQ I/II/III) charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '15:30' },
  { stepNumber: 25, category: 'Charged ON', name: 'Styrene monomer charged', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '19:40' },

  { stepNumber: 26, category: 'After charge checks', name: 'Manhole cover & charging port bolted tight', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: '' },
  { stepNumber: 27, category: 'After charge checks', name: 'Agitator amp load after full charge', itemType: 'number', toggleOptions: [], expectedSetting: '', value: '', unitLabel: 'A' },
  { stepNumber: 28, category: 'After charge checks', name: 'Initial reaction temperature check', itemType: 'number', toggleOptions: [], expectedSetting: '', value: '180', unitLabel: '°C', markedTime: '16:10' },
  { stepNumber: 29, category: 'After charge checks', name: 'Packed column top vapour temperature', itemType: 'number', toggleOptions: [], expectedSetting: '', value: '108', unitLabel: '°C', markedTime: '17:00' },
  { stepNumber: 30, category: 'After charge checks', name: 'Distillate water collection & clarity check', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '18:20' },

  { stepNumber: 31, category: 'After reflection', name: 'Reactor cooling & transfer to diluter', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '19:30' },
  { stepNumber: 32, category: 'After reflection', name: 'Styrene dilution mixing & temperature check', itemType: 'number', toggleOptions: [], expectedSetting: '', value: '75', unitLabel: '°C', markedTime: '20:15' },
  { stepNumber: 33, category: 'After reflection', name: 'Final batch filtration & drumming clearance', itemType: 'toggle', toggleOptions: ['OK', 'Not OK'], expectedSetting: 'OK', value: 'OK', markedTime: '21:00' },
];

const STAFF_NAMES = [
  'J. Arun Pandi',
  'V. Navin',
  'A. Vikram',
  'R. Karthikeyan',
  'M. Senthil Kumar',
  'S. Pradeep Raj',
];

let workflowSeq = 100;
function nextWfId(prefix: string): string {
  workflowSeq += 1;
  return `${prefix}-${workflowSeq}`;
}

function computeRawMaterial(rm: CreateWorkflowRawMaterialInput): WorkflowRawMaterialRow {
  const stdKg = round2(Number(rm.stdKg ?? 0));
  const actualKg = round2(Number(rm.actualKg ?? 0));
  const varianceKg = round2(actualKg - stdKg);
  const variancePct = stdKg > 0 ? Math.round((varianceKg / stdKg) * 1000) / 10 : 0;
  return {
    _id: nextWfId('wfrm'),
    materialName: rm.materialName,
    workOrderNumber: rm.workOrderNumber ?? '',
    stdKg,
    actualKg,
    varianceKg,
    variancePct,
    flagged: Math.abs(variancePct) > 2,
    note: rm.note ?? '',
  };
}

function buildWorkedExampleB0725(): WorkflowBatchRecord {
  const kettle = 'R12MT';
  const markedBy = 'J. Arun Pandi';
  const markedDay = '21/07/26';
  const markedShift = 'B';

  const steps: WorkflowStepRecord[] = B0725_STEP_BLUEPRINTS.map((bp) => {
    const isMarked = bp.value !== '';
    const time = isMarked ? (bp.markedTime ?? '14:00') : '';
    const operator = bp.operator ?? (isMarked ? 'J. Arun Pandi' : '');
    return {
      _id: `wf-step-0725-${bp.stepNumber}`,
      stepNumber: bp.stepNumber,
      category: bp.category,
      name: bp.name,
      itemType: bp.itemType,
      toggleOptions: [...bp.toggleOptions],
      expectedSetting: bp.expectedSetting,
      value: bp.value,
      unitLabel: bp.unitLabel ?? '',
      operator,
      kettle,
      startTime: time,
      deviationNote: '',
      isDeviation: false,
      markedBy: isMarked ? markedBy : '',
      markedDay: isMarked ? markedDay : '',
      markedShift: isMarked ? markedShift : '',
      markedTime: time,
      history: isMarked
        ? [
            {
              value: bp.value,
              expectedSetting: bp.expectedSetting,
              markedBy,
              markedDay,
              markedShift,
              markedTime: time,
              kettle,
              operator,
              deviationNote: '',
              isDeviation: false,
            },
          ]
        : [],
    };
  });

  const rawMaterials: WorkflowRawMaterialRow[] = [
    { materialName: 'MA', workOrderNumber: 'WO-0725', stdKg: 1625, actualKg: 1625, note: 'Within tolerance' },
    { materialName: 'PA', workOrderNumber: 'WO-0725', stdKg: 3325, actualKg: 3325, note: 'Within tolerance' },
    { materialName: 'PG', workOrderNumber: 'WO-0725', stdKg: 755, actualKg: 755, note: 'Within tolerance' },
    { materialName: 'MEG', workOrderNumber: 'WO-0725', stdKg: 1725, actualKg: 1725, note: 'Within tolerance' },
    { materialName: 'DEG', workOrderNumber: 'WO-0725', stdKg: 290, actualKg: 290, note: 'Within tolerance' },
    { materialName: 'HQ I/II/III', workOrderNumber: 'WO-0725', stdKg: 1, actualKg: 1, note: 'Within tolerance' },
    { materialName: 'Styrene', workOrderNumber: 'WO-0725', stdKg: 4550, actualKg: 4720, note: 'Deviation' },
  ].map(computeRawMaterial);

  return {
    _id: 'wf-b0725',
    batchNumber: 'B-0725',
    productName: 'Resin 002-0725',
    grade: '002-0725',
    kettle,
    shift: 'B',
    supervisor: 'V. Navin',
    plannedQty: 11830,
    actualQty: 11823,
    unit: 'kg',
    startedAt: '21/07/26',
    status: 'In Progress',
    isWorkedExample: true,
    categories: [...B0725_CATEGORIES],
    steps,
    rawMaterials,
    reactorChart: {
      title: 'batch 0725 · product code 002-0725 · dated 21/07/26',
      productCode: '002-0725',
      dated: '21/07/26',
      maxMaterialTemp: '245-250 °C',
      maxCondenserTemp: '105-115 °C',
      maxTransferTemp: '175-180 °C',
      finalReactorViscosity: 'Tack free / flexible solid / brittle',
      acidValue4thHour: '75-85 mg KOH/g',
      acidValue6thHour: '50-55 mg KOH/g',
      maxDiluterTemp: '75 +/- 5 °C',
    },
    qualityControl: {
      supervisor1Name: 'J. Arun Pandi',
      supervisor2Name: 'A. Vikram',
      rows: [
        { parameter: 'Clarity', supervisor1Value: 'Clear', supervisor2Value: 'Clear' },
        { parameter: 'Colour', supervisor1Value: 'Pale Yellow', supervisor2Value: 'Pale Yellow' },
        { parameter: 'Appearance', supervisor1Value: 'Clear viscous liquid', supervisor2Value: 'Clear viscous liquid' },
        { parameter: 'Viscosity B4 Ford cup', supervisor1Value: '185 sec', supervisor2Value: '188 sec' },
        { parameter: 'Acid value', supervisor1Value: '24.5 mg KOH/g', supervisor2Value: '24.8 mg KOH/g' },
        { parameter: 'Gel time', supervisor1Value: '14 min 20 sec', supervisor2Value: '14 min 30 sec' },
        { parameter: 'Peak time from GT', supervisor1Value: '6 min 10 sec', supervisor2Value: '6 min 05 sec' },
        { parameter: 'Peak temp', supervisor1Value: '162 °C', supervisor2Value: '161 °C' },
      ],
    },
    yieldTotals: {
      theoreticalDistillateOutKg: 620,
      expectedYieldKg: 11830,
      actualYieldKg: 11823,
      shortageKg: 7,
      grandTotalChargedKg: 12450,
      signedBy: 'J. Arun Pandi',
    },
    breakdowns: [],
    createdAt: '2026-07-21T08:00:00.000Z',
    updatedAt: '2026-07-21T15:30:00.000Z',
  };
}

function createInitialWorkflowBatches(): WorkflowBatchRecord[] {
  const b0725 = buildWorkedExampleB0725();
  const extraSpecs: Array<readonly [string, string, string, WorkflowShift, WorkflowBatchStatus]> = [
    ['Resin 001-0726', '001-0726', 'R12MT', 'A', 'Completed'],
    ['Resin PC-0727', 'PC-0727', 'R12MT', 'B', 'Completed'],
    ['Isophthalic 200-0728', 'ISO-0728', 'R8MT', 'C', 'In Progress'],
    ['GP Gelcoat-0729', 'GC-0729', 'R5MT', 'A', 'Completed'],
    ['Manhole 4041-0730', '4041-0730', 'R12MT', 'B', 'In Progress'],
    ['Epoxy SR128-0731', 'EP-0731', 'R8MT', 'A', 'Completed'],
    ['Vinyl Ester 811-0732', 'VE-0732', 'R5MT', 'C', 'In Progress'],
    ['Alkyd 70%-0733', 'ALK-0733', 'R12MT', 'B', 'Completed'],
    ['Thixo Resin-0734', 'THX-0734', 'R8MT', 'A', 'Draft'],
    ['Casting 2021-0735', 'CR-0735', 'R5MT', 'B', 'In Progress'],
    ['ECO 002-0736', 'ECO-0736', 'R12MT', 'C', 'Completed'],
    ['FR Resin 600-0737', 'FR-0737', 'R8MT', 'A', 'Draft'],
  ];

  const extraBatches: WorkflowBatchRecord[] = extraSpecs.map(([productName, grade, kettle, shift, status], idx) => {
    const base = buildWorkedExampleB0725();
    const num = 726 + idx;
    const batchNumber = `B-${num}`;
    const plannedQty = 8000 + (idx % 4) * 1500;
    const actualQty =
      status === 'Completed' ? plannedQty - 12 : status === 'In Progress' ? Math.round(plannedQty * 0.6) : 0;
    const dated = `${String(10 + idx).padStart(2, '0')}/08/26`;
    const supervisor = STAFF_NAMES[idx % STAFF_NAMES.length];

    return {
      ...base,
      _id: `wf-b${num}`,
      batchNumber,
      productName,
      grade,
      kettle,
      shift,
      supervisor,
      plannedQty,
      actualQty,
      startedAt: dated,
      status,
      isWorkedExample: false,
      steps: base.steps.map((s, sIdx) => {
        const keepValue = status === 'Completed' || (status === 'In Progress' && sIdx <= 18) || (status === 'Draft' && sIdx <= 5);
        return {
          ...s,
          _id: `wf-step-${num}-${s.stepNumber}`,
          kettle,
          value: keepValue ? s.value : '',
          markedBy: keepValue && s.value ? supervisor : '',
          markedDay: keepValue && s.value ? dated : '',
          markedShift: keepValue && s.value ? shift : '',
          markedTime: keepValue && s.value ? s.markedTime : '',
          history: [],
        };
      }),
      rawMaterials: base.rawMaterials.map((rm, rIdx) => ({
        ...rm,
        _id: `wf-rm-${num}-${rIdx + 1}`,
        workOrderNumber: `WO-2026-${String(idx + 1).padStart(4, '0')}`,
      })),
      reactorChart: {
        ...base.reactorChart,
        title: `batch ${num} · product code ${grade} · dated ${dated}`,
        productCode: grade,
        dated,
      },
      yieldTotals: {
        ...base.yieldTotals,
        expectedYieldKg: plannedQty,
        actualYieldKg: actualQty,
        shortageKg: Math.max(0, plannedQty - actualQty),
        grandTotalChargedKg: plannedQty + 600,
        signedBy: supervisor,
      },
      breakdowns:
        idx === 2
          ? [
              {
                _id: `wf-bd-${num}-1`,
                stepNumber: 12,
                kettle,
                reason: 'Condenser cooling water pressure dip (resolved in 15 min)',
                reportedBy: supervisor,
                reportedAt: '2026-08-12T10:15:00.000Z',
              },
            ]
          : [],
      createdAt: `2026-08-${String(10 + idx).padStart(2, '0')}T08:00:00.000Z`,
      updatedAt: `2026-08-${String(10 + idx).padStart(2, '0')}T16:00:00.000Z`,
    };
  });

  return [b0725, ...extraBatches];
}

const workflowBatches: WorkflowBatchRecord[] = createInitialWorkflowBatches();

function formatTodayDdMmYy(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

function formatTimeHhMm(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

function mergeCategories(existing: string[], additions: string[]): string[] {
  const seen = new Set(existing.map((c) => c.toLowerCase()));
  const result = [...existing];
  for (const raw of additions) {
    const cat = raw.trim();
    if (!cat) continue;
    if (!seen.has(cat.toLowerCase())) {
      seen.add(cat.toLowerCase());
      result.push(cat);
    }
  }
  return result;
}

function nextStepNumber(steps: WorkflowStepRecord[]): number {
  if (steps.length === 0) return 1;
  return Math.max(...steps.map((s) => s.stepNumber || 0)) + 1;
}

function makeStep(input: CreateWorkflowStepInput, stepNumber: number, fallbackKettle: string): WorkflowStepRecord {
  const itemType = input.itemType ?? 'toggle';
  const toggleOptions =
    itemType === 'toggle'
      ? input.toggleOptions && input.toggleOptions.length > 0
        ? [...input.toggleOptions]
        : ['OK', 'Not OK']
      : [];
  return {
    _id: nextWfId('wfstep'),
    stepNumber,
    category: input.category,
    name: input.name,
    itemType,
    toggleOptions,
    expectedSetting: input.expectedSetting ?? '',
    value: '',
    unitLabel: input.unitLabel ?? '',
    operator: input.operator ?? '',
    kettle: input.kettle || fallbackKettle,
    startTime: input.startTime ?? '',
    deviationNote: '',
    isDeviation: false,
    markedBy: '',
    markedDay: '',
    markedShift: '',
    markedTime: '',
    history: [],
  };
}

function findBatch(idOrBatchNumber: string): WorkflowBatchRecord | undefined {
  const key = decodeURIComponent(idOrBatchNumber).trim();
  const lower = key.toLowerCase();
  return workflowBatches.find((b) => b._id === key || b.batchNumber.toLowerCase() === lower);
}

function findStepIndex(steps: WorkflowStepRecord[], stepId: string): number {
  const clean = decodeURIComponent(stepId).trim();
  const byId = steps.findIndex((s) => s._id === clean);
  if (byId !== -1) return byId;
  if (/^\d+$/.test(clean)) {
    const num = Number(clean);
    return steps.findIndex((s) => s.stepNumber === num);
  }
  return -1;
}

function cloneBatch(b: WorkflowBatchRecord): WorkflowBatchRecord {
  return structuredClone(b);
}

export function handleWorkflowDemoRoute(
  path: string,
  method: string,
  urlWithParams: string,
  body: Record<string, unknown>,
  h: DemoRouteHelpers,
): ReturnType<HttpInterceptorFn> | null {
  if (!path.startsWith('/api/others/workflow')) return null;

  const { ok, fail, actorName } = h;
  const query = new URLSearchParams(urlWithParams.split('?')[1] ?? '');

  // 1. GET /api/others/workflow/batches
  if (path === '/api/others/workflow/batches' && method === 'GET') {
    const status = query.get('status') ?? '';
    const search = (query.get('search') ?? '').trim().toLowerCase();
    const list = workflowBatches
      .filter((b) => {
        if (status && status !== 'all' && b.status !== status) return false;
        if (search) {
          const hay = `${b.batchNumber} ${b.productName} ${b.grade} ${b.kettle} ${b.supervisor}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.isWorkedExample) - Number(a.isWorkedExample))
      .map(cloneBatch);
    return ok(list);
  }

  // 2. POST /api/others/workflow/batches
  if (path === '/api/others/workflow/batches' && method === 'POST') {
    const dto = body as unknown as CreateWorkflowBatchPayload;
    const cleanBatchNumber = String(dto.batchNumber ?? '').trim();
    if (!cleanBatchNumber) return fail(400, 'Batch number is required');
    if (workflowBatches.some((b) => b.batchNumber.toLowerCase() === cleanBatchNumber.toLowerCase())) {
      return fail(409, `Workflow batch '${cleanBatchNumber}' already exists`);
    }

    const kettle = dto.kettle ?? 'R12MT';
    const stepInputs = dto.steps ?? [];
    const categories = mergeCategories(
      dto.categories ?? ['Machinery check', 'Valves before charging', 'Fuel & power', 'Charged ON', 'After charge checks', 'After reflection'],
      stepInputs.map((s) => s.category),
    );
    const steps = stepInputs.map((s, idx) => makeStep(s, idx + 1, kettle));
    const rawMaterials = (dto.rawMaterials ?? []).map(computeRawMaterial);
    const expectedYieldKg = dto.yieldTotals?.expectedYieldKg ?? 0;
    const actualYieldKg = dto.yieldTotals?.actualYieldKg ?? 0;
    const shortageKg = dto.yieldTotals?.shortageKg ?? round2(expectedYieldKg - actualYieldKg);
    const startedAt = dto.startedAt || formatTodayDdMmYy();
    const nowIso = new Date().toISOString();

    const created: WorkflowBatchRecord = {
      _id: nextWfId('wf'),
      batchNumber: cleanBatchNumber,
      productName: dto.productName,
      grade: dto.grade ?? '',
      kettle,
      shift: dto.shift ?? 'A',
      supervisor: dto.supervisor ?? actorName(),
      plannedQty: Number(dto.plannedQty ?? 0),
      actualQty: Number(dto.actualQty ?? 0),
      unit: dto.unit ?? 'kg',
      startedAt,
      status: dto.status ?? 'Draft',
      isWorkedExample: false,
      categories,
      steps,
      rawMaterials,
      reactorChart: {
        title: dto.reactorChart?.title ?? '',
        productCode: dto.reactorChart?.productCode ?? (dto.grade ?? ''),
        dated: dto.reactorChart?.dated ?? startedAt,
        maxMaterialTemp: dto.reactorChart?.maxMaterialTemp ?? '',
        maxCondenserTemp: dto.reactorChart?.maxCondenserTemp ?? '',
        maxTransferTemp: dto.reactorChart?.maxTransferTemp ?? '',
        finalReactorViscosity: dto.reactorChart?.finalReactorViscosity ?? '',
        acidValue4thHour: dto.reactorChart?.acidValue4thHour ?? '',
        acidValue6thHour: dto.reactorChart?.acidValue6thHour ?? '',
        maxDiluterTemp: dto.reactorChart?.maxDiluterTemp ?? '',
      },
      qualityControl: {
        supervisor1Name: dto.qualityControl?.supervisor1Name ?? '',
        supervisor2Name: dto.qualityControl?.supervisor2Name ?? '',
        rows: dto.qualityControl?.rows ? [...dto.qualityControl.rows] : [],
      },
      yieldTotals: {
        theoreticalDistillateOutKg: dto.yieldTotals?.theoreticalDistillateOutKg ?? 0,
        expectedYieldKg,
        actualYieldKg,
        shortageKg,
        grandTotalChargedKg: dto.yieldTotals?.grandTotalChargedKg ?? 0,
        signedBy: dto.yieldTotals?.signedBy ?? '',
      },
      breakdowns: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    workflowBatches.unshift(created);
    return ok(cloneBatch(created));
  }

  // 3. POST /api/others/workflow/batches/:id/categories
  const catMatch = /^\/api\/others\/workflow\/batches\/([^/]+)\/categories$/.exec(path);
  if (catMatch && method === 'POST') {
    const batch = findBatch(catMatch[1]);
    if (!batch) return fail(404, `Workflow batch '${catMatch[1]}' not found`);
    const categoryName = String(body['name'] ?? body['category'] ?? '').trim();
    if (!categoryName) return fail(400, 'Category name is required');
    if (batch.categories.some((c) => c.toLowerCase() === categoryName.toLowerCase())) {
      return fail(409, `Category '${categoryName}' already exists`);
    }
    batch.categories.push(categoryName);
    batch.updatedAt = new Date().toISOString();
    return ok(cloneBatch(batch));
  }

  // 4. POST /api/others/workflow/batches/:id/steps/bulk
  const bulkStepMatch = /^\/api\/others\/workflow\/batches\/([^/]+)\/steps\/bulk$/.exec(path);
  if (bulkStepMatch && method === 'POST') {
    const batch = findBatch(bulkStepMatch[1]);
    if (!batch) return fail(404, `Workflow batch '${bulkStepMatch[1]}' not found`);
    const dto = body as unknown as BulkAddWorkflowStepsPayload;
    const rawNames = Array.isArray(dto.names) ? dto.names : String(dto.names ?? '').split(/[\r\n/]+/);
    const parsedNames = rawNames.map((n) => n.trim()).filter(Boolean);
    if (parsedNames.length === 0) return fail(400, 'At least one step name is required');

    batch.categories = mergeCategories(batch.categories, [dto.category]);
    let nextNum = nextStepNumber(batch.steps);
    for (const name of parsedNames) {
      batch.steps.push(
        makeStep(
          {
            category: dto.category,
            name,
            itemType: dto.itemType,
            toggleOptions: dto.toggleOptions,
            expectedSetting: dto.expectedSetting,
            unitLabel: dto.unitLabel,
            operator: dto.operator,
            kettle: dto.kettle,
            startTime: '',
          },
          nextNum++,
          batch.kettle,
        ),
      );
    }
    batch.updatedAt = new Date().toISOString();
    return ok(cloneBatch(batch));
  }

  // 5. POST /api/others/workflow/batches/:id/steps
  const addStepMatch = /^\/api\/others\/workflow\/batches\/([^/]+)\/steps$/.exec(path);
  if (addStepMatch && method === 'POST') {
    const batch = findBatch(addStepMatch[1]);
    if (!batch) return fail(404, `Workflow batch '${addStepMatch[1]}' not found`);
    const dto = body as unknown as CreateWorkflowStepInput;
    batch.categories = mergeCategories(batch.categories, [dto.category]);
    const nextNum = nextStepNumber(batch.steps);
    batch.steps.push(makeStep(dto, nextNum, batch.kettle));
    batch.updatedAt = new Date().toISOString();
    return ok(cloneBatch(batch));
  }

  // 6 & 7. PATCH / DELETE /api/others/workflow/batches/:id/steps/:stepId
  const stepMatch = /^\/api\/others\/workflow\/batches\/([^/]+)\/steps\/([^/]+)$/.exec(path);
  if (stepMatch) {
    const batch = findBatch(stepMatch[1]);
    if (!batch) return fail(404, `Workflow batch '${stepMatch[1]}' not found`);
    const idx = findStepIndex(batch.steps, stepMatch[2]);
    if (idx === -1) return fail(404, 'Workflow step not found');
    const step = batch.steps[idx];

    if (method === 'DELETE') {
      const isMarked =
        step.value.trim() !== '' || step.markedBy.trim() !== '' || (Array.isArray(step.history) && step.history.length > 0);
      if (isMarked) {
        return fail(409, 'Cannot remove a step that has already been marked');
      }
      batch.steps.splice(idx, 1);
      batch.updatedAt = new Date().toISOString();
      return ok(cloneBatch(batch));
    }

    if (method === 'PATCH') {
      const dto = body as unknown as MarkWorkflowStepPayload;
      const effectiveValue = String(dto.value ?? '').trim();
      const effectiveExpected = (
        dto.expectedSetting !== undefined ? String(dto.expectedSetting) : step.expectedSetting
      ).trim();
      const deviationNote = String(dto.deviationNote ?? '').trim();
      const isDeviation = effectiveExpected !== '' && effectiveValue !== effectiveExpected;

      if (isDeviation && !deviationNote) {
        return fail(400, 'Deviation note is required when value differs from expected setting');
      }

      const now = new Date();
      const markedBy = dto.markedBy?.trim() || actorName() || 'Admin';
      const markedDay = dto.markedDay?.trim() || formatTodayDdMmYy(now);
      const markedShift = dto.markedShift?.trim() || batch.shift;
      const markedTime = dto.markedTime?.trim() || formatTimeHhMm(now);
      const kettle = dto.kettle !== undefined ? dto.kettle.trim() : step.kettle || batch.kettle;
      const operator = dto.operator !== undefined ? dto.operator.trim() : step.operator || markedBy;
      const startTime = dto.startTime !== undefined ? dto.startTime.trim() : step.startTime || markedTime;

      step.value = effectiveValue;
      step.expectedSetting = effectiveExpected;
      step.operator = operator;
      step.kettle = kettle;
      step.startTime = startTime;
      step.deviationNote = deviationNote;
      step.isDeviation = isDeviation;
      step.markedBy = markedBy;
      step.markedDay = markedDay;
      step.markedShift = markedShift;
      step.markedTime = markedTime;

      step.history.push({
        value: effectiveValue,
        expectedSetting: effectiveExpected,
        markedBy,
        markedDay,
        markedShift,
        markedTime,
        kettle,
        operator,
        deviationNote,
        isDeviation,
      });

      if (batch.status === 'Draft') {
        batch.status = 'In Progress';
      }
      batch.updatedAt = now.toISOString();
      return ok(cloneBatch(batch));
    }
  }

  // 8. POST /api/others/workflow/batches/:id/breakdowns
  const bdMatch = /^\/api\/others\/workflow\/batches\/([^/]+)\/breakdowns$/.exec(path);
  if (bdMatch && method === 'POST') {
    const batch = findBatch(bdMatch[1]);
    if (!batch) return fail(404, `Workflow batch '${bdMatch[1]}' not found`);
    const dto = body as unknown as CreateWorkflowBreakdownPayload;
    const reason = String(dto.reason ?? '').trim();
    if (!reason) return fail(400, 'Breakdown reason is required');

    const entry: WorkflowBreakdownRecord = {
      _id: nextWfId('wfbd'),
      ...(dto.stepNumber !== undefined ? { stepNumber: Number(dto.stepNumber) } : {}),
      kettle: dto.kettle?.trim() || batch.kettle,
      reason,
      reportedBy: dto.reportedBy?.trim() || actorName() || 'System',
      reportedAt: dto.reportedAt?.trim() || new Date().toISOString(),
    };
    batch.breakdowns.push(entry);
    batch.updatedAt = new Date().toISOString();
    return ok(cloneBatch(batch));
  }

  // 9, 10, 11. GET / PATCH / DELETE /api/others/workflow/batches/:id
  const batchMatch = /^\/api\/others\/workflow\/batches\/([^/]+)$/.exec(path);
  if (batchMatch) {
    const batch = findBatch(batchMatch[1]);
    if (!batch) return fail(404, `Workflow batch '${batchMatch[1]}' not found`);

    if (method === 'GET') {
      return ok(cloneBatch(batch));
    }

    if (method === 'PATCH') {
      const dto = body as unknown as UpdateWorkflowBatchPayload & { categories?: string[] };
      if (dto.batchNumber !== undefined && dto.batchNumber.toLowerCase() !== batch.batchNumber.toLowerCase()) {
        if (workflowBatches.some((b) => b._id !== batch._id && b.batchNumber.toLowerCase() === dto.batchNumber!.toLowerCase())) {
          return fail(409, `Workflow batch '${dto.batchNumber}' already exists`);
        }
        batch.batchNumber = dto.batchNumber;
      }
      if (dto.productName !== undefined) batch.productName = dto.productName;
      if (dto.grade !== undefined) batch.grade = dto.grade;
      if (dto.kettle !== undefined) batch.kettle = dto.kettle;
      if (dto.shift !== undefined) batch.shift = dto.shift;
      if (dto.supervisor !== undefined) batch.supervisor = dto.supervisor;
      if (dto.plannedQty !== undefined) batch.plannedQty = Number(dto.plannedQty);
      if (dto.actualQty !== undefined) batch.actualQty = Number(dto.actualQty);
      if (dto.unit !== undefined) batch.unit = dto.unit;
      if (dto.startedAt !== undefined) batch.startedAt = dto.startedAt;
      if (dto.status !== undefined) batch.status = dto.status;
      if (dto.categories !== undefined) {
        batch.categories = mergeCategories(dto.categories, batch.steps.map((s) => s.category));
      }
      if (dto.rawMaterials !== undefined) {
        batch.rawMaterials = dto.rawMaterials.map(computeRawMaterial);
      }
      if (dto.reactorChart !== undefined) {
        batch.reactorChart = { ...batch.reactorChart, ...dto.reactorChart };
      }
      if (dto.qualityControl !== undefined) {
        batch.qualityControl = {
          supervisor1Name: dto.qualityControl.supervisor1Name ?? batch.qualityControl.supervisor1Name,
          supervisor2Name: dto.qualityControl.supervisor2Name ?? batch.qualityControl.supervisor2Name,
          rows: dto.qualityControl.rows ?? batch.qualityControl.rows,
        };
      }
      if (dto.yieldTotals !== undefined) {
        const expectedYieldKg = dto.yieldTotals.expectedYieldKg ?? batch.yieldTotals.expectedYieldKg;
        const actualYieldKg = dto.yieldTotals.actualYieldKg ?? batch.yieldTotals.actualYieldKg;
        const shortageKg =
          dto.yieldTotals.shortageKg !== undefined
            ? dto.yieldTotals.shortageKg
            : round2(expectedYieldKg - actualYieldKg);
        batch.yieldTotals = {
          theoreticalDistillateOutKg:
            dto.yieldTotals.theoreticalDistillateOutKg ?? batch.yieldTotals.theoreticalDistillateOutKg,
          expectedYieldKg,
          actualYieldKg,
          shortageKg,
          grandTotalChargedKg: dto.yieldTotals.grandTotalChargedKg ?? batch.yieldTotals.grandTotalChargedKg,
          signedBy: dto.yieldTotals.signedBy ?? batch.yieldTotals.signedBy,
        };
      }
      batch.updatedAt = new Date().toISOString();
      return ok(cloneBatch(batch));
    }

    if (method === 'DELETE') {
      const idx = workflowBatches.findIndex((b) => b._id === batch._id);
      if (idx !== -1) workflowBatches.splice(idx, 1);
      return ok({ deleted: true });
    }
  }

  return null;
}
