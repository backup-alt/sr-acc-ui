import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import type { StockItemType, StockOptionProduct } from '../../interface/others';
import type { PurchaseStockEntryPayload } from '../../interface/purchase';
import { formatDate, formatMoney } from '../../utils/format';

export interface StockTransferSourceLine {
  lineIndex: number;
  itemName: string;
  sku?: string;
  hsnCode?: string;
  unit: string;
  totalQty: number;
  stockedQty: number;
  unitPrice: number;
}

interface TransferRowDraft {
  include: boolean;
  lineIndex: number;
  itemName: string;
  unit: string;
  hsnCode: string;
  remainingQty: number;
  quantity: number;
  mode: 'new_batch' | 'existing_batch';
  productId: string; // '__new__' means create new product inline
  batchId: string;
  batchSku: string;
  expiryDate: string;
  purchasePrice: number;
  packSize: string;
  notes: string;
  newProductName: string;
  newProductType: StockItemType;
  newProductCategory: string;
  newProductReorderLevel: number;
  newProductLocation: string;
}

@Component({
  selector: 'app-stock-transfer-modal',
  standalone: false,
  templateUrl: './stock-transfer-modal.component.html',
  styleUrl: './stock-transfer-modal.component.scss',
})
export class StockTransferModalComponent implements OnChanges {
  @Input() open = false;
  @Input() title = 'Add Products to Stock';
  @Input() subtitle = '';
  @Input() sourceTag = 'STK';
  @Input() lines: StockTransferSourceLine[] = [];
  @Input() stockProducts: StockOptionProduct[] = [];
  @Input() busy = false;
  @Input() errorMessage = '';

  @Output() readonly submitted = new EventEmitter<PurchaseStockEntryPayload[]>();
  @Output() readonly closed = new EventEmitter<void>();

