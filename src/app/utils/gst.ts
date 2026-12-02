import {
  HOME_STATE_CODE,
  HOME_STATE_NAME,
  INDIAN_GST_STATES,
  type SupplyType,
  type TaxLineItem,
  type TaxLineItemInput,
  type TaxTotals,
} from '../interface/sales';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function resolveStateName(code: string, fallback = HOME_STATE_NAME): string {
  return INDIAN_GST_STATES.find((s) => s.code === code)?.name ?? fallback;
}

export function computeGstPreview(
  items: readonly TaxLineItemInput[],
  placeOfSupplyCode: string,
  freightCharges = 0,
  packingCharges = 0,
): { items: TaxLineItem[]; totals: TaxTotals } {
  const code = (placeOfSupplyCode || HOME_STATE_CODE).trim();
  const supplyType: SupplyType = code === HOME_STATE_CODE ? 'intra_state' : 'inter_state';

  let subtotal = 0;
  let discountTotal = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const computedItems: TaxLineItem[] = items.map((item) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unitPrice) || 0;
    const discPct = Number(item.discountPercent) || 0;
    const gstRate = Number(item.gstRate) || 0;

    const gross = round2(qty * price);
    const discountAmount = round2((gross * discPct) / 100);
    const taxableAmount = round2(gross - discountAmount);

    const cgstRate = supplyType === 'intra_state' ? round2(gstRate / 2) : 0;
    const sgstRate = supplyType === 'intra_state' ? round2(gstRate / 2) : 0;
    const igstRate = supplyType === 'inter_state' ? gstRate : 0;

    const cgstAmount = round2((taxableAmount * cgstRate) / 100);
    const sgstAmount = round2((taxableAmount * sgstRate) / 100);
    const igstAmount = round2((taxableAmount * igstRate) / 100);
    const lineTotal = round2(taxableAmount + cgstAmount + sgstAmount + igstAmount);

    subtotal = round2(subtotal + gross);
    discountTotal = round2(discountTotal + discountAmount);
    taxableTotal = round2(taxableTotal + taxableAmount);
    cgstTotal = round2(cgstTotal + cgstAmount);
    sgstTotal = round2(sgstTotal + sgstAmount);
    igstTotal = round2(igstTotal + igstAmount);

    return {
      ...item,
      discountPercent: discPct,
      discountAmount,
      taxableAmount,
      gstRate,
      cgstRate,
      sgstRate,
      igstRate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      lineTotal,
    };
  });

  const freight = round2(Number(freightCharges) || 0);
  const packing = round2(Number(packingCharges) || 0);
  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const preRoundTotal = round2(taxableTotal + taxTotal + freight + packing);
  const grandTotal = Math.round(preRoundTotal);
  const roundOff = round2(grandTotal - preRoundTotal);

  return {
    items: computedItems,
    totals: {
      supplyType,
      subtotal,
      discountTotal,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      taxTotal,
      freightCharges: freight,
      packingCharges: packing,
      roundOff,
      grandTotal,
    },
  };
}
