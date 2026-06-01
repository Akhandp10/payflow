import { describe, expect, it } from 'vitest';
import { formatPaise, paiseToInput, parseRupees } from './money';

describe('parseRupees', () => {
  it.each([
    ['100', 10_000],
    ['100.5', 10_050],
    ['100.50', 10_050],
    ['0.01', 1],
    ['1.10', 110], // 1.10 * 100 is 110.00000000000001 in JavaScript
    ['4.35', 435], // 4.35 * 100 is 434.99999999999994
    ['1,00,000', 10_000_000],
    ['100,000', 10_000_000],
    [' 25 ', 2_500],
    ['1000000', 100_000_000],
  ])('turns %j into %i paise', (text, paise) => {
    expect(parseRupees(text)).toEqual({ paise });
  });

  it.each(['', 'abc', '-5', '1.234', '1.', '.5', '1e3', '1,,000', '1,0', '₹5', '0', '0.00', '1000000.01', '9'.repeat(40)])(
    'rejects %j',
    (text) => {
      expect(parseRupees(text).error).toBeTruthy();
    },
  );
});

describe('formatPaise', () => {
  it.each([
    [0, '₹0.00'],
    [1, '₹0.01'],
    [10_050, '₹100.50'],
    [10_000_000, '₹1,00,000.00'],
    [-200, '-₹2.00'],
  ])('shows %i paise as %s', (paise, text) => {
    expect(formatPaise(paise)).toBe(text);
  });

  it('gives input text that parses back to the same amount', () => {
    for (const paise of [1, 10, 99, 100, 435, 10_050, 100_000_000]) {
      expect(parseRupees(paiseToInput(paise))).toEqual({ paise });
    }
  });
});