  protected readonly money = formatMoney;
  protected readonly dateFmt = formatDate;
  protected drafts: TransferRowDraft[] = [];
  protected validationError = '';

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['open'] && this.open) || (this.open && (changes['lines'] || changes['stockProducts']))) {
      this.buildDrafts();
    }
  }

  private buildDrafts(): void {
    this.validationError = '';
    const dateStamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const cleanTag = this.sourceTag.replace(/[^A-Za-z0-9]+/g, '').slice(-8).toUpperCase() || 'PUR';

    this.drafts = this.lines
      .map((line): TransferRowDraft | null => {
        const remainingQty = Math.max(0, Number((line.totalQty - (line.stockedQty || 0)).toFixed(3)));
        if (remainingQty <= 0) return null;

        const matchedProduct = this.findMatchingProduct(line.itemName);
        const firstBatch = matchedProduct?.batches[0];
        const suggestedSku = `${cleanTag}-L${line.lineIndex + 1}-${dateStamp}`;

        return {
          include: true,
          lineIndex: line.lineIndex,
          itemName: line.itemName,
          unit: line.unit || 'kg',
          hsnCode: line.hsnCode || '',
          remainingQty,
          quantity: remainingQty,
          mode: 'new_batch',
          productId: matchedProduct?._id ?? (this.stockProducts[0]?._id || '__new__'),
          batchId: firstBatch?._id ?? '',
          batchSku: suggestedSku,
          expiryDate: '',
          purchasePrice: line.unitPrice || 0,
          packSize: '',
          notes: '',
          newProductName: line.itemName,
          newProductType: 'raw_material',
          newProductCategory: 'Resin',
          newProductReorderLevel: 100,
          newProductLocation: 'Main Store',
        };
      })
      .filter((row): row is TransferRowDraft => row !== null);
  }

  private findMatchingProduct(itemName: string): StockOptionProduct | undefined {
    const q = itemName.trim().toLowerCase();
    if (!q) return undefined;
    return (
      this.stockProducts.find((p) => p.itemName.trim().toLowerCase() === q) ||
      this.stockProducts.find((p) => p.itemName.trim().toLowerCase().includes(q) || q.includes(p.itemName.trim().toLowerCase()))
    );
  }

  protected batchesFor(productId: string) {
    return this.stockProducts.find((p) => p._id === productId)?.batches ?? [];
  }

  protected onModeChange(row: TransferRowDraft, mode: 'new_batch' | 'existing_batch'): void {
    row.mode = mode;
    if (mode === 'existing_batch') {
      if (row.productId === '__new__') {
        row.productId = this.stockProducts[0]?._id ?? '';
      }
      const batches = this.batchesFor(row.productId);
      if (!batches.some((b) => b._id === row.batchId)) {
        row.batchId = batches[0]?._id ?? '';
      }
    }
  }

  protected onProductChange(row: TransferRowDraft, productId: string): void {
    row.productId = productId;
    if (productId === '__new__') {
      row.mode = 'new_batch';
      row.batchId = '';
      return;
    }
    const batches = this.batchesFor(productId);
    row.batchId = batches[0]?._id ?? '';
    if (row.mode === 'existing_batch' && batches.length === 0) {
      row.mode = 'new_batch';
    }
  }

  protected submit(): void {
    this.validationError = '';
    const selected = this.drafts.filter((d) => d.include);
    if (selected.length === 0) {
      this.validationError = 'Select at least one line item to add to Stock.';
      return;
    }

    const entries: PurchaseStockEntryPayload[] = [];
    for (const row of selected) {
      const qty = Number(row.quantity);
      if (!qty || qty <= 0 || qty > row.remainingQty + 1e-6) {
        this.validationError = `Enter a valid quantity for ${row.itemName} (max ${row.remainingQty} ${row.unit}).`;
        return;
      }
      if (row.mode === 'existing_batch') {
        if (!row.productId || row.productId === '__new__') {
          this.validationError = `Select an existing stock product for ${row.itemName}.`;
          return;
        }
        if (!row.batchId) {
          this.validationError = `Select an existing batch for ${row.itemName} (or switch to New Batch).`;
          return;
        }
        entries.push({
          lineIndex: row.lineIndex,
          mode: 'existing_batch',
          productId: row.productId,
          batchId: row.batchId,
          quantity: qty,
          purchasePrice: Math.max(0, Number(row.purchasePrice) || 0),
          expiryDate: row.expiryDate || undefined,
          notes: row.notes.trim() || undefined,
        });
      } else {
        const batchSku = row.batchSku.trim().toUpperCase();
        if (batchSku.length < 2) {
          this.validationError = `Enter a batch-specific SKU (at least 2 characters) for ${row.itemName}.`;
          return;
        }
        if (row.productId === '__new__') {
          if (row.newProductName.trim().length < 2) {
            this.validationError = `Enter a valid new product name for ${row.itemName}.`;
            return;
          }
          entries.push({
            lineIndex: row.lineIndex,
            mode: 'new_batch',
            newProduct: {
              itemName: row.newProductName.trim(),
              itemType: row.newProductType,
              category: row.newProductCategory.trim() || 'Resin',
              hsnCode: row.hsnCode,
              unit: row.unit || 'kg',
              reorderLevel: Math.max(0, Number(row.newProductReorderLevel) || 0),
              location: row.newProductLocation.trim() || 'Main Store',
            },
            batchSku,
            expiryDate: row.expiryDate || undefined,
            purchasePrice: Math.max(0, Number(row.purchasePrice) || 0),
            quantity: qty,
            packSize: row.packSize.trim() || undefined,
            notes: row.notes.trim() || undefined,
          });
        } else {
          if (!row.productId) {
            this.validationError = `Select a product or choose Create New Product for ${row.itemName}.`;
            return;
          }
          entries.push({
            lineIndex: row.lineIndex,
            mode: 'new_batch',
            productId: row.productId,
            batchSku,
            expiryDate: row.expiryDate || undefined,
            purchasePrice: Math.max(0, Number(row.purchasePrice) || 0),
            quantity: qty,
            packSize: row.packSize.trim() || undefined,
            notes: row.notes.trim() || undefined,
          });
        }
      }
    }

    this.submitted.emit(entries);
  }
}
