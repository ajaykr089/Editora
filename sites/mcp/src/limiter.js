/* A per-isolate request counter, the backstop behind the RATE_LIMITER binding.
 *
 * The binding counts per machine and shares counts in the background, so in a busy Cloudflare location one address
 * can get several times the limit through before the counts meet (seen in production: 450 pings in under a minute,
 * all allowed, against 120). This counter is exact for the requests one isolate serves and costs no I/O; together
 * they hold a burst from one address close to the limit. Neither is a strict global limit: that needs a Durable
 * Object, which would add a round trip and a billed request to every call. */

/**
 * @param {{ limit: number, periodMs: number, maxKeys?: number, now?: () => number }} options
 * @returns {{ take(key: string): boolean, size(): number }}
 */
export function createLocalLimiter({ limit, periodMs, maxKeys = 10000, now = Date.now }) {
  const windows = new Map();

  function prune(time) {
    for (const [key, window] of windows) if (time - window.start >= periodMs) windows.delete(key);
    // Still full (a flood of distinct addresses): forget the oldest windows. Map keeps insertion order.
    while (windows.size >= maxKeys) windows.delete(windows.keys().next().value);
  }

  return {
    /** Counts one request for key; false when key is over the limit in the current window. */
    take(key) {
      const time = now();
      let window = windows.get(key);
      if (!window || time - window.start >= periodMs) {
        if (window) windows.delete(key);
        else if (windows.size >= maxKeys) prune(time);
        window = { start: time, count: 0 };
        windows.set(key, window);
      }
      window.count += 1;
      return window.count <= limit;
    },
    size: () => windows.size,
  };
}
