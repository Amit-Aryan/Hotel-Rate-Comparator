import type { SearchQuery } from './domain.js';

const DAY_MS = 86_400_000;

export type ParsedQuery = { ok: true; query: SearchQuery } | { ok: false; error: string };

export function parseSearchQuery(input: unknown): ParsedQuery {
  const { city, checkIn, checkOut } = (input ?? {}) as Record<string, unknown>;
  if (typeof city !== 'string' || city.trim() === '') return { ok: false, error: 'City is required' };
  if (city.length > 100) return { ok: false, error: 'City is too long' };
  if (!isIsoDate(checkIn)) return { ok: false, error: 'Check-in must be a valid date (YYYY-MM-DD)' };
  if (!isIsoDate(checkOut)) return { ok: false, error: 'Check-out must be a valid date (YYYY-MM-DD)' };
  if (checkOut <= checkIn) return { ok: false, error: 'Check-out must be after check-in' };
  return { ok: true, query: { city: city.trim(), checkIn, checkOut } };
}

/** A day of slack, because "today" for the user can still be yesterday in UTC. */
export function isPastDate(date: string, now = Date.now()): boolean {
  return Date.parse(date) < Math.floor(now / DAY_MS) * DAY_MS - DAY_MS;
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY_MS);
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  // Rejects dates such as 2026-02-30, whether the engine refuses them or rolls them over.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}
