import type { TaxLineItemInput } from '../interface/sales';

export function hasCompleteBillingLines(items: readonly TaxLineItemInput[]): boolean {
  return items.length > 0 && items.every((item) =>
    !!item.itemName.trim() && Number.isFinite(item.quantity) && item.quantity >= 0.001 &&
    Number.isFinite(item.unitPrice) && item.unitPrice >= 0,
  );
}
