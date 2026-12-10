import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FinishedGoodsApiService } from '../../services/finished-goods-api.service';
import { SessionService } from '../../services/session.service';
import { FinishedGoodsScopeDirective } from '../../shared/finished-goods-scope.directive';
import { FinishedGoodsModule } from './finished-goods.module';
import { PackagingComponent } from './packaging/packaging.component';
import { ProductCatalogueComponent } from './product-catalogue/product-catalogue.component';
import { ProductCostingComponent } from './product-costing/product-costing.component';
import { QualityControlComponent } from './quality-control/quality-control.component';
import { FinishedGoodsStockComponent } from './stock/finished-goods-stock.component';

@Component({
  standalone: true,
  imports: [FinishedGoodsScopeDirective],
  template: `
    <button *finishedGoodsScope="'write'" class="write-btn">Write</button>
    <button *finishedGoodsScope="'approve'" class="approve-btn">Release</button>
  `,
})
class ScopeHostComponent {}

describe('FinishedGoods frontend', () => {
  let api: FinishedGoodsApiService;
  let httpMock: HttpTestingController;
  const grantedScopes = signal<string[]>([
    'finished_goods:read',
    'finished_goods:write',
    'finished_goods:update',
    'finished_goods:approve',
    'finished_goods:delete',
    'manufacturing:read',
  ]);

  const sessionStub = {
    user: () => ({ name: 'QA Lead', role: { scopes: grantedScopes() } }),
    can: (scope: string) => grantedScopes().includes(scope),
  };

  beforeEach(async () => {
    grantedScopes.set([
      'finished_goods:read',
      'finished_goods:write',
      'finished_goods:update',
      'finished_goods:approve',
      'finished_goods:delete',
      'manufacturing:read',
    ]);

    await TestBed.configureTestingModule({
      imports: [FinishedGoodsModule, ScopeHostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SessionService, useValue: sessionStub },
      ],
    }).compileComponents();

    api = TestBed.inject(FinishedGoodsApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('calls Finished Goods API endpoints with expected methods and paths', () => {
    api.listProductCatalogue({ status: 'active' }).subscribe();
    const catReq = httpMock.expectOne(
      (r) =>
        r.url === '/api/finished-goods/product-catalogue' && r.params.get('status') === 'active',
    );
    expect(catReq.request.method).toBe('GET');
    catReq.flush([]);

    api.adjustStock('507f1f77bcf86cd799439011', { type: 'manual_in', qty: 50 }).subscribe();
    const adjReq = httpMock.expectOne('/api/finished-goods/stock/507f1f77bcf86cd799439011/adjust');
    expect(adjReq.request.method).toBe('PATCH');
    expect(adjReq.request.body).toEqual({ type: 'manual_in', qty: 50 });
    adjReq.flush({ _id: '507f1f77bcf86cd799439011' });

    api.releaseQualityControl('507f1f77bcf86cd799439012', { releasedBy: 'QA Lead' }).subscribe();
    const relReq = httpMock.expectOne(
      '/api/finished-goods/quality-control/507f1f77bcf86cd799439012/release',
    );
    expect(relReq.request.method).toBe('POST');
    relReq.flush({ _id: '507f1f77bcf86cd799439012', releaseStatus: 'released' });

    api
      .calculateProductCosting('507f1f77bcf86cd799439013', { laborAndProcessingCost: 1200 })
      .subscribe();
    const calcReq = httpMock.expectOne(
      '/api/finished-goods/product-costing/calculate/507f1f77bcf86cd799439013',
    );
    expect(calcReq.request.method).toBe('POST');
    calcReq.flush({ _id: 'c1', costingNumber: 'FG-CST-0001' });

    api
      .finalizePackaging('507f1f77bcf86cd799439014', {
        status: 'dispatch_ready',
        dispatchReadyUnits: 5,
      })
      .subscribe();
    const pkgReq = httpMock.expectOne(
      '/api/finished-goods/packaging/507f1f77bcf86cd799439014/finalize',
    );
    expect(pkgReq.request.method).toBe('PATCH');
    pkgReq.flush({ _id: '507f1f77bcf86cd799439014', status: 'dispatch_ready' });
  });

  it('enforces finished_goods scopes in FinishedGoodsScopeDirective', () => {
    const fixture = TestBed.createComponent(ScopeHostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.write-btn')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.approve-btn')).toBeTruthy();

    grantedScopes.set(['finished_goods:read', 'finished_goods:write']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.write-btn')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.approve-btn')).toBeNull();
  });

  it('renders ProductCatalogueComponent', () => {
    const fixture = TestBed.createComponent(ProductCatalogueComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/finished-goods/product-catalogue').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Product catalogue');
  });

  it('renders FinishedGoodsStockComponent', () => {
    const fixture = TestBed.createComponent(FinishedGoodsStockComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/finished-goods/stock').flush([]);
    httpMock.expectOne('/api/finished-goods/product-catalogue?status=active').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Finished goods stock');
  });

  it('renders QualityControlComponent', () => {
    const fixture = TestBed.createComponent(QualityControlComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/finished-goods/quality-control').flush([]);
    httpMock.expectOne('/api/finished-goods/product-catalogue?status=active').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Quality control');
  });

  it('renders ProductCostingComponent', () => {
    const fixture = TestBed.createComponent(ProductCostingComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/finished-goods/product-costing').flush([]);
    httpMock.expectOne('/api/finished-goods/product-catalogue?status=active').flush([]);
    httpMock.expectOne('/api/manufacturing/production-orders').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Product costing');
  });

  it('renders PackagingComponent', () => {
    const fixture = TestBed.createComponent(PackagingComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/finished-goods/packaging').flush([]);
    httpMock.expectOne('/api/finished-goods/quality-control?releaseStatus=released').flush([]);
    httpMock.expectOne('/api/finished-goods/stock').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Packaging');
  });
});
