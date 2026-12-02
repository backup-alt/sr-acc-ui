import { computeGstPreview } from './gst';

describe('computeGstPreview', () => {
  it('computes CGST + SGST for Tamil Nadu (33) and IGST for other states', () => {
    const intra = computeGstPreview(
      [
        {
          sku: 'SR-EP-128',
          itemName: 'Epoxy Resin',
          description: '',
          hsnCode: '39073010',
          unit: 'kg',
          quantity: 10,
          unitPrice: 200,
          discountPercent: 0,
          gstRate: 18,
        },
      ],
      '33',
    );
    expect(intra.totals.supplyType).toBe('intra_state');
    expect(intra.totals.cgstTotal).toBe(180);
    expect(intra.totals.sgstTotal).toBe(180);
    expect(intra.totals.igstTotal).toBe(0);
    expect(intra.totals.grandTotal).toBe(2360);

    const inter = computeGstPreview(
      [
        {
          sku: 'SR-EP-128',
          itemName: 'Epoxy Resin',
          description: '',
          hsnCode: '39073010',
          unit: 'kg',
          quantity: 10,
          unitPrice: 200,
          discountPercent: 0,
          gstRate: 18,
        },
      ],
      '29',
    );
    expect(inter.totals.supplyType).toBe('inter_state');
    expect(inter.totals.cgstTotal).toBe(0);
    expect(inter.totals.sgstTotal).toBe(0);
    expect(inter.totals.igstTotal).toBe(360);
    expect(inter.totals.grandTotal).toBe(2360);
  });
});
