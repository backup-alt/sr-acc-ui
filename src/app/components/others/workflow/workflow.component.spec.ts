import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { WorkflowBatchRecord } from '../../../interface/workflow';
import { ManufacturingApiService } from '../../../services/manufacturing-api.service';
import { SessionService } from '../../../services/session.service';
import { WorkflowApiService } from '../../../services/workflow-api.service';
import { OthersModule } from '../others.module';
import { WastageScrapComponent } from '../wastage-scrap/wastage-scrap.component';
import { WorkflowComponent } from './workflow.component';

function makeSampleBatch(): WorkflowBatchRecord {
  return {
    _id: 'wf-1',
    batchNumber: 'B-0725',
    productName: 'Resin 002-0725',
    grade: '002-0725',
    kettle: 'R12MT',
    shift: 'B',
    supervisor: 'V. Navin',
    plannedQty: 12000,
    actualQty: 11823,
    unit: 'kg',
    startedAt: '21 Jul 2026',
    status: 'In Progress',
    isWorkedExample: true,
    categories: ['Machinery check', 'Valves before charging'],
    steps: [
      {
        _id: 'st-1',
        stepNumber: 1,
        category: 'Machinery check',
        name: 'Agitator motor check',
        itemType: 'toggle',
        toggleOptions: ['OK', 'Not OK'],
        expectedSetting: 'OK',
        value: 'OK',
        unitLabel: '',
        operator: 'J. Arun Pandi',
        kettle: 'R12MT',
        startTime: '14:05',
        deviationNote: '',
        isDeviation: false,
        markedBy: 'J. Arun Pandi',
        markedDay: '21 Jul 2026',
        markedShift: 'B',
        markedTime: '14:05',
        history: [
          {
            value: 'OK',
            expectedSetting: 'OK',
            markedBy: 'J. Arun Pandi',
            markedDay: '21 Jul 2026',
            markedShift: 'B',
            markedTime: '14:05',
            kettle: 'R12MT',
            operator: 'J. Arun Pandi',
            deviationNote: '',
            isDeviation: false,
          },
        ],
      },
      {
        _id: 'st-2',
        stepNumber: 2,
        category: 'Valves before charging',
        name: 'Bottom discharge valve',
        itemType: 'toggle',
        toggleOptions: ['Open', 'Closed'],
        expectedSetting: 'Closed',
        value: '',
        unitLabel: '',
        operator: '',
        kettle: 'R12MT',
        startTime: '',
        deviationNote: '',
        isDeviation: false,
        markedBy: '',
        markedDay: '',
        markedShift: '',
        markedTime: '',
        history: [],
      },
    ],
    rawMaterials: [
      {
        materialName: 'Styrene',
        workOrderNumber: 'WO-0725',
        stdKg: 4550,
        actualKg: 4720,
        varianceKg: 170,
        variancePct: 3.7,
        flagged: true,
        note: 'Adjusted viscosity',
      },
    ],
    reactorChart: {
      title: 'Reactor operation chart',
      productCode: '002-0725',
      dated: '21/07/26',
      maxMaterialTemp: '245-250 C',
      maxCondenserTemp: '105-115 C',
      maxTransferTemp: '175-180 C',
      finalReactorViscosity: 'Tack free / flexible solid / brittle',
      acidValue4thHour: '75-85 mg KOH/g',
      acidValue6thHour: '50-55 mg KOH/g',
      maxDiluterTemp: '75 +/- 5 C',
    },
    qualityControl: {
      supervisor1Name: 'J. Arun Pandi',
      supervisor2Name: 'A. Vikram',
      rows: [{ parameter: 'Clarity', supervisor1Value: 'Clear', supervisor2Value: 'Clear' }],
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
  };
}

describe('WorkflowApiService', () => {
  let service: WorkflowApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), WorkflowApiService],
    });
    service = TestBed.inject(WorkflowApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('calls listBatches, markStep, bulkAddSteps, and reportBreakdown endpoints', () => {
    service.listBatches().subscribe();
    const listReq = httpMock.expectOne('/api/others/workflow/batches');
    expect(listReq.request.method).toBe('GET');
    listReq.flush([]);

    service
      .markStep('wf-1', 'st-2', {
        value: 'Open',
        deviationNote: 'Flushing line',
        markedBy: 'V. Navin',
        markedShift: 'B',
      })
      .subscribe();
    const markReq = httpMock.expectOne('/api/others/workflow/batches/wf-1/steps/st-2');
    expect(markReq.request.method).toBe('PATCH');
    expect(markReq.request.body).toEqual({
      value: 'Open',
      deviationNote: 'Flushing line',
      markedBy: 'V. Navin',
      markedShift: 'B',
    });
    markReq.flush(makeSampleBatch());

    service
      .bulkAddSteps('wf-1', {
        category: 'Machinery check',
        names: 'Seal check / Vacuum gauge',
        itemType: 'toggle',
      })
      .subscribe();
    const bulkReq = httpMock.expectOne('/api/others/workflow/batches/wf-1/steps/bulk');
    expect(bulkReq.request.method).toBe('POST');
    bulkReq.flush(makeSampleBatch());

    service.reportBreakdown('wf-1', { kettle: 'R12MT', reason: 'Seal leak' }).subscribe();
    const bdReq = httpMock.expectOne('/api/others/workflow/batches/wf-1/breakdowns');
    expect(bdReq.request.method).toBe('POST');
    bdReq.flush(makeSampleBatch());
  });
});

