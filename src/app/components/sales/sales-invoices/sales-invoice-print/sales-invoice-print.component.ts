import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import QRCode from 'qrcode';
import type { SalesInvoiceRecord } from '../../../../interface/sales';
import { amountToIndianWords } from '../../../../utils/number-to-words';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

@Component({
  selector: 'app-sales-invoice-print',
  standalone: false,
  templateUrl: './sales-invoice-print.component.html',
  styleUrl: './sales-invoice-print.component.scss',
})
export class SalesInvoicePrintComponent implements OnChanges, OnDestroy {
  @Input() invoice: SalesInvoiceRecord | null = null;
  @Output() readonly closed = new EventEmitter<void>();

  protected readonly qrDataUrl = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['invoice']) {
      if (this.invoice) {
        document.body.classList.add('printing-sales-invoice');
        void this.generateQr(this.invoice);
      } else {
        document.body.classList.remove('printing-sales-invoice');
        this.qrDataUrl.set('');
      }
    }
  }

  ngOnDestroy(): void {
    document.body.classList.remove('printing-sales-invoice');
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.invoice) {
      this.closed.emit();
    }
  }

  protected triggerPrint(): void {
    window.print();
  }

  protected formatInr(amount: number): string {
    const safe = Number.isFinite(amount) ? amount : 0;
    return `₹${INR_FORMATTER.format(safe)}`;
  }

  protected formatQty(qty: number): string {
    const safe = Number.isFinite(qty) ? qty : 0;
    return safe.toFixed(2);
  }

  protected formatSlashDate(iso?: string): string {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  protected toWords(amount: number): string {
    return amountToIndianWords(amount);
  }

  protected get placeOfSupplyDisplay(): string {
    const inv = this.invoice;
    if (!inv) return '-';
    const state = inv.placeOfSupply || inv.customerSnapshot.state || '';
    const code = inv.placeOfSupplyCode || inv.customerSnapshot.stateCode || '';
    if (state && code) return `${state}(${code})`;
    return state || code || '-';
  }

  protected get ackDateDisplay(): string {
    const inv = this.invoice;
    if (!inv) return '-';
    if (inv.ackDate) return this.formatSlashDate(inv.ackDate);
    if (inv.ackNumber || inv.irn) return this.formatSlashDate(inv.invoiceDate);
    return '-';
  }

  protected get paymentDateDisplay(): string {
    const inv = this.invoice;
    if (!inv) return '-';
    if (inv.payments && inv.payments.length > 0) {
      const latest = inv.payments[inv.payments.length - 1];
      return this.formatSlashDate(latest.paymentDate);
    }
    return this.formatSlashDate(inv.dueDate || inv.invoiceDate);
  }

  protected get logisticDetailsDisplay(): string {
    const inv = this.invoice;
    if (!inv) return '-';
    const parts: string[] = [];
    if (inv.deliveryChallanNumbers?.length) {
      parts.push(`DC: ${inv.deliveryChallanNumbers.join(', ')}`);
    }
    if (inv.ewayBillNumber) {
      parts.push(`EWB: ${inv.ewayBillNumber}`);
    }
    if (parts.length > 0) return parts.join(' | ');
    const destination = (inv.placeOfSupply || inv.customerSnapshot.state || 'COIMBATORE').toUpperCase();
    return `DIRECT - ${destination}`;
  }

  private async generateQr(inv: SalesInvoiceRecord): Promise<void> {
    const payload = JSON.stringify({
      SellerGstin: '33AAHFS0117M1ZB',
      BuyerGstin: inv.customerSnapshot.gstin || 'URP',
      DocNo: inv.invoiceNumber,
      DocTyp: 'INV',
      DocDt: this.formatSlashDate(inv.invoiceDate),
      TotInvVal: Number(inv.totals.grandTotal.toFixed(2)),
      ItemCnt: inv.items.length,
      MainHsnCode: inv.items[0]?.hsnCode || '',
      Irn: inv.irn || inv.invoiceNumber,
      IrnDt: this.ackDateDisplay,
    });
    try {
      const url = await QRCode.toDataURL(payload, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 112,
      });
      this.qrDataUrl.set(url);
    } catch {
      this.qrDataUrl.set('');
    }
  }
}
