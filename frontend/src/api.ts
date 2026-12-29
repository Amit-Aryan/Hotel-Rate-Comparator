export interface SearchQuery {
  city: string;
  checkIn: string;
  checkOut: string;
}

export interface SearchResult {
  best: { hotelId: string; name: string; price: number; supplier: string } | null;
  message?: string;
  suppliers: { supplier: string; status: 'ok' | 'empty' | 'failed' | 'timed_out' }[];
}

/** Rejects with a message fit to show the user, or with an AbortError if `signal` fires. */
export async function searchHotels(query: SearchQuery, signal: AbortSignal): Promise<SearchResult> {
  let response: Response;
  try {
    response = await fetch('/api/search-hotels', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(query),
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  // A proxy in front of a stopped API answers with something other than JSON.
  const body = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!response.ok || body === null) {
    throw new Error(body?.error ?? 'The server is unavailable. Please try again shortly.');
  }
  return body;
}
