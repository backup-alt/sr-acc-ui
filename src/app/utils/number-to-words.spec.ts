import { describe, expect, it } from 'vitest';
import { amountToIndianWords, integerToIndianWords } from './number-to-words';

describe('number-to-words (Indian INR formatting)', () => {
  it('matches the exact wording from the SR Resins Tax Invoice sample PDF', () => {
    expect(amountToIndianWords(17346)).toBe(
      'Seventeen Thousand, Three Hundred Forty-Six Rupees and Zero Paise Only',
    );
    expect(amountToIndianWords(1323)).toBe(
      'One Thousand, Three Hundred Twenty-Three Rupees and Zero Paise Only',
    );
  });

  it('formats paise, lakhs, crores, and zero accurately', () => {
    expect(amountToIndianWords(0)).toBe('Zero Rupees and Zero Paise Only');
    expect(amountToIndianWords(1.5)).toBe('One Rupee and Fifty Paise Only');
    expect(integerToIndianWords(2_45_678)).toBe('Two Lakh, Forty-Five Thousand, Six Hundred Seventy-Eight');
    expect(integerToIndianWords(1_05_00_012)).toBe('One Crore, Five Lakh, Twelve');
  });
});
