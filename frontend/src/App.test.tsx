import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const respond = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

async function search(city = 'London') {
  render(<App />);
  await userEvent.type(screen.getByLabelText('City'), city);
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));
}

it('shows the hotel name, price and supplier', async () => {
  respond(200, {
    best: { hotelId: 'h1', name: 'Riverside Inn', price: 95, supplier: 'Supplier A' },
    suppliers: [
      { supplier: 'Supplier A', status: 'ok' },
      { supplier: 'Supplier B', status: 'timed_out' },
    ],
  });
  await search();
  expect(await screen.findByRole('heading', { name: 'Riverside Inn' })).toBeTruthy();
  expect(screen.getByText(/\$95\.00/)).toBeTruthy();
  expect(screen.getByText('Supplier: Supplier A')).toBeTruthy();
  expect(screen.getByText(/Supplier B took too long to respond/)).toBeTruthy();
});

it('shows "No hotels found"', async () => {
  respond(200, { best: null, message: 'No hotels found', suppliers: [] });
  await search();
  expect(await screen.findByText('No hotels found')).toBeTruthy();
});

it('shows the error message from the API', async () => {
  respond(502, { error: 'Both suppliers are unavailable right now. Please try again.' });
  await search();
  expect((await screen.findByRole('alert')).textContent).toContain('Both suppliers are unavailable');
});

it('shows a loading state, and cancelling aborts the request', async () => {
  let signal: AbortSignal | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      signal = init.signal!;
      return new Promise((_resolve, reject) => {
        signal!.addEventListener('abort', () => reject(signal!.reason));
      });
    }),
  );
  await search();
  expect(screen.getByText(/Checking both suppliers/)).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Searching…' }) as HTMLButtonElement).disabled).toBe(true);

  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Search cancelled.')).toBeTruthy();
  expect(signal?.aborted).toBe(true);
});
