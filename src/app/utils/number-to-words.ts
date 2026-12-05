const ONES = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const rem = n % 10;
  return rem === 0 ? TENS[ten] : `${TENS[ten]}-${ONES[rem]}`;
}

function threeDigitsToWords(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (hundreds === 0) return twoDigitsToWords(rem);
  if (rem === 0) return `${ONES[hundreds]} Hundred`;
  return `${ONES[hundreds]} Hundred ${twoDigitsToWords(rem)}`;
}

/**
 * Converts a non-negative integer into Indian numbering system words
 * matching the SR Resins Tax Invoice style:
 *   17346 -> "Seventeen Thousand, Three Hundred Forty-Six"
 *   1323  -> "One Thousand, Three Hundred Twenty-Three"
 */
export function integerToIndianWords(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (!Number.isFinite(n) || n === 0) return 'Zero';

  const parts: string[] = [];
  const crores = Math.floor(n / 10_000_000);
  const lakhs = Math.floor((n % 10_000_000) / 100_000);
  const thousands = Math.floor((n % 100_000) / 1_000);
  const remainder = n % 1_000;

  if (crores > 0) {
    parts.push(`${integerToIndianWords(crores)} Crore`);
  }
  if (lakhs > 0) {
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
  }
  if (thousands > 0) {
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
  }
  if (remainder > 0) {
    parts.push(threeDigitsToWords(remainder));
  }

  return parts.join(', ');
}

/**
 * Converts a monetary INR value to exact Indian invoice words:
 *   17346 -> "Seventeen Thousand, Three Hundred Forty-Six Rupees and Zero Paise Only"
 */
export function amountToIndianWords(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const totalPaise = Math.round(safe * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  const rupeeLabel = rupees === 1 ? 'Rupee' : 'Rupees';
  const paiseWords = paise === 0 ? 'Zero' : twoDigitsToWords(paise);
  return `${integerToIndianWords(rupees)} ${rupeeLabel} and ${paiseWords} Paise Only`;
}
