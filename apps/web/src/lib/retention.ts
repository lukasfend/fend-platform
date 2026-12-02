/**
 * Background retention. The privacy page promises that server errors are deleted after 30 days and the
 * daily statistics after 25 months; the beacon route only checks for that prune when traffic arrives,
 * so quiet weeks (or DNT/GPC visitors, who send no beacons) would never trigger it. This timer runs in
 * every server process and lets the DB guard in maybePruneMetrics() decide whether the prune is due.
 */

const DEFAULT_INTERVAL_MS = 60 * 60 * 1000;

/** One timer per process; globalThis so dev HMR re-running instrumentation register() cannot add a second. */
const globalForRetention = globalThis as unknown as { fendRetention?: () => void };

function logFailure(e: unknown): void {
  console.error("retention: run failed", e instanceof Error ? e.message : e);
}

/**
 * Calls `run` once immediately and then every `intervalMs` (default 1 h). The interval is unref'ed, so
 * it never keeps the process alive. Errors are logged and swallowed; the timer keeps ticking.
 * Returns a stop function. While a timer runs, another call in the same process returns the running
 * timer's stop function instead of starting a second one.
 */
export function startRetentionTimer(
  run: () => Promise<unknown>,
  opts: { intervalMs?: number } = {},
): () => void {
  const running = globalForRetention.fendRetention;
  if (running) return running;

  const tick = (): void => {
    try {
      void Promise.resolve(run()).catch(logFailure);
    } catch (e) {
      logFailure(e);
    }
  };

  tick();
  const timer = setInterval(tick, opts.intervalMs ?? DEFAULT_INTERVAL_MS);
  (timer as unknown as { unref?: () => void }).unref?.();

  const stop = (): void => {
    clearInterval(timer);
    if (globalForRetention.fendRetention === stop) delete globalForRetention.fendRetention;
  };
  globalForRetention.fendRetention = stop;
  return stop;
}
