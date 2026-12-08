import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, finalize, of, switchMap } from 'rxjs';
import type {
  BatchExpiryStatus,
  StockAdjustMode,
  StockItemType,
  StockMovementType,
  StockQrDetailResponse,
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
  protected readonly detail = signal<StockQrDetailResponse | null>(null);
  protected readonly activeId = signal('');

  protected readonly adjustMode = signal<StockAdjustMode>('in');
  protected readonly adjustQty = signal(0);
  protected readonly adjustNotes = signal('');

  protected readonly canAdjustCurrent = computed(() => {
    const d = this.detail();
    if (!d || !d.canUpdate) return false;
    return d.kind === 'batch' || d.batchesSummary.length === 0;
  });

  protected readonly liveQty = computed(() => {
    const d = this.detail();
    if (!d) return 0;
    return d.kind === 'batch' && d.batch ? d.batch.quantity : d.product.currentQty;
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        switchMap((params) => {
          const id = params.get('id') ?? '';
          this.activeId.set(id);
          this.loading.set(true);
          this.error.set('');
          this.actionError.set('');
          this.notice.set('');

          const ensureSession$ = this.session.user()
            ? of(this.session.user())
            : this.session.load().pipe(catchError(() => of(null)));

          return ensureSession$.pipe(
            switchMap(() => this.api.getStockQrDetail(id)),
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
      });
  }

  protected refresh(): void {
    const id = this.activeId();
    if (!id || this.refreshing()) return;
    this.refreshing.set(true);
    this.error.set('');
    this.api
      .getStockQrDetail(id)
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

  protected submitAdjustment(): void {
    const d = this.detail();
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
