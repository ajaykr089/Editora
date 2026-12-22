/*
 * Usage counting through Workers Analytics Engine (the USAGE binding): one data point per answered request.
 *
 * What a data point holds, and nothing else:
 *   blob1   the JSON-RPC method, such as tools/call
 *   blob2   the tool name, for tools/call
 *   blob3   the outcome: ok, tool error, rpc <code>, rate limited
 *   blob4   for a search_docs call that found nothing: its words, cleaned by missedQuery(). Otherwise empty.
 *   double1 milliseconds spent answering
 *   index1  the tool name, else the method (Analytics Engine samples by it)
 *
 * No address, no other arguments, no answers. Without the binding (local tests, `wrangler dev` without it) nothing
 * is written. A failed write never fails the request.
 */

const MAX_QUERY = 100;

/**
 * The words of a search that found nothing, safe to keep: lower case, emails and long numbers replaced, anything
 * but letters, digits and a few joiners removed, at most 100 characters. Empty when nothing is left.
 */
export function missedQuery(query) {
  if (typeof query !== "string") return "";
  return query
    .toLowerCase()
    .replace(/\S+@\S+\.\S+/g, " [email] ")
    .replace(/\d{6,}/g, " [number] ")
    .replace(/[^\p{L}\p{N}\s@#/.+\-[\]]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_QUERY)
    .trim();
}

/** Writes one data point when env.USAGE is bound. Never throws. */
export function recordUsage(env, { method = "", tool = "", outcome = "", ms = 0, missed = "" }) {
  const dataset = env && env.USAGE;
  if (!dataset || typeof dataset.writeDataPoint !== "function") return;
  try {
    dataset.writeDataPoint({
      indexes: [(tool || method || "none").slice(0, 40)],
      blobs: [method.slice(0, 40), tool.slice(0, 40), outcome.slice(0, 40), missed],
      doubles: [Number.isFinite(ms) ? ms : 0],
    });
  } catch {
    // Counting is best effort: the answer matters more.
  }
}

/** For a tools/call answer: the cleaned words when search_docs found nothing, else "". */
export function missedSearch(message, answer) {
  if (message?.method !== "tools/call" || message.params?.name !== "search_docs") return "";
  const results = answer?.result?.structuredContent?.results;
  if (!Array.isArray(results) || results.length) return "";
  return missedQuery(message.params?.arguments?.query);
}
