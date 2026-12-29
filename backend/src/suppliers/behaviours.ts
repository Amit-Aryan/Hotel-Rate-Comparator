import type { Hotel } from '../domain.js';

export type Behaviour =
  | { kind: 'ok'; hotels: MockHotel[]; delayMs?: number }
  | { kind: 'empty' }
  | { kind: 'error' }
  /** Accepts the request and never answers. */
  | { kind: 'hang' }
  /** Answers HTTP 503 `failures` times per search, then behaves normally. */
  | { kind: 'flaky'; failures: number; hotels: MockHotel[] };

export interface MockHotel extends Omit<Hotel, 'price'> {
  nightlyPrice: number;
}

export interface CityScenario {
  a: Behaviour;
  b: Behaviour;
}

const grand = (nightlyPrice: number): MockHotel => ({ hotelId: 'grand', name: 'Grand Plaza', nightlyPrice });
const river = (nightlyPrice: number): MockHotel => ({ hotelId: 'river', name: 'Riverside Inn', nightlyPrice });
const ok = (...hotels: MockHotel[]): Behaviour => ({ kind: 'ok', hotels });

/** The city picks the scenario, so every case can be shown from the UI. */
const SCENARIOS: Record<string, CityScenario> = {
  london: { a: ok(grand(120), river(95)), b: ok(grand(130), river(110)) },
  paris: { a: ok(grand(150), river(140)), b: ok(grand(135), river(125)) },
  rome: { a: ok(grand(100)), b: ok(grand(100)) },
  berlin: { a: { kind: 'error' }, b: ok(grand(115)) },
  oslo: { a: { kind: 'error' }, b: { kind: 'error' } },
  madrid: { a: { kind: 'empty' }, b: ok(river(90)) },
  reykjavik: { a: { kind: 'empty' }, b: { kind: 'empty' } },
  tokyo: { a: { kind: 'ok', hotels: [grand(80)], delayMs: 8_000 }, b: ok(grand(140)) },
  sydney: { a: { kind: 'hang' }, b: ok(river(160)) },
  lisbon: { a: { kind: 'flaky', failures: 2, hotels: [river(70)] }, b: ok(river(85)) },
  dublin: {
    a: { kind: 'ok', hotels: [grand(125)], delayMs: 4_000 },
    b: { kind: 'ok', hotels: [grand(128)], delayMs: 4_000 },
  },
};

export function scenarioFor(city: string): CityScenario {
  const key = city.trim().toLowerCase();
  if (Object.hasOwn(SCENARIOS, key)) return SCENARIOS[key]!;

  // Any other city: both suppliers answer, with prices that are stable per city.
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) % 100_003;
  const price = (salt: number) => 80 + ((hash + salt) % 90);
  return { a: ok(grand(price(0)), river(price(37))), b: ok(grand(price(53)), river(price(71))) };
}
