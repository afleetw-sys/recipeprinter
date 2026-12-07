/**
 * How long `/api/parse` may take, start to finish (its `REQUEST_BUDGET_MS`).
 * Shared with the browser's deadline in lib/parser.ts so the browser never
 * gives up on an import the server is about to finish (M3).
 */
export const PARSE_ROUTE_BUDGET_MS = 85_000;
