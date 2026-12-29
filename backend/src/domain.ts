// Pure types and logic. The workflow bundle imports this file, so it must stay
// free of Node.js APIs and other sources of non-determinism.

export const TASK_QUEUE = 'hotel-search';

export type SupplierName = 'Supplier A' | 'Supplier B';

/** Order matters: on equal prices the earlier supplier wins. */
export const SUPPLIERS: readonly SupplierName[] = ['Supplier A', 'Supplier B'];

export interface SearchQuery {
  city: string;
  /** YYYY-MM-DD */
  checkIn: string;
  /** YYYY-MM-DD */
  checkOut: string;
}

export interface Hotel {
  hotelId: string;
  name: string;
  /** Total for the stay. */
  price: number;
}

export interface Offer extends Hotel {
  supplier: SupplierName;
}

export type SupplierStatus = 'ok' | 'empty' | 'failed' | 'timed_out';

export interface SupplierOutcome {
  supplier: SupplierName;
  status: SupplierStatus;
  hotels: Hotel[];
}

export interface SearchResult {
  /** null when no supplier had a hotel. */
  best: Offer | null;
  message?: string;
  suppliers: { supplier: SupplierName; status: SupplierStatus }[];
}

export const NO_HOTELS_MESSAGE = 'No hotels found';
export const ALL_SUPPLIERS_FAILED = 'ALL_SUPPLIERS_FAILED';

/** Cheapest offer. Ties go to the earlier supplier, then to the earlier hotel in its list. */
export function selectCheapest(outcomes: readonly SupplierOutcome[]): Offer | null {
  let best: Offer | null = null;
  for (const supplier of SUPPLIERS) {
    for (const outcome of outcomes) {
      if (outcome.supplier !== supplier) continue;
      for (const hotel of outcome.hotels) {
        if (best === null || hotel.price < best.price) best = { ...hotel, supplier };
      }
    }
  }
  return best;
}
