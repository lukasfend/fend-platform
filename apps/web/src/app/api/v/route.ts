import {
  deviceFromUserAgent,
  maybePruneMetrics,
  METRICS,
  normalisePath,
  recordPageView,
  recordWebVital,
  referrerHostOf,
  type Metric,
} from "@fend/db";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { createRateLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Beacon bodies are tiny ({ t, p, r?, m?, v? }); anything larger is not ours. */
const MAX_BODY_BYTES = 1024;
/** How often this process asks the DB whether the daily prune is due (the DB guard itself is 24 h). */
const PRUNE_CHECK_MS = 60 * 60 * 1000;
let lastPruneCheck = 0;
/**
 * Per client IP (from Traefik's X-Real-Ip, held in RAM for one minute, never stored). One page view sends up
 * to 5 beacons, so 300/min allows about 60 page views per minute per IP (e.g. behind a hospital NAT).
 */
const limiter = createRateLimiter({ max: 300, windowMs: 60_000 });

/**
 * Only our own pages may report. Browsers send Sec-Fetch-Site on every request; older ones at least send
 * Origin on a POST. Anything else (other sites, scripts without these headers) is ignored.
 */
function isSameOrigin(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  const origin = headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host.toLowerCase() === new URL(env.BETTER_AUTH_URL).host.toLowerCase();
  } catch {
    return false; // includes "Origin: null"
  }
}

/** Do Not Track / Global Privacy Control: the page already sends nothing, the server also records nothing. */
function optedOut(headers: Headers): boolean {
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1";
}

/**
 * Traefik always sets X-Real-Ip in production. Without it (next dev, tests) the limit is skipped in
 * development; in production all such requests share one bucket.
 */
function withinRateLimit(headers: Headers): boolean {
  const ip = headers.get("x-real-ip");
  if (!ip) return process.env.NODE_ENV !== "production" || limiter.allow("unknown");
  return limiter.allow(ip);
}

/**
 * Public, cookie-less analytics beacon. Always answers 204 with no body and no cookies; invalid input,
 * cross-origin requests, DNT/GPC requests and requests over the per-IP limit are ignored. Stores daily
 * aggregates only: no IP address, no user agent (only its device class), no ids.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    await handle(request);
  } catch (e) {
    console.error("beacon: failed to record", e instanceof Error ? e.message : e);
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

async function handle(request: Request): Promise<void> {
  // Order matters: rejected requests must not use up a client's budget.
  if (!isSameOrigin(request.headers) || optedOut(request.headers)) return;
  const device = deviceFromUserAgent(request.headers.get("user-agent") ?? "");
  if (device === "bot") return;
  if (!withinRateLimit(request.headers)) return;
  const text = await readCapped(request, MAX_BODY_BYTES);
  if (text === null) return;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return;
  const { t, p, r, m, v } = body as Record<string, unknown>;
  if (typeof p !== "string") return;
  const path = normalisePath(p);
  if (!path) return;

  const db = getDb();
  if (t === "pv") {
    let referrerHost = referrerHostOf(typeof r === "string" ? r : undefined);
    if (referrerHost === new URL(request.url).hostname.toLowerCase()) referrerHost = "";
    await recordPageView(db, { path, referrerHost, device });
  } else if (t === "wv") {
    if (typeof m !== "string" || !(METRICS as readonly string[]).includes(m) || typeof v !== "number") return;
    await recordWebVital(db, { path, metric: m as Metric, value: v });
  } else {
    return;
  }

  const now = Date.now();
  if (now - lastPruneCheck > PRUNE_CHECK_MS) {
    lastPruneCheck = now;
    await maybePruneMetrics(db, new Date(now));
  }
}

/** Reads the body as UTF-8, giving up (null) as soon as it exceeds `max` bytes. */
async function readCapped(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}
