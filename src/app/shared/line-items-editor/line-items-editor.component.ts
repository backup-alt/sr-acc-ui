import { Component, computed, EventEmitter, Input, Output, signal } from '@angular/core';
import type { CatalogItemRecord, TaxLineItemInput } from '../../interface/sales';
import { computeGstPreview } from '../../utils/gst';
import { formatMoney } from '../../utils/format';
import type { SelectOption } from '../ui-select/ui-select.component';

export interface LineItemsEditorValue {
  items: TaxLineItemInput[];
  freightCharges: number;
  packingCharges: number;
}

@Component({
  selector: 'app-line-items-editor',
  standalone: false,
  templateUrl: './line-items-editor.component.html',
  styleUrl: './line-items-editor.component.scss',
})
export class LineItemsEditorComponent {
  private readonly itemsSig = signal<TaxLineItemInput[]>([]);
  private readonly placeCodeSig = signal<string>('33');
  private readonly freightSig = signal<number>(0);
  private readonly packingSig = signal<number>(0);

  private readonly catalogSig = signal<readonly CatalogItemRecord[]>([]);

  @Input()
  set catalog(value: readonly CatalogItemRecord[] | null | undefined) {
    this.catalogSig.set(value ?? []);
  }
  get catalog(): readonly CatalogItemRecord[] {
    return this.catalogSig();
  }
  @Input() showFreightPacking = true;
  @Input() blankNewLines = false;
  @Input() useCatalogPrice = true;
  @Input() cardLayout = false;

  protected readonly catalogOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Custom item…' },
    ...this.catalogSig().map((cat) => ({ value: cat._id, label: `${cat.sku} — ${cat.name}` })),
  ]);

  @Input()
  set items(value: readonly TaxLineItemInput[] | null | undefined) {
    this.itemsSig.set(value ? value.map((i) => ({ ...i })) : []);
  }

  @Input()
  set placeOfSupplyCode(value: string | null | undefined) {
    this.placeCodeSig.set(value || '33');
  }

  @Input()
  set freightCharges(value: number | null | undefined) {
    this.freightSig.set(Number(value ?? 0));
  }

  @Input()
  set packingCharges(value: number | null | undefined) {
    this.packingSig.set(Number(value ?? 0));
  }

  @Output() readonly itemsChange = new EventEmitter<TaxLineItemInput[]>();
  @Output() readonly freightChargesChange = new EventEmitter<number>();
  @Output() readonly packingChargesChange = new EventEmitter<number>();

  protected readonly currentItems = this.itemsSig.asReadonly();
  protected readonly currentFreight = this.freightSig.asReadonly();
  protected readonly currentPacking = this.packingSig.asReadonly();

  protected readonly preview = computed(() =>
    computeGstPreview(this.itemsSig(), this.placeCodeSig(), this.freightSig(), this.packingSig()),
  );

  readonly grandTotal = computed(() => this.preview().totals.grandTotal);

  protected readonly money = formatMoney;
  protected readonly blankRate = Number.NaN;
  protected readonly hasRate = Number.isFinite;

  protected pickCatalog(index: number, catalogId: string): void {
    const next = this.itemsSig().map((item) => ({ ...item }));
    const target = next[index];
    if (!target) return;

    if (!catalogId) {
      if (this.blankNewLines) {
        target.sku = '';
        target.itemName = '';
        target.unitPrice = Number.NaN;
      }
      target.catalogItemId = undefined;
      this.emitItems(next);
      return;
    }

    const found = this.catalog.find((c) => c._id === catalogId);
    if (!found) return;

    const changedProduct = target.catalogItemId !== found._id;
    target.catalogItemId = found._id;
    target.sku = found.sku;
    target.itemName = found.name;
    target.description = found.description || target.description || '';
    target.hsnCode = found.hsnCode || '39073010';
    target.unit = found.unit || 'kg';
    if (this.useCatalogPrice) {
      target.unitPrice = found.defaultPrice;
    } else if (changedProduct) {
      target.unitPrice = Number.NaN;
    }
    target.gstRate = found.gstRate;
    this.emitItems(next);
  }

  protected updateField<K extends keyof TaxLineItemInput>(
    index: number,
    field: K,
    value: TaxLineItemInput[K],
  ): void {
    const next = this.itemsSig().map((item) => ({ ...item }));
    const target = next[index];
    if (!target) return;
    target[field] = value;
    this.emitItems(next);
  }

  protected addLine(): void {
    const first = this.blankNewLines ? undefined : this.catalog[0];
    const next: TaxLineItemInput[] = [
      ...this.itemsSig(),
      {
        catalogItemId: first?._id,
        sku: first?.sku ?? '',
        itemName: first?.name ?? '',
        description: '',
        hsnCode: first?.hsnCode ?? '39073010',
        unit: first?.unit ?? 'kg',
        quantity: this.blankNewLines ? 0 : 100,
        unitPrice: this.blankNewLines || !this.useCatalogPrice ? Number.NaN : (first?.defaultPrice ?? 0),
        discountPercent: 0,
        gstRate: first?.gstRate ?? 18,
      },
    ];
    this.emitItems(next);
  }

  protected removeLine(index: number): void {
    if (this.itemsSig().length <= 1 && !this.blankNewLines) return;
    const next = this.itemsSig().filter((_, idx) => idx !== index);
    this.emitItems(next);
  }

  protected setFreight(val: number): void {
    const num = Math.max(0, Number(val) || 0);
    this.freightSig.set(num);
    this.freightChargesChange.emit(num);
  }

  protected setPacking(val: number): void {
    const num = Math.max(0, Number(val) || 0);
    this.packingSig.set(num);
    this.packingChargesChange.emit(num);
  }

  private emitItems(next: TaxLineItemInput[]): void {
    this.itemsSig.set(next);
    this.itemsChange.emit(next);
  }
}
