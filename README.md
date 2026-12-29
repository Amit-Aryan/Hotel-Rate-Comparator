# Hotel Rate Comparator

Search for a hotel by city and dates. A [Temporal](https://temporal.io) workflow asks two suppliers in parallel, copes with slow or failing ones, and returns the cheapest rate.

```
React (3000) ── POST /api/search-hotels ──> Express API (3001) ──> Temporal (7233)
                                                                       │
Mock suppliers (4000) <── GET /supplierA|B/hotels ── activities ── Worker
```

## Setup

You need Node.js 20.19 or newer. You do not need to install Temporal: the first run downloads its dev server, so it needs internet access.

```sh
npm install
npm run dev
```

Open http://localhost:3000. The Temporal UI is at http://localhost:8233.

`npm run dev` starts everything. To run the parts in separate terminals:

| Command | Starts |
| --- | --- |
| `npm run temporal` | Temporal dev server (7233) and its UI (8233) |
| `npm run worker` | Temporal worker |
| `npm run backend` | API (3001) and mock suppliers (4000); also available as `npm run api` and `npm run suppliers` |
| `npm run frontend` | React app (3000) |

If you already have the Temporal CLI, set `TEMPORAL_CLI_PATH` to its full path to skip the download. You can also run `temporal server start-dev` in place of `npm run temporal`.

Optional settings: `TEMPORAL_ADDRESS`, `TEMPORAL_NAMESPACE`, `API_PORT`, `SUPPLIER_PORT`, `SUPPLIER_BASE_URL`. The frontend proxies to port 3001, so if you change `API_PORT`, change `frontend/vite.config.ts` too.

## Try the scenarios

The city decides how the mock suppliers behave:

| City | Behaviour | Result |
| --- | --- | --- |
| London | A is cheaper | Supplier A |
| Paris | B is cheaper | Supplier B |
| Rome | Same rate | Supplier A |
| Berlin | A returns HTTP 500 | Supplier B, with a note about A |
| Oslo | Both return HTTP 500 | Error message |
| Madrid | A is empty | Supplier B |
| Reykjavik | Both are empty | "No hotels found" |
| Tokyo | A takes 8s | Supplier B after 5s, with a note about A |
| Sydney | A never answers | Supplier B after 5s, with a note about A |
| Lisbon | A fails twice, then answers | Supplier A |
| Dublin | Both take 4s | Supplier A; leaves time to press Cancel |

Any other city returns made-up rates that stay the same for that city.

## Tests

```sh
npm test            # backend, then frontend
npm run typecheck
```

The workflow tests use a real Temporal dev server, the real worker and activities, and the mock suppliers over HTTP. No Temporal code is mocked. The tests print retry warnings; those are expected.

| Scenario | Where |
| --- | --- |
| A cheaper, B cheaper, same rate, A fails, both fail, one empty, both empty | `backend/test/search.test.ts`, "basic scenarios" |
| Supplier over 5s, two failures then success, cancelled mid-way | `backend/test/search.test.ts`, "advanced scenarios" |
| HTTP statuses, bad input, client disconnect cancels the workflow | `backend/test/search.test.ts`, "POST /api/search-hotels" |
| Rate selection and input validation | `backend/test/domain.test.ts`, `backend/test/validation.test.ts` |
| Loading, result, empty, error and cancel in the UI | `frontend/src/App.test.tsx` |

## How it works

- **Time limit.** Each supplier gets 5 seconds in total, retries included. After that the workflow cancels the activity, which aborts its HTTP request, and continues with the other supplier.
- **Retries.** Up to 3 attempts, starting 200ms apart. HTTP 4xx (except 429) and malformed responses are not retried.
- **Cancellation.** The Cancel button, or closing the tab, drops the HTTP request. The API notices and cancels the workflow, which ends as `Cancelled` in the Temporal UI. Activities learn about it on their next heartbeat, so a supplier request can outlive the cancel by up to about 2 seconds.
- **Errors.** `400` bad input, `502` both suppliers failed, `503` Temporal unreachable, `504` search did not finish within 30 seconds (for example, no worker running).

The workflow is in `backend/src/temporal/workflows.ts`.

## Assumptions and limitations

- "Cheapest result" means the single cheapest hotel across both suppliers, not a price comparison per hotel.
- Prices are totals for the whole stay in US dollars. Suppliers return no currency, so none is converted.
- If one supplier fails and the other is empty, the result is "No hotels found" with a note that a supplier was unavailable.
- The supplier data is fake, and there is no caching, authentication or rate limiting.
- The Temporal dev server keeps its data in memory, so workflow history is lost when it stops.
- `npm run build` builds the frontend only. The backend runs from TypeScript through `tsx`.
