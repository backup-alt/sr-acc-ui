import {
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import QRCode from 'qrcode';
import { finalize } from 'rxjs';
import type {
  BatchExpiryStatus,
  CreateBatchQrItemInput,
  StockBatchItemRecord,
  StockBatchItemsSummary,
  StockBatchRecord,
  StockItemRecord,
} from '../../../../interface/others';
import { OthersApiService } from '../../../../services/others-api.service';
import { salesError } from '../../../../services/sales-api.service';
import { formatDate, todayIsoDate } from '../../../../utils/format';

export interface QrQueueCard {
  localKey: string;
  savedId?: string;
  isDraft: boolean;
  selected: boolean;
  materialName: string;
  productSku: string;
  recordedDate: string;
  expiryDate: string;
  unitLabel: string;
  drumId: string;
  location: string;
  status: 'stored' | 'taken';
  expiryStatus?: BatchExpiryStatus;
  daysToExpiry?: number | null;
  qrPath: string;
  qrUrl: string;
  qrCode: string;
  qrPrintCount: number;
  qrDataUrl: string;
}

@Component({
  selector: 'app-batch-qr-modal',
  standalone: false,
  templateUrl: './batch-qr-modal.component.html',
  styleUrl: './batch-qr-modal.component.scss',
})
export class BatchQrModalComponent implements OnChanges, OnDestroy {
  private readonly api = inject(OthersApiService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() product: StockItemRecord | null = null;
  @Input() batch: StockBatchRecord | null = null;
  @Input() busy = false;
  @Input() errorMessage = '';

  @Output() readonly printRequested = new EventEmitter<number>();
  @Output() readonly itemsChanged = new EventEmitter<string>();
  @Output() readonly closed = new EventEmitter<void>();

  @ViewChild('cardsViewport') private cardsViewport?: ElementRef<HTMLDivElement>;

  protected readonly dateFmt = formatDate;

  // Fallback single-product QR (only when batch is null)
  protected readonly singleQrDataUrl = signal('');
  protected readonly singleQrUrl = signal('');

  // Individualized batch QR cards
  protected readonly loadingItems = signal(false);
  protected readonly working = signal(false);
  protected readonly localError = signal('');
  protected readonly localNotice = signal('');
  protected readonly cards = signal<QrQueueCard[]>([]);
  protected readonly summary = signal<StockBatchItemsSummary | null>(null);
  protected readonly defaultExpiryDate = signal('');
  protected readonly bulkAddCount = signal(5);
  protected readonly showValidation = signal(false);

  private draftCounter = 0;
  private qrJobToken = 0;

  protected readonly isWorking = computed(() => this.busy || this.working() || this.loadingItems());
  protected readonly displayError = computed(() => this.localError() || this.errorMessage);
  protected readonly draftCount = computed(() => this.cards().filter((c) => c.isDraft).length);
  protected readonly savedCount = computed(() => this.cards().filter((c) => !c.isDraft).length);
  protected readonly selectedCards = computed(() => this.cards().filter((c) => c.selected));
  protected readonly missingExpiryCount = computed(
    () => this.cards().filter((c) => c.isDraft && !c.expiryDate.trim()).length,
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['batch'] || changes['product']) {
      if (this.product) {
        document.body.classList.add('printing-batch-qr');
        this.localError.set('');
        this.localNotice.set('');
        this.showValidation.set(false);
        this.draftCounter = 0;

        if (this.batch) {
          this.defaultExpiryDate.set(this.batch.expiryDate ? this.batch.expiryDate.slice(0, 10) : '');
          this.loadBatchItems();
        } else {
          this.cards.set([]);
          this.summary.set(null);
          const qrPath = this.product.qrPath || `/qr/${this.product._id}`;
          const fullUrl = this.buildFullUrl(qrPath);
          this.singleQrUrl.set(fullUrl);
          void this.generateSingleQr(fullUrl);
        }
      } else {
        this.resetState();
      }
    }
  }

  ngOnDestroy(): void {
    document.body.classList.remove('printing-batch-qr');
    this.qrJobToken++;
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.product && !this.isWorking()) {
      this.closed.emit();
    }
  }

  private resetState(): void {
    document.body.classList.remove('printing-batch-qr');
    this.qrJobToken++;
    this.cards.set([]);
    this.summary.set(null);
    this.localError.set('');
    this.localNotice.set('');
    this.singleQrDataUrl.set('');
    this.singleQrUrl.set('');
    this.showValidation.set(false);
  }

  private buildFullUrl(qrPath: string): string {
    const rawOrigin = this.product?.qrBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    const cleanOrigin = rawOrigin.replace(/\/+$/, '');
    const normalizedPath = qrPath.startsWith('/') ? qrPath : `/${qrPath}`;
    return `${cleanOrigin}${normalizedPath}`;
  }

  private loadBatchItems(): void {
    if (!this.product || !this.batch) return;
    this.loadingItems.set(true);
    this.localError.set('');
    this.api
      .listBatchQrItems(this.product._id, this.batch._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingItems.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.summary.set(res.summary);
          const loaded = res.items.map((item) => this.mapSavedItemToCard(item));
          this.cards.set(loaded);
          void this.generateQrForCards(loaded);
        },
        error: (err: unknown) => {
          this.localError.set(salesError(err));
        },
      });
  }

  private mapSavedItemToCard(item: StockBatchItemRecord, selected = true): QrQueueCard {
    const qrPath = item.qrPath || `/qr/item/${item._id}`;
    const fullUrl = this.buildFullUrl(qrPath);
    return {
      localKey: `saved-${item._id}`,
      savedId: item._id,
      isDraft: false,
      selected,
      materialName: item.materialName,
      productSku: item.productSku,
      recordedDate: item.recordedDate ? item.recordedDate.slice(0, 10) : todayIsoDate(),
      expiryDate: item.expiryDate ? item.expiryDate.slice(0, 10) : '',
      unitLabel: item.unitLabel || 'One drum',
      drumId: item.drumId,
      location: item.location ?? '',
      status: item.status,
      expiryStatus: item.expiryStatus,
      daysToExpiry: item.daysToExpiry,
      qrPath,
      qrUrl: fullUrl,
      qrCode: item.qrCode || `SRU:${item._id}`,
      qrPrintCount: item.qrPrintCount ?? 0,
      qrDataUrl: '',
    };
  }

  protected addOneCard(): void {
    this.addCards(1);
  }

  protected addBulkCards(): void {
    const count = Math.max(1, Math.min(250, Math.round(Number(this.bulkAddCount()) || 1)));
    this.addCards(count);
  }

  private addCards(count: number): void {
    if (!this.product || !this.batch) return;
    this.localError.set('');
    this.localNotice.set('');

    const existingDrumIds = new Set(this.cards().map((c) => c.drumId.trim().toUpperCase()));
    let nextSeq = this.cards().length + 1;
    const newCards: QrQueueCard[] = [];
    const defaultExpiry =
      this.defaultExpiryDate().trim() || (this.batch.expiryDate ? this.batch.expiryDate.slice(0, 10) : '');

    for (let i = 0; i < count; i++) {
      let candidate = `DRM-${String(nextSeq).padStart(3, '0')}`;
      while (existingDrumIds.has(candidate.toUpperCase())) {
        nextSeq++;
        candidate = `DRM-${String(nextSeq).padStart(3, '0')}`;
      }
      existingDrumIds.add(candidate.toUpperCase());
      nextSeq++;

      this.draftCounter++;
      const draftKey = `draft-${Date.now()}-${this.draftCounter}`;
      const previewPath = `/qr/${this.batch._id}`;
      newCards.push({
        localKey: draftKey,
        isDraft: true,
        selected: true,
        materialName: this.product.itemName,
        productSku: this.batch.sku || this.product.sku,
        recordedDate: todayIsoDate(),
        expiryDate: defaultExpiry,
        unitLabel: 'One drum',
        drumId: candidate,
        location: '',
        status: 'stored',
        qrPath: previewPath,
        qrUrl: this.buildFullUrl(previewPath),
        qrCode: `DRAFT:${candidate}`,
        qrPrintCount: 0,
        qrDataUrl: '',
      });
    }

    this.cards.update((curr) => [...curr, ...newCards]);
    void this.generateQrForCards(newCards);
    this.scrollToEnd();
  }

  protected removeDraftCard(localKey: string): void {
    this.cards.update((curr) => curr.filter((c) => c.localKey !== localKey));
  }

  protected updateCardField<K extends keyof QrQueueCard>(localKey: string, field: K, value: QrQueueCard[K]): void {
    this.cards.update((curr) =>
      curr.map((c) => (c.localKey === localKey ? { ...c, [field]: value } : c)),
    );
  }

  protected applyDefaultExpiryToDrafts(): void {
    const exp = this.defaultExpiryDate().trim();
    if (!exp) {
      this.localError.set('Pick a default expiry date first.');
      return;
    }
    this.localError.set('');
    this.cards.update((curr) =>
      curr.map((c) => (c.isDraft && !c.expiryDate.trim() ? { ...c, expiryDate: exp } : c)),
    );
  }

  protected selectAll(selected: boolean): void {
    this.cards.update((curr) => curr.map((c) => ({ ...c, selected })));
  }

  protected selectDraftsOnly(): void {
    this.cards.update((curr) => curr.map((c) => ({ ...c, selected: c.isDraft })));
  }

  protected scrollStrip(direction: -1 | 1): void {
    const el = this.cardsViewport?.nativeElement;
    if (!el) return;
    const step = Math.max(260, el.clientWidth * 0.92);
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: direction * step, behavior: 'smooth' });
    } else {
      el.scrollLeft += direction * step;
    }
  }

  private scrollToEnd(): void {
    setTimeout(() => {
      const el = this.cardsViewport?.nativeElement;
      if (!el) return;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
      } else {
        el.scrollLeft = el.scrollWidth;
      }
    }, 30);
  }

  protected saveDraftsOnly(): void {
    if (!this.product || !this.batch || this.isWorking()) return;
    const drafts = this.cards().filter((c) => c.isDraft);
    if (drafts.length === 0) return;
    if (!this.validateDrafts(drafts)) return;

    this.working.set(true);
    this.localError.set('');
    this.localNotice.set('');
    const payloadItems = drafts.map((d) => this.toCreateInput(d));

    this.api
      .createBatchQrItems(this.product._id, this.batch._id, { items: payloadItems })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.working.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.replaceDraftsWithSaved(drafts, res.created, res.summary);
          this.localNotice.set(`Saved ${res.created.length} unique drum QR code(s).`);
          this.itemsChanged.emit(`Saved ${res.created.length} QR item(s) for batch ${this.batch?.sku}.`);
        },
        error: (err: unknown) => this.localError.set(salesError(err)),
      });
  }

  protected seedDemo185(): void {
    if (!this.product || !this.batch || this.isWorking()) return;
    this.working.set(true);
    this.localError.set('');
    this.localNotice.set('');

    this.api
      .seedDemo185QrItems(this.product._id, this.batch._id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.working.set(false)),
      )
      .subscribe({
        next: (res) => {
          this.summary.set(res.summary);
          const remainingDrafts = this.cards().filter((c) => c.isDraft);
          const savedCards = res.items.map((item) => this.mapSavedItemToCard(item));
          const merged = [...savedCards, ...remainingDrafts];
          this.cards.set(merged);
          void this.generateQrForCards(savedCards);
          this.localNotice.set(`Generated ${res.items.length} individualized demo drum QR codes.`);
          this.itemsChanged.emit(`Generated 185 demo drum QR items for batch ${this.batch?.sku}.`);
        },
        error: (err: unknown) => this.localError.set(salesError(err)),
      });
  }

  protected submitBatchPrint(): void {
    if (!this.product || !this.batch || this.isWorking()) return;

    const selected = this.cards().filter((c) => c.selected);
    const targetCards = selected.length > 0 ? selected : this.cards();
    if (targetCards.length === 0) {
      this.localError.set('Click + to queue at least one QR code label before printing.');
      return;
    }

    const draftsToSave = targetCards.filter((c) => c.isDraft);
    if (draftsToSave.length > 0 && !this.validateDrafts(draftsToSave)) {
      return;
    }

    this.working.set(true);
    this.localError.set('');
    this.localNotice.set('');

    if (draftsToSave.length > 0) {
      const payloadItems = draftsToSave.map((d) => this.toCreateInput(d));
      this.api
        .createBatchQrItems(this.product._id, this.batch._id, { items: payloadItems })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (res) => {
            const newlySaved = this.replaceDraftsWithSaved(draftsToSave, res.created, res.summary);
            const alreadySavedIds = targetCards.filter((c) => !c.isDraft && c.savedId).map((c) => c.savedId!);
            const allIdsToPrint = [...alreadySavedIds, ...newlySaved.map((c) => c.savedId!).filter(Boolean)];
            void this.finalizePrint(allIdsToPrint);
          },
          error: (err: unknown) => {
            this.working.set(false);
            this.localError.set(salesError(err));
          },
        });
      return;
    }

    const itemIds = targetCards.map((c) => c.savedId!).filter(Boolean);
    void this.finalizePrint(itemIds);
  }

  private async finalizePrint(itemIds: string[]): Promise<void> {
    if (!this.product || !this.batch) {
      this.working.set(false);
      return;
    }
    const toPrintCards = this.cards().filter((c) => c.savedId && itemIds.includes(c.savedId));
    await this.generateQrForCardsSync(toPrintCards);

    this.api
      .printBatchQrItems(this.product._id, this.batch._id, itemIds)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.working.set(false)),
      )
      .subscribe({
        next: (res) => {
          const idSet = new Set(itemIds);
          if (res.summary) this.summary.set(res.summary);
          this.cards.update((curr) =>
            curr.map((c) =>
              c.savedId && idSet.has(c.savedId) ? { ...c, qrPrintCount: c.qrPrintCount + 1 } : c,
            ),
          );
          this.localNotice.set(`Prepared & recorded print for ${itemIds.length} individual QR label(s).`);
          this.itemsChanged.emit(
            `Printed ${itemIds.length} individual QR label(s) for batch ${this.batch?.sku}.`,
          );
          void this.waitForPrintImagesAndTrigger();
        },
        error: (err: unknown) => {
          this.localError.set(salesError(err));
        },
      });
  }

  private validateDrafts(drafts: QrQueueCard[]): boolean {
    this.showValidation.set(true);
    const missingExpiry = drafts.filter((d) => !d.expiryDate.trim());
    if (missingExpiry.length > 0) {
      this.localError.set(
        `Expiry date is required for every QR label (${missingExpiry[0].drumId} is missing an expiry date).`,
      );
      return false;
    }
    const missingName = drafts.filter((d) => !d.materialName.trim());
    if (missingName.length > 0) {
      this.localError.set(`Material name is required (${missingName[0].drumId}).`);
      return false;
    }
    return true;
  }

  private toCreateInput(card: QrQueueCard): CreateBatchQrItemInput {
    return {
      materialName: card.materialName.trim(),
      productSku: card.productSku.trim(),
      drumId: card.drumId.trim() || undefined,
      unitLabel: card.unitLabel.trim() || 'One drum',
      recordedDate: card.recordedDate.trim() || undefined,
      expiryDate: card.expiryDate.trim(),
      location: card.location.trim(),
    };
  }

  private replaceDraftsWithSaved(
    savedDrafts: QrQueueCard[],
    createdItems: StockBatchItemRecord[],
    summary: StockBatchItemsSummary,
  ): QrQueueCard[] {
    this.summary.set(summary);
    const draftKeyToSaved = new Map<string, QrQueueCard>();
    savedDrafts.forEach((draft, idx) => {
      const created = createdItems[idx];
      if (created) {
        draftKeyToSaved.set(draft.localKey, this.mapSavedItemToCard(created, draft.selected));
      }
    });

    const newSavedCards = [...draftKeyToSaved.values()];
    this.cards.update((curr) =>
      curr.map((c) => draftKeyToSaved.get(c.localKey) ?? c),
    );
    void this.generateQrForCards(newSavedCards);
    return newSavedCards;
  }

  protected submitSingleProductPrint(): void {
    if (!this.product || this.busy) return;
    this.printRequested.emit(1);
  }

  private async waitForPrintImagesAndTrigger(): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    if (typeof document !== 'undefined') {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.batch-qr-print-root img'));
      await Promise.all(
        imgs.map((img) => (typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve())),
      );
    }
    this.triggerBrowserPrint();
  }

  triggerBrowserPrint(): void {
    window.print();
  }

  private async generateSingleQr(qrTargetUrl: string): Promise<void> {
    try {
      const dataUrl = await QRCode.toDataURL(qrTargetUrl, {
        width: 192,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      this.singleQrDataUrl.set(dataUrl);
    } catch {
      this.singleQrDataUrl.set('');
    }
  }

  private async generateQrForCards(targetCards: QrQueueCard[]): Promise<void> {
    const token = ++this.qrJobToken;
    const chunkSize = 18;
    for (let i = 0; i < targetCards.length; i += chunkSize) {
      if (token !== this.qrJobToken) return;
      const slice = targetCards.slice(i, i + chunkSize);
      const updates = new Map<string, string>();
      await Promise.all(
        slice.map(async (card) => {
          const payload = card.isDraft ? `${card.qrUrl}#${card.drumId}` : card.qrUrl;
          try {
            const url = await QRCode.toDataURL(payload, {
              width: 152,
              margin: 1,
              errorCorrectionLevel: 'M',
            });
            updates.set(card.localKey, url);
          } catch {
            // keep empty placeholder on failure
          }
        }),
      );
      if (token !== this.qrJobToken) return;
      if (updates.size > 0) {
        this.cards.update((curr) =>
          curr.map((c) => {
            const url = updates.get(c.localKey);
            return url ? { ...c, qrDataUrl: url } : c;
          }),
        );
      }
    }
  }

  private async generateQrForCardsSync(targetCards: QrQueueCard[]): Promise<void> {
    const missing = targetCards.filter((c) => !c.qrDataUrl);
    if (missing.length === 0) return;
    const updates = new Map<string, string>();
    await Promise.all(
      missing.map(async (card) => {
        try {
          const url = await QRCode.toDataURL(card.qrUrl, {
            width: 152,
            margin: 1,
            errorCorrectionLevel: 'M',
          });
          updates.set(card.localKey, url);
        } catch {
          // ignore
        }
      }),
    );
    if (updates.size > 0) {
      this.cards.update((curr) =>
        curr.map((c) => {
          const url = updates.get(c.localKey);
          return url ? { ...c, qrDataUrl: url } : c;
        }),
      );
    }
  }
}