describe('OthersModule Workflow & WastageScrap components', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OthersModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: SessionService,
          useValue: {
            user: () => ({ name: 'V. Navin', role: { label: 'Admin', scopes: ['sales:read', 'sales:write', 'sales:update', 'sales:delete', 'manufacturing:read', 'manufacturing:write'] } }),
            can: () => true,
          },
        },
        {
          provide: ManufacturingApiService,
          useValue: {
            listWastageScrap: () => of([]),
            listProductionOrders: () => of([]),
            listProductionReceipts: () => of([]),
          },
        },
      ],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renders B-0725 worked example and enforces deviation note when toggle differs from standard', () => {
    const fixture = TestBed.createComponent(WorkflowComponent);
    fixture.detectChanges();

    const listReq = httpMock.expectOne('/api/others/workflow/batches');
    listReq.flush([makeSampleBatch()]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('B-0725');
    expect(el.textContent).toContain('1 of 2 items marked');
    expect(el.textContent).toContain('Styrene');
    expect(el.textContent).toContain('Deviation');
    expect(el.textContent).toContain('245-250 C');
    expect(el.textContent).toContain('J. Arun Pandi');

    // Click non-standard "Open" on step 2 (standard is "Closed") -> should open Detailed Entry Panel requiring deviation note
    const openBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('.wf-toggle-btn')).find(
      (b) => b.textContent?.trim() === 'Open',
    )!;
    openBtn.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('differs from standard');
    const saveStepBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('.wf-detail-actions button')).find(
      (b) => b.textContent?.includes('Save step'),
    )!;
    saveStepBtn.click();
    fixture.detectChanges();
    // Should NOT send PATCH without deviation note
    httpMock.expectNone('/api/others/workflow/batches/wf-1/steps/st-2');

    // Now provide deviation note and save
    const noteBox = el.querySelector<HTMLTextAreaElement>('.wf-detail-form textarea')!;
    noteBox.value = 'Line flushing in progress';
    noteBox.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    saveStepBtn.click();

    const markReq = httpMock.expectOne('/api/others/workflow/batches/wf-1/steps/st-2');
    expect(markReq.request.method).toBe('PATCH');
    expect(markReq.request.body.deviationNote).toBe('Line flushing in progress');
    markReq.flush(makeSampleBatch());
  });

  it('renders WastageScrapComponent inside OthersModule', () => {
    const fixture = TestBed.createComponent(WastageScrapComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Wastage & scrap');
  });
});
