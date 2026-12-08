import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  computed,
  signal,
} from '@angular/core';
import QRCode from 'qrcode';
import type { StockBatchRecord, StockItemRecord } from '../../../../interface/others';
import { formatDate } from '../../../../utils/format';

@Component({
  selector: 'app-batch-qr-modal',
  standalone: false,
  templateUrl: './batch-qr-modal.component.html',
  styleUrl: './batch-qr-modal.component.scss',
})
export class BatchQrModalComponent implements OnChanges, OnDestroy {
  @Input() product: StockItemRecord | null = null;
  @Input() batch: StockBatchRecord | null = null;
  @Input() busy = false;
  @Input() errorMessage = '';

  @Output() readonly printRequested = new EventEmitter<number>();
  @Output() readonly closed = new EventEmitter<void>();

  protected readonly dateFmt = formatDate;
  protected readonly qrDataUrl = signal('');
  protected readonly qrUrl = signal('');
  protected readonly copied = signal(false);
  protected readonly copies = signal(1);
  protected readonly presetCopies = [1, 5, 10, 25] as const;

  private lastQrUrl = '';
  private copyTimer?: ReturnType<typeof setTimeout>;

  protected readonly labelIndices = computed(() => {
    const count = Math.max(1, Math.min(200, Math.round(Number(this.copies()) || 1)));
    return Array.from({ length: count }, (_, idx) => idx);
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['batch'] || changes['product']) {
      if (this.product) {
        document.body.classList.add('printing-batch-qr');
        if (!this.lastQrUrl) {
          this.copies.set(1);
        }
        const targetId = this.batch ? this.batch._id : this.product._id;
        const qrPath = (this.batch ? this.batch.qrPath : this.product.qrPath) || `/qr/${targetId}`;
        const rawOrigin = this.product.qrBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
        const cleanOrigin = rawOrigin.replace(/\/+$/, '');
        const fullUrl = `${cleanOrigin}${qrPath.startsWith('/') ? qrPath : `/${qrPath}`}`;

        this.qrUrl.set(fullUrl);
        if (fullUrl !== this.lastQrUrl) {
          this.lastQrUrl = fullUrl;
          void this.generateQr(fullUrl);
        }
      } else {
        document.body.classList.remove('printing-batch-qr');
        this.lastQrUrl = '';
        this.qrDataUrl.set('');
        this.qrUrl.set('');
        this.copied.set(false);
      }
    }
  }

  ngOnDestroy(): void {
    document.body.classList.remove('printing-batch-qr');
    if (this.copyTimer) clearTimeout(this.copyTimer);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.product && !this.busy) {
      this.closed.emit();
    }
  }

  protected setCopies(value: number): void {
    const safe = Math.max(1, Math.min(500, Math.round(Number(value) || 1)));
    this.copies.set(safe);
  }

  protected copyQrUrl(): void {
    const url = this.qrUrl();
    if (!url) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(() => this.flashCopied());
      return;
    }
    this.flashCopied();
  }

  private flashCopied(): void {
    this.copied.set(true);
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => this.copied.set(false), 1800);
  }

  protected submitPrint(): void {
    if (!this.product || this.busy) return;
    const count = Math.max(1, Math.min(500, Math.round(Number(this.copies()) || 1)));
    this.printRequested.emit(count);
  }

  triggerBrowserPrint(): void {
    window.print();
  }

  private async generateQr(qrTargetUrl: string): Promise<void> {
    try {
      const dataUrl = await QRCode.toDataURL(qrTargetUrl, {
        width: 192,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      this.qrDataUrl.set(dataUrl);
    } catch {
      this.qrDataUrl.set('');
    }
  }
}
