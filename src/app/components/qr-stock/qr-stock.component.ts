import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, finalize, of, switchMap } from 'rxjs';
import type {
  BatchExpiryStatus,
  BatchItemScanAction,
  StockAdjustMode,
  StockItemType,
  StockMovementType,
  StockQrAnyDetailResponse,
} from '../../interface/others';
import { OthersApiService } from '../../services/others-api.service';
import { salesError } from '../../services/sales-api.service';
import { SessionService } from '../../services/session.service';
import { formatDate, formatMoney } from '../../utils/format';

@Component({
  selector: 'app-qr-stock',
  standalone: false,
  templateUrl: './qr-stock.component.html',
  styleUrl: './qr-stock.component.scss',
})
export class QrStockComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(OthersApiService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly session = inject(SessionService);

  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;

  protected readonly loading = signal(true);
  protected readonly refreshing = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly detail = signal<StockQrAnyDetailResponse | null>(null);
  protected readonly activeId = signal('');
  protected readonly isItemRoute = signal(false);

  // Batch / product direct adjustment state
  protected readonly adjustMode = signal<StockAdjustMode>('in');
  protected readonly adjustQty = signal(0);
  protected readonly adjustNotes = signal('');

  // Individual item scan modal state ("Has this item been used?")
  protected readonly usageModalOpen = signal(false);
  protected readonly scanNotes = signal('');
  protected readonly scanAuthPrompt = signal(false);

  protected readonly itemDetail = computed(() => {
    const d = this.detail();
    return d && d.kind === 'batch_item' ? d : null;
  });

  protected readonly batchOrStockDetail = computed(() => {
    const d = this.detail();
    return d && d.kind !== 'batch_item' ? d : null;
  });

  protected readonly isItemView = computed(() => !!this.itemDetail() || this.isItemRoute());

  protected readonly canAdjustCurrent = computed(() => {
    const d = this.batchOrStockDetail();
    if (!d || !d.canUpdate) return false;
    return d.kind === 'batch' || d.batchesSummary.length === 0;
  });

  protected readonly liveQty = computed(() => {
    const d = this.detail();
    if (!d) return 0;
    if (d.kind === 'batch_item') {
      return d.batch ? d.batch.quantity : d.product.currentQty;
    }
    return d.kind === 'batch' && d.batch ? d.batch.quantity : d.product.currentQty;
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.usageModalOpen() && !this.saving()) {
      this.usageModalOpen.set(false);
    }
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        switchMap((params) => {
          const id = params.get('id') ?? '';
          const routePath = this.route.snapshot?.routeConfig?.path ?? '';
          const isItem = routePath === 'item/:id';
          this.isItemRoute.set(isItem);
          this.activeId.set(id);
          this.loading.set(true);
          this.error.set('');
          this.actionError.set('');
          this.notice.set('');
          this.usageModalOpen.set(false);
          this.scanAuthPrompt.set(false);
          this.scanNotes.set('');

          const ensureSession$ = this.session.user()
            ? of(this.session.user())
            : this.session.load().pipe(catchError(() => of(null)));

          return ensureSession$.pipe(
            switchMap(() => (isItem ? this.api.getQrItemDetail(id) : this.api.getStockQrDetail(id))),
            catchError((err: unknown) => {
              this.error.set(salesError(err));
              return of(null);
            }),
          );
        }),
      )
      .subscribe((res) => {
        this.loading.set(false);
        this.detail.set(res);
        if (res && res.kind === 'batch_item') {
          this.usageModalOpen.set(true);
        }
      });
  }

  protected refresh(): void {
    const id = this.activeId();
    if (!id || this.refreshing()) return;
    this.refreshing.set(true);
    this.error.set('');
    const req$ = this.isItemView() ? this.api.getQrItemDetail(id) : this.api.getStockQrDetail(id);
    req$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.refreshing.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.detail.set(res);
          this.notice.set('Synced latest live stock.');
        },
        error: (err: unknown) => this.error.set(salesError(err)),
      });
  }

  protected openUsageModal(): void {
    this.actionError.set('');
    this.scanAuthPrompt.set(false);
    this.usageModalOpen.set(true);
  }

  protected submitItemScan(action: BatchItemScanAction): void {
    const d = this.itemDetail();
    if (!d || this.saving()) return;

    if (!d.authenticated || !d.canUpdate) {
      this.scanAuthPrompt.set(true);
      this.actionError.set(
        d.authenticated
          ? 'Your account does not have stock update permission to record this scan.'
          : 'Please sign in to record whether this item was used or not used.',
      );
      return;
    }

    if (action === 'used' && d.item.status === 'taken') {
      this.actionError.set('This item has already been marked as Taken.');
      return;
    }

    this.saving.set(true);
    this.actionError.set('');
    this.scanAuthPrompt.set(false);
    this.notice.set('');

    this.api
      .scanQrItem(d.item._id, {
        action,
        notes: this.scanNotes().trim() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.usageModalOpen.set(false);
          this.scanNotes.set('');
          this.notice.set(
            action === 'used'
              ? `Marked ${updated.item.drumId} as Taken (Used). Batch quantity updated.`
              : `Recorded Not Used scan for ${updated.item.drumId}. Status remains Stored.`,
          );
        },
        error: (err: unknown) => this.actionError.set(salesError(err)),
      });
  }

  protected submitAdjustment(): void {
    const d = this.batchOrStockDetail();
    if (!d || !this.canAdjustCurrent() || this.saving()) return;
    const mode = this.adjustMode();
    const quantity = Number(this.adjustQty());
    if (Number.isNaN(quantity) || (mode === 'set' ? quantity < 0 : quantity <= 0)) {
      this.actionError.set(
        mode === 'set' ? 'Enter a non-negative physical stock count.' : 'Enter a quantity greater than zero.',
      );
      return;
    }

    this.saving.set(true);
    this.actionError.set('');
    this.notice.set('');
    this.api
      .adjustStockByQr(d.qrId, {
        mode,
        quantity,
        notes: this.adjustNotes().trim() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.detail.set(updated);
          this.adjustQty.set(0);
          this.adjustNotes.set('');
          this.notice.set('Live stock updated.');
        },
        error: (err: unknown) => this.actionError.set(salesError(err)),
      });
  }

  protected typeLabel(t: StockItemType): string {
    const map: Record<StockItemType, string> = {
      raw_material: 'Raw Material',
      finished_good: 'Finished Good',
      packaging: 'Packaging',
      consumable: 'Consumable',
    };
    return map[t] ?? t;
  }

  protected statusPillClass(status: string): string {
    if (status === 'in_stock') return 'pill green';
    if (status === 'low_stock') return 'pill amber';
    if (status === 'out_of_stock') return 'pill red';
    return 'pill neutral';
  }

  protected expiryPillClass(status: BatchExpiryStatus): string {
    if (status === 'expired') return 'pill red';
    if (status === 'expiring_soon') return 'pill amber';
    if (status === 'ok') return 'pill green';
    return 'pill neutral';
  }

  protected expiryLabel(status: BatchExpiryStatus, daysToExpiry: number | null, expiryDate: string | null): string {
    if (status === 'no_expiry' || !expiryDate) return 'No expiry';
    if (status === 'expired') return `Expired (${Math.abs(daysToExpiry ?? 0)}d ago)`;
    if (status === 'expiring_soon') {
      return daysToExpiry === 0 ? 'Expires today' : `Expires in ${daysToExpiry}d`;
    }
    return `Valid (${daysToExpiry}d left)`;
  }

  protected movementLabel(type: StockMovementType): string {
    const map: Record<StockMovementType, string> = {
      initial: 'Opening Stock',
      in: 'Stock In',
      out: 'Stock Out',
      set: 'Stock Audit',
      purchase_in: 'Purchase Intake',
      edit: 'Adjusted',
    };
    return map[type] ?? type;
  }

  protected formatDelta(deltaQty: number, unit: string): string {
    const sign = deltaQty > 0 ? '+' : '';
    return `${sign}${deltaQty} ${unit}`;
  }

  protected formatDateTime(iso: string): string {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(dt);
  }
}
