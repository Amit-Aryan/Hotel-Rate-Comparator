import { describe, expect, it } from 'vitest';
import { selectCheapest, type SupplierName, type SupplierOutcome } from '../src/domain.js';

const outcome = (supplier: SupplierName, ...prices: number[]): SupplierOutcome => ({
  supplier,
  status: prices.length ? 'ok' : 'empty',
  hotels: prices.map((price, i) => ({ hotelId: `h${i}`, name: `Hotel ${i}`, price })),
});

describe('selectCheapest', () => {
  it('picks the lowest price across both suppliers', () => {
    expect(selectCheapest([outcome('Supplier A', 200, 120), outcome('Supplier B', 150, 110)])).toEqual({
      supplier: 'Supplier B',
      hotelId: 'h1',
      name: 'Hotel 1',
      price: 110,
    });
  });

  it('gives ties to Supplier A, whatever order the outcomes arrive in', () => {
    const a = outcome('Supplier A', 100);
    const b = outcome('Supplier B', 100);
    expect(selectCheapest([a, b])?.supplier).toBe('Supplier A');
    expect(selectCheapest([b, a])?.supplier).toBe('Supplier A');
  });

  it('returns null when there are no hotels', () => {
    expect(selectCheapest([outcome('Supplier A'), outcome('Supplier B')])).toBeNull();
  });
});
