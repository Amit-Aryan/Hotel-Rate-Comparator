import { setTimeout as sleep } from 'node:timers/promises';
import express, { type Request, type Response } from 'express';
import { nightsBetween, parseSearchQuery } from '../validation.js';
import { scenarioFor, type Behaviour, type CityScenario } from './behaviours.js';

export function createSupplierApp(scenarios: (city: string) => CityScenario = scenarioFor) {
  const app = express();
  /** Calls seen so far by flaky suppliers, per supplier and search. */
  const flakyCalls = new Map<string, number>();

  const handler = (side: keyof CityScenario) => async (req: Request, res: Response) => {
    const parsed = parseSearchQuery(req.query);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const nights = nightsBetween(parsed.query.checkIn, parsed.query.checkOut);
    const behaviour: Behaviour = scenarios(parsed.query.city)[side];
    const sendHotels = (hotels: (Behaviour & { kind: 'ok' })['hotels']) =>
      res.json(hotels.map(({ nightlyPrice, ...hotel }) => ({ ...hotel, price: nightlyPrice * nights })));

    switch (behaviour.kind) {
      case 'ok':
        if (behaviour.delayMs) await sleep(behaviour.delayMs, undefined, { ref: false });
        sendHotels(behaviour.hotels);
        return;
      case 'empty':
        res.json([]);
        return;
      case 'error':
        res.status(500).json({ error: 'Internal supplier error' });
        return;
      case 'hang':
        return;
      case 'flaky': {
        const key = `${side}:${req.get('x-request-id') ?? ''}`;
        const calls = (flakyCalls.get(key) ?? 0) + 1;
        if (calls <= behaviour.failures) {
          flakyCalls.set(key, calls);
          res.status(503).json({ error: 'Supplier temporarily unavailable' });
          return;
        }
        flakyCalls.delete(key);
        sendHotels(behaviour.hotels);
      }
    }
  };

  app.get('/supplierA/hotels', handler('a'));
  app.get('/supplierB/hotels', handler('b'));
  return app;
}
