import { describe, expect, it } from 'vitest';
import { isPastDate, nightsBetween, parseSearchQuery } from '../src/validation.js';

const valid = { city: ' London ', checkIn: '2030-02-27', checkOut: '2030-03-02' };

describe('parseSearchQuery', () => {
  it('accepts a valid query and trims the city', () => {
    expect(parseSearchQuery(valid)).toEqual({ ok: true, query: { ...valid, city: 'London' } });
  });

  it.each([
    ['no body', undefined, 'City is required'],
    ['blank city', { ...valid, city: '  ' }, 'City is required'],
    ['impossible date', { ...valid, checkIn: '2030-02-30' }, 'Check-in must be a valid date (YYYY-MM-DD)'],
    ['wrong format', { ...valid, checkOut: '02/03/2030' }, 'Check-out must be a valid date (YYYY-MM-DD)'],
    ['zero nights', { ...valid, checkOut: valid.checkIn }, 'Check-out must be after check-in'],
  ])('rejects %s', (_name, input, error) => {
    expect(parseSearchQuery(input)).toEqual({ ok: false, error });
  });
});

it('counts nights across a month end', () => {
  expect(nightsBetween('2030-02-27', '2030-03-02')).toBe(3);
});

it('allows one day of time zone slack when checking for past dates', () => {
  const now = Date.parse('2030-06-10T01:00:00Z');
  expect(isPastDate('2030-06-10', now)).toBe(false);
  expect(isPastDate('2030-06-09', now)).toBe(false);
  expect(isPastDate('2030-06-08', now)).toBe(true);
});
