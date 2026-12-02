import type { Instrumentation } from "next";

/** Runs once when a Next.js server instance starts, before it handles requests. */
export async function register(): Promise<void> {
  // env.ts is Node-only; `next build` runs without secrets (env stays lazy there, see lib/env.ts).
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  // Parse eagerly so a bad production config fails loudly here: the server keeps running but answers 500
  // on every request (incl. /api/health), so the container health check fails and the old one keeps serving.
  const { parseEnv } = await import("./lib/env");
  parseEnv(process.env);

  // Retention must not depend on beacon traffic (quiet weeks, DNT/GPC visitors): prune server errors and
  // old daily aggregates from here. The DB guard in maybePruneMetrics keeps it to once per 24 h.
  const [{ maybePruneMetrics }, { getDb }, { startRetentionTimer }] = await Promise.all([
    import("@fend/db"),
    import("./lib/db"),
    import("./lib/retention"),
  ]);
  startRetentionTimer(() => maybePruneMetrics(getDb(), new Date()));
}

/**
 * Stores server errors for the admin performance page (error_event, kept 30 days). Only the scrubbed path
 * (no query string: it can carry magic-link tokens), the route type, the message (emails and tokens
 * redacted, ≤ 500 chars) and the digest are kept; headers are never stored. Must never throw.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const [{ recordError, scrubPath }, { getDb }] = await Promise.all([import("@fend/db"), import("./lib/db")]);
    const message = err instanceof Error ? err.message : String(err);
    const digest =
      typeof err === "object" && err !== null && "digest" in err && err.digest != null ? String(err.digest) : undefined;
    await recordError(getDb(), {
      path: scrubPath(request.path) ?? "?",
      kind: context?.routeType ?? "unknown",
      message: message || "(ohne Meldung)",
      digest,
    });
  } catch (e) {
    console.error("onRequestError: could not record error", e instanceof Error ? e.message : e);
  }
};
