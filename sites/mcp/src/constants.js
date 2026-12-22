/* Kept out of worker.js: the Workers runtime treats every named export of the entry module as an entrypoint. */

/** The largest JSON-RPC message accepted, in bytes (a tools/call is well under 2 KB). */
export const MAX_BODY = 64 * 1024;

/** Requests per minute per address: the RATE_LIMITER binding in wrangler.jsonc and the per-isolate counter in limiter.js. */
export const RATE_LIMIT = 120;
