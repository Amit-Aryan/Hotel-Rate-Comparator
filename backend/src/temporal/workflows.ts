import {
  ActivityCancellationType,
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  log,
  proxyActivities,
} from '@temporalio/workflow';
import {
  ALL_SUPPLIERS_FAILED,
  NO_HOTELS_MESSAGE,
  SUPPLIERS,
  selectCheapest,
  type SearchQuery,
  type SearchResult,
  type SupplierName,
  type SupplierOutcome,
} from '../domain.js';
import type { Activities } from './activities.js';

/** Total time one supplier gets, retries included. */
const SUPPLIER_BUDGET_MS = 5_000;

const { fetchSupplierHotels } = proxyActivities<Activities>({
  // Backstop only: the budget above normally cancels the activity first.
  startToCloseTimeout: '6s',
  // Cancellation reaches a running activity through its heartbeats.
  heartbeatTimeout: '2s',
  cancellationType: ActivityCancellationType.TRY_CANCEL,
  retry: {
    initialInterval: '200ms',
    backoffCoefficient: 2,
    maximumAttempts: 3,
  },
});

export async function searchHotelsWorkflow(query: SearchQuery): Promise<SearchResult> {
  const outcomes = await Promise.all(SUPPLIERS.map((supplier) => querySupplier(supplier, query)));
  const suppliers = outcomes.map(({ supplier, status }) => ({ supplier, status }));

  if (outcomes.every(({ status }) => status === 'failed' || status === 'timed_out')) {
    throw ApplicationFailure.nonRetryable('All suppliers failed', ALL_SUPPLIERS_FAILED, suppliers);
  }

  const best = selectCheapest(outcomes);
  return best ? { best, suppliers } : { best: null, message: NO_HOTELS_MESSAGE, suppliers };
}

/** Never lets one supplier's failure affect the other. Throws only if the workflow is cancelled. */
async function querySupplier(supplier: SupplierName, query: SearchQuery): Promise<SupplierOutcome> {
  const workflowScope = CancellationScope.current();
  try {
    const hotels = await CancellationScope.withTimeout(SUPPLIER_BUDGET_MS, () =>
      fetchSupplierHotels(supplier, query),
    );
    return { supplier, status: hotels.length > 0 ? 'ok' : 'empty', hotels };
  } catch (err) {
    // The user cancelled the whole search, as opposed to this supplier's budget running out.
    if (workflowScope.consideredCancelled) throw err;
    const status = isCancellation(err) ? 'timed_out' : 'failed';
    log.warn('Supplier unavailable', { supplier, status, error: String(err) });
    return { supplier, status, hotels: [] };
  }
}
