import { useEffect, useRef, useState, type FormEvent } from 'react';
import { searchHotels, type SearchQuery, type SearchResult } from './api';

type SearchState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'cancelled' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; query: SearchQuery; result: SearchResult };

const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Local calendar date as YYYY-MM-DD, `days` from the given date (default: today). */
function isoDate(days: number, from?: string): string {
  const date = from ? new Date(`${from}T00:00`) : new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function App() {
  const [city, setCity] = useState('');
  const [checkIn, setCheckIn] = useState(() => isoDate(1));
  const [checkOut, setCheckOut] = useState(() => isoDate(2));
  const [state, setState] = useState<SearchState>({ phase: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const query = { city: city.trim(), checkIn, checkOut };
    if (!query.city) return setState({ phase: 'error', message: 'Enter a city.' });
    if (checkOut <= checkIn) {
      return setState({ phase: 'error', message: 'Check-out must be after check-in.' });
    }

    const controller = new AbortController();
    inFlight.current = controller;
    setState({ phase: 'loading' });
    try {
      const result = await searchHotels(query, controller.signal);
      setState({ phase: 'done', query, result });
    } catch (err) {
      setState(
        controller.signal.aborted
          ? { phase: 'cancelled' }
          : { phase: 'error', message: err instanceof Error ? err.message : 'Something went wrong.' },
      );
    }
  }

  const loading = state.phase === 'loading';

  return (
    <main>
      <h1>Hotel Rate Comparator</h1>
      <p className="intro">Search two suppliers at once and get the cheapest stay.</p>

      <form onSubmit={onSubmit}>
        <label className="city">
          City
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="London" maxLength={100} required />
        </label>
        <label>
          Check-in date
          <input type="date" value={checkIn} min={isoDate(0)} onChange={(e) => setCheckIn(e.target.value)} required />
        </label>
        <label>
          Check-out date
          <input
            type="date"
            value={checkOut}
            min={checkIn ? isoDate(1, checkIn) : undefined}
            onChange={(e) => setCheckOut(e.target.value)}
            required
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
          {loading && (
            <button type="button" className="secondary" onClick={() => inFlight.current?.abort()}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <section aria-live="polite">
        {loading && <p className="loading">Checking both suppliers. This can take a few seconds.</p>}
        {state.phase === 'cancelled' && <p>Search cancelled.</p>}
        {state.phase === 'error' && (
          <p role="alert" className="error">
            {state.message}
          </p>
        )}
        {state.phase === 'done' && <Result {...state} />}
      </section>
    </main>
  );
}

function Result({ query, result }: { query: SearchQuery; result: SearchResult }) {
  const { best, message, suppliers } = result;
  const unavailable = suppliers.filter(({ status }) => status === 'failed' || status === 'timed_out');

  return (
    <>
      {best ? (
        <article className="result">
          <p className="context">
            Best rate in {query.city}, {query.checkIn} to {query.checkOut}
          </p>
          <h2>{best.name}</h2>
          <p className="price">
            {price.format(best.price)} <span>total</span>
          </p>
          <p>Supplier: {best.supplier}</p>
        </article>
      ) : (
        <p>{message ?? 'No hotels found'}</p>
      )}
      {unavailable.map(({ supplier, status }) => (
        <p key={supplier} className="note">
          {supplier} {status === 'timed_out' ? 'took too long to respond' : 'was unavailable'}, so its rates are not
          included.
        </p>
      ))}
    </>
  );
}
