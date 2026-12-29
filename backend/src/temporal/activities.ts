import { ApplicationFailure, Context } from '@temporalio/activity';
import type { Hotel, SearchQuery, SupplierName } from '../domain.js';

const SUPPLIER_PATHS: Record<SupplierName, string> = {
  'Supplier A': '/supplierA/hotels',
  'Supplier B': '/supplierB/hotels',
};

const HEARTBEAT_INTERVAL_MS = 500;

export function createActivities(supplierBaseUrl: string) {
  return {
    async fetchSupplierHotels(supplier: SupplierName, query: SearchQuery): Promise<Hotel[]> {
      const ctx = Context.current();
      const url = new URL(SUPPLIER_PATHS[supplier], supplierBaseUrl);
      url.search = new URLSearchParams({ ...query }).toString();

      const heartbeat = setInterval(() => ctx.heartbeat(), HEARTBEAT_INTERVAL_MS);
      try {
        const response = await fetch(url, {
          // Aborts the HTTP request when Temporal cancels the activity.
          signal: ctx.cancellationSignal,
          headers: { 'x-request-id': ctx.info.workflowExecution?.workflowId ?? ctx.info.activityId },
        });
        if (!response.ok) {
          const message = `${supplier} responded with HTTP ${response.status}`;
          // Our own bad request will not get better by repeating it; 429 and 5xx might.
          const nonRetryable = response.status < 500 && response.status !== 429;
          throw ApplicationFailure.create({ message, type: 'SUPPLIER_HTTP_ERROR', nonRetryable });
        }
        return parseHotels(supplier, await response.json());
      } catch (err) {
        // Report a cancellation as a cancellation, not as fetch's AbortError.
        ctx.cancellationSignal.throwIfAborted();
        throw err;
      } finally {
        clearInterval(heartbeat);
      }
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;

export function parseHotels(supplier: SupplierName, body: unknown): Hotel[] {
  if (!Array.isArray(body) || !body.every(isHotel)) {
    throw ApplicationFailure.nonRetryable(`${supplier} returned a malformed response`, 'SUPPLIER_BAD_RESPONSE');
  }
  return body.map(({ hotelId, name, price }) => ({ hotelId, name, price }));
}

function isHotel(value: unknown): value is Hotel {
  if (typeof value !== 'object' || value === null) return false;
  const { hotelId, name, price } = value as Record<string, unknown>;
  return (
    typeof hotelId === 'string' &&
    typeof name === 'string' &&
    typeof price === 'number' &&
    Number.isFinite(price) &&
    price >= 0
  );
}
