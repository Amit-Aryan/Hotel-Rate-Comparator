import { randomUUID } from 'node:crypto';
import { ApplicationFailure, CancelledFailure, WorkflowFailedError } from '@temporalio/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ALL_SUPPLIERS_FAILED, TASK_QUEUE } from '../src/domain.js';
import type { Behaviour } from '../src/suppliers/behaviours.js';
import { searchHotelsWorkflow } from '../src/temporal/workflows.js';
import { startHarness } from './harness.js';

const A = '/supplierA/hotels';
const B = '/supplierB/hotels';
const query = { city: 'Testville', checkIn: '2099-01-10', checkOut: '2099-01-11' }; // one night

const priced = (nightlyPrice: number, delayMs = 0): Behaviour => ({
  kind: 'ok',
  hotels: [{ hotelId: 'h1', name: 'Test Hotel', nightlyPrice }],
  delayMs,
});
const offer = (supplier: string, price: number) => ({ hotelId: 'h1', name: 'Test Hotel', price, supplier });

let h: Awaited<ReturnType<typeof startHarness>>;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h?.stop());

const start = () =>
  h.client.workflow.start(searchHotelsWorkflow, {
    taskQueue: TASK_QUEUE,
    workflowId: randomUUID(),
    args: [query],
  });
const search = async () => (await start()).result();

describe('workflow: basic scenarios', () => {
  it("returns A's result when Supplier A is cheaper", async () => {
    h.use(priced(100), priced(120));
    expect((await search()).best).toEqual(offer('Supplier A', 100));
  });

  it("returns B's result when Supplier B is cheaper", async () => {
    h.use(priced(120), priced(100));
    expect((await search()).best).toEqual(offer('Supplier B', 100));
  });

  it('picks Supplier A when both return the same rate', async () => {
    h.use(priced(100), priced(100));
    expect((await search()).best).toEqual(offer('Supplier A', 100));
  });

  it("returns B's result when Supplier A fails", async () => {
    h.use({ kind: 'error' }, priced(100));
    expect(await search()).toEqual({
      best: offer('Supplier B', 100),
      suppliers: [
        { supplier: 'Supplier A', status: 'failed' },
        { supplier: 'Supplier B', status: 'ok' },
      ],
    });
    expect(h.callsTo(A)).toBe(3);
  });

  it('fails when both suppliers fail', async () => {
    h.use({ kind: 'error' }, { kind: 'error' });
    const err = await search().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WorkflowFailedError);
    const cause = (err as WorkflowFailedError).cause;
    expect(cause).toBeInstanceOf(ApplicationFailure);
    expect((cause as ApplicationFailure).type).toBe(ALL_SUPPLIERS_FAILED);
  });

  it('uses the available result when one supplier returns empty', async () => {
    h.use({ kind: 'empty' }, priced(100));
    expect((await search()).best).toEqual(offer('Supplier B', 100));
  });

  it('returns "No hotels found" when both return empty', async () => {
    h.use({ kind: 'empty' }, { kind: 'empty' });
    expect(await search()).toMatchObject({ best: null, message: 'No hotels found' });
  });
});

describe('workflow: advanced scenarios', () => {
  it('cancels a supplier that takes over 5s and proceeds with the other', async () => {
    h.use(priced(50, 9_000), priced(100));
    const startedAt = Date.now();
    const result = await search();
    const elapsed = Date.now() - startedAt;

    expect(result.best).toEqual(offer('Supplier B', 100));
    expect(result.suppliers[0]).toEqual({ supplier: 'Supplier A', status: 'timed_out' });
    expect(elapsed).toBeGreaterThanOrEqual(5_000);
    expect(elapsed).toBeLessThan(7_000);
    // The HTTP request itself is aborted, and the supplier is not tried again.
    await vi.waitFor(() => expect(h.abortedCallsTo(A)).toBe(1), { timeout: 3_000 });
    expect(h.callsTo(A)).toBe(1);
  });

  it('succeeds when Supplier A fails twice and then recovers', async () => {
    h.use({ kind: 'flaky', failures: 2, hotels: [{ hotelId: 'h1', name: 'Test Hotel', nightlyPrice: 80 }] }, priced(100));
    expect((await search()).best).toEqual(offer('Supplier A', 80));
    expect(h.callsTo(A)).toBe(3);
  });

  it('stops gracefully when the search is cancelled mid-way', async () => {
    h.use({ kind: 'hang' }, { kind: 'hang' });
    const handle = await start();
    await vi.waitFor(() => expect(h.callsTo(A) + h.callsTo(B)).toBe(2), { timeout: 5_000 });
    await handle.cancel();

    const err = await handle.result().catch((e: unknown) => e);
    expect((err as WorkflowFailedError).cause).toBeInstanceOf(CancelledFailure);
    expect((await handle.describe()).status.name).toBe('CANCELLED');
    await vi.waitFor(() => expect(h.abortedCallsTo(A) + h.abortedCallsTo(B)).toBe(2), { timeout: 5_000 });
  });
});

describe('POST /api/search-hotels', () => {
  const post = (body: unknown, signal?: AbortSignal) =>
    fetch(`${h.apiUrl}/api/search-hotels`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      ...(signal && { signal }),
    });

  it('returns the best offer, priced for the whole stay', async () => {
    h.use(priced(100), priced(120));
    const res = await post({ ...query, checkOut: '2099-01-13' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ best: offer('Supplier A', 300) });
  });

  it('answers 502 with a clear message when both suppliers fail', async () => {
    h.use({ kind: 'error' }, { kind: 'error' });
    const res = await post(query);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'Both suppliers are unavailable right now. Please try again.' });
  });

  it('answers 400 to bad input without calling the suppliers', async () => {
    h.use(priced(100), priced(100));
    expect((await post({ ...query, city: '' })).status).toBe(400);
    expect((await post({ ...query, checkIn: '2020-01-01' })).status).toBe(400);
    const malformed = await post('{not json');
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: 'Invalid request' });
    expect(h.callsTo(A) + h.callsTo(B)).toBe(0);
  });

  it('cancels the workflow when the client disconnects', async () => {
    h.use({ kind: 'hang' }, { kind: 'hang' });
    const startedAt = new Date();
    const controller = new AbortController();
    const response = post(query, controller.signal).catch((e: unknown) => e);
    await vi.waitFor(() => expect(h.callsTo(A) + h.callsTo(B)).toBe(2), { timeout: 5_000 });
    controller.abort();
    await response;

    await vi.waitFor(
      async () => {
        const statuses: string[] = [];
        for await (const w of h.client.workflow.list()) {
          if (w.workflowId.startsWith('hotel-search-') && w.startTime >= startedAt) statuses.push(w.status.name);
        }
        expect(statuses).toEqual(['CANCELLED']);
      },
      { timeout: 4_000, interval: 200 },
    );
  });
});
