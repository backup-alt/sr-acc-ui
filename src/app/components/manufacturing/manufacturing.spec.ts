import { provideHttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, type Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  ManufacturingApiService,
  manufacturingError,
} from '../../services/manufacturing-api.service';
import { SessionService } from '../../services/session.service';
import { ManufacturingScopeDirective } from '../../shared/manufacturing-scope.directive';
import { BillOfMaterialsComponent } from './bill-of-materials/bill-of-materials.component';
import { ManufacturingModule } from './manufacturing.module';
import { MaterialIssuesComponent } from './material-issues/material-issues.component';
import { ProductionOrdersComponent } from './production-orders/production-orders.component';
import { ProductionReceiptsComponent } from './production-receipts/production-receipts.component';
import { WastageScrapComponent } from './wastage-scrap/wastage-scrap.component';
import { WorkInProgressComponent } from './work-in-progress/work-in-progress.component';

@Component({
  standalone: true,
  imports: [ManufacturingScopeDirective],
  template: `
    <button *manufacturingScope="'write'" id="write-btn" type="button">Create</button>
    <button *manufacturingScope="'update'" id="update-btn" type="button">Update</button>
    <button *manufacturingScope="'delete'" id="delete-btn" type="button">Delete</button>
  `,
})
class ScopeHostComponent {}

describe('ManufacturingApiService & ManufacturingScopeDirective', () => {
  let service: ManufacturingApiService;
  let httpMock: HttpTestingController;
  const scopesSignal = signal<string[]>(['manufacturing:read', 'manufacturing:write']);

  beforeEach(() => {
    scopesSignal.set(['manufacturing:read', 'manufacturing:write']);
    TestBed.configureTestingModule({
      imports: [ScopeHostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ManufacturingApiService,
        {
          provide: SessionService,
          useValue: {
            can: (scope: string) => scopesSignal().includes(scope),
          },
        },
      ],
    });
    service = TestBed.inject(ManufacturingApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists and creates Bills of Materials via /api/manufacturing/bill-of-materials', () => {
    service.listBoms({ status: 'active', search: 'Epoxy' }).subscribe();
    const getReq = httpMock.expectOne(
      (r) =>
        r.url === '/api/manufacturing/bill-of-materials' &&
        r.params.get('status') === 'active' &&
        r.params.get('search') === 'Epoxy',
    );
    expect(getReq.request.method).toBe('GET');
    getReq.flush([]);

    service
      .createBom({
        productSku: 'FG-EPOXY-101',
        productName: 'Liquid Epoxy Resin',
        outputQty: 1000,
        outputUnit: 'kg',
        components: [
          {
            materialCode: 'RM-BPA-01',
            materialName: 'Bisphenol-A',
            qtyPerBatch: 620,
            unit: 'kg',
            unitCost: 185,
            tolerancePct: 1.5,
          },
        ],
      })
      .subscribe();
    const postReq = httpMock.expectOne('/api/manufacturing/bill-of-materials');
    expect(postReq.request.method).toBe('POST');
    postReq.flush({ _id: 'b1', bomCode: 'BOM-0001' });
  });

  it('updates Production Order status via PATCH /api/manufacturing/production-orders/:id/status', () => {
    service.updateProductionOrderStatus('po1', 'in_progress').subscribe();
    const req = httpMock.expectOne('/api/manufacturing/production-orders/po1/status');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'in_progress' });
    req.flush({ _id: 'po1', status: 'in_progress' });
  });

  it('dispatches Material Issue via PATCH /api/manufacturing/material-issues/:id/issue', () => {
    service.dispatchMaterialIssue('mi1').subscribe();
    const req = httpMock.expectOne('/api/manufacturing/material-issues/mi1/issue');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({});
    req.flush({ _id: 'mi1', status: 'issued' });
  });

  it('updates WIP stage via PATCH /api/manufacturing/work-in-progress/:id/stage', () => {
    service
      .updateWorkInProgressStage('w1', { status: 'completed', completionPct: 100 })
      .subscribe();
    const req = httpMock.expectOne('/api/manufacturing/work-in-progress/w1/stage');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'completed', completionPct: 100 });
    req.flush({ _id: 'w1', status: 'completed', completionPct: 100 });
  });

  it('creates Production Receipt and Wastage Scrap records', () => {
    service
      .createProductionReceipt({
        productionOrderId: 'po1',
        batchNumber: 'B-2612-01',
        producedQty: 950,
        unit: 'kg',
      })
      .subscribe();
    const recReq = httpMock.expectOne('/api/manufacturing/production-receipts');
    expect(recReq.request.method).toBe('POST');
    recReq.flush({ _id: 'r1', receiptNumber: 'RCP-0001', handoffStatus: 'pending_qc' });

    service
      .createWastageScrap({
        productionOrderId: 'po1',
        materialOrProductCode: 'FG-EPOXY-101',
        materialOrProductName: 'Liquid Epoxy Resin',
        scrapQty: 15,
        unit: 'kg',
        reason: 'process_loss',
        disposition: 'disposed',
        unitCost: 210,
      })
      .subscribe();
    const scrapReq = httpMock.expectOne('/api/manufacturing/wastage-scrap');
    expect(scrapReq.request.method).toBe('POST');
    scrapReq.flush({ _id: 's1', scrapNumber: 'SCR-0001' });
  });

  it('formats API errors cleanly via manufacturingError', () => {
    const msgErr = new HttpErrorResponse({
      status: 400,
      error: { message: ['Target quantity must be positive'] },
    });
    expect(manufacturingError(msgErr)).toBe('Target quantity must be positive');

    const offlineErr = new HttpErrorResponse({ status: 0 });
    expect(manufacturingError(offlineErr)).toContain('Unable to reach server');
  });

  it('renders elements only when manufacturing:<action> scope is granted', () => {
    const fixture = TestBed.createComponent(ScopeHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#write-btn')).not.toBeNull();
    expect(el.querySelector('#update-btn')).toBeNull();
    expect(el.querySelector('#delete-btn')).toBeNull();
  });
});

describe('ManufacturingModule components', () => {
  const apiStub: Partial<ManufacturingApiService> = {
    listBoms: () => of([]),
    listProductionOrders: () => of([]),
    listMaterialIssues: () => of([]),
    listWorkInProgress: () => of([]),
    listProductionReceipts: () => of([]),
    listWastageScrap: () => of([]),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManufacturingModule],
      providers: [
        provideRouter([]),
        { provide: ManufacturingApiService, useValue: apiStub },
        {
          provide: SessionService,
          useValue: {
            can: () => true,
          },
        },
      ],
    }).compileComponents();
  });

  it('creates and renders all 6 manufacturing page components', () => {
    const components: Type<unknown>[] = [
      BillOfMaterialsComponent,
      ProductionOrdersComponent,
      MaterialIssuesComponent,
      WorkInProgressComponent,
      ProductionReceiptsComponent,
      WastageScrapComponent,
    ];
    for (const cmp of components) {
      const fixture = TestBed.createComponent(cmp);
      fixture.detectChanges();
      expect(fixture.componentInstance).toBeTruthy();
      expect((fixture.nativeElement as HTMLElement).textContent?.trim().length).toBeGreaterThan(0);
    }
  });
});
