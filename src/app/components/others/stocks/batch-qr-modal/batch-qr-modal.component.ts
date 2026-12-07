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
  protected readonly copies = signal(1);
  protected readonly presetCopies = [1, 5, 10, 25] as const;

  protected readonly labelIndices = computed(() => {
    const count = Math.max(1, Math.min(200, Math.round(Number(this.copies()) || 1)));
    return Array.from({ length: count }, (_, idx) => idx);
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['batch'] || changes['product']) {
      if (this.product && this.batch) {
        document.body.classList.add('printing-batch-qr');
        this.copies.set(1);
        void this.generateQr(this.product, this.batch);
      } else {
        document.body.classList.remove('printing-batch-qr');
        this.qrDataUrl.set('');
      }
    }
  }

  ngOnDestroy(): void {
    document.body.classList.remove('printing-batch-qr');
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.product && this.batch && !this.busy) {
      this.closed.emit();
    }
  }

  protected setCopies(value: number): void {
    const safe = Math.max(1, Math.min(500, Math.round(Number(value) || 1)));
    this.copies.set(safe);
  }

  protected submitPrint(): void {
    if (!this.product || !this.batch || this.busy) return;
    const count = Math.max(1, Math.min(500, Math.round(Number(this.copies()) || 1)));
    this.printRequested.emit(count);
  }

  triggerBrowserPrint(): void {
    window.print();
  }

  private async generateQr(product: StockItemRecord, batch: StockBatchRecord): Promise<void> {
    const qrPayload = JSON.stringify({
      code: batch.qrCode || `SRB:${batch._id}`,
      sku: batch.sku,
      product: product.itemName,
      productSku: product.sku,
      po: batch.purchaseOrderNumber || product.purchaseOrderNumber || '',
      packSize: batch.packSize || '',
      expiry: batch.expiryDate ? batch.expiryDate.slice(0, 10) : '',
    });

    try {
      const dataUrl = await QRCode.toDataURL(qrPayload, {
        width: 180,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      this.qrDataUrl.set(dataUrl);
    } catch {
      this.qrDataUrl.set('');
    }
  }
}
