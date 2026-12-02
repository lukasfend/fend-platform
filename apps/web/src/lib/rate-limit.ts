/**
 * Fixed-window, in-memory rate limiter (per process). Keys live only in RAM for about one window and are
 * never stored or logged. Memory is bounded: expired keys are swept once per window, and beyond `maxKeys`
 * the oldest keys are dropped.
 */
export type RateLimiter = { allow(key: string): boolean; reset(): void; size(): number };

export function createRateLimiter(opts: {
  max: number;
  windowMs: number;
  maxKeys?: number;
  now?: () => number;
}): RateLimiter {
  const { max, windowMs, maxKeys = 10_000, now = Date.now } = opts;
  const hits = new Map<string, { start: number; count: number }>();
  let lastSweep = now();

  function sweep(t: number) {
    for (const [key, e] of hits) if (t - e.start >= windowMs) hits.delete(key);
    lastSweep = t;
  }

  return {
    allow(key) {
      const t = now();
      if (t - lastSweep >= windowMs) sweep(t);
      const entry = hits.get(key);
      if (entry && t - entry.start < windowMs) {
        if (entry.count >= max) return false;
        entry.count++;
        return true;
      }
      if (entry) hits.delete(key);
      while (hits.size >= maxKeys) hits.delete(hits.keys().next().value!);
      hits.set(key, { start: t, count: 1 });
      return true;
    },
    reset() {
      hits.clear();
      lastSweep = now();
    },
    size() {
      return hits.size;
    },
  };
}
