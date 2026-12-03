export type StockItemType = 'raw_material' | 'finished_good' | 'packaging' | 'consumable';
export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type StockAdjustMode = 'in' | 'out' | 'set';

export interface StockItemPayload {
  sku: string;
  itemName: string;
  itemType: StockItemType;
  category: string;
  hsnCode?: string;
  unit: string;
  currentQty: number;
  reorderLevel: number;
  unitCost: number;
  location: string;
  batchNumber?: string;
  supplierName?: string;
  lastPurchaseDate?: string | null;
  notes?: string;
}

export interface StockItemRecord extends StockItemPayload {
  _id: string;
  status: StockStatus;
  stockValue: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface StockAdjustPayload {
  mode: StockAdjustMode;
  quantity: number;
  batchNumber?: string;
  supplierName?: string;
  notes?: string;
}
