import type { Db } from "./client";

/**
 * Admin cockpit metrics (Task 8b). Privacy rules: daily aggregates only, no cookies, no IP addresses,
 * no user agents (the UA is only classified, never stored), bots are not recorded.
 */

export type Device = "desktop" | "mobile" | "tablet";
export type Metric = "LCP" | "INP" | "CLS" | "TTFB";
export const METRICS: readonly Metric[] = ["LCP", "INP", "CLS", "TTFB"];

/** All "days" are calendar days in this zone (the operator and almost all users are in Austria/Germany). */
export const METRICS_TIME_ZONE = "Europe/Vienna";
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: METRICS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Calendar day (YYYY-MM-DD) of `d` in METRICS_TIME_ZONE. */
export function toDay(d: Date): string {
  return dayFormat.format(d);
}

/** `day` shifted by `delta` calendar days (pure date arithmetic, immune to DST). */
export function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** The `days` calendar days ending today (oldest first). */
function dayRange(days: number, now = new Date()): string[] {
  const today = toDay(now);
  return Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
}

// ---------------------------------------------------------------------------------------------------
// Histogram buckets for p75.
// Bucket i covers [edges[i], edges[i+1]); the last bucket is open-ended [edges[last], ∞).
// Edges are dense around Google's "good" thresholds (LCP 2.5 s, INP 200 ms, CLS 0.1, TTFB 0.8 s) so the
// p75 is accurate where the good/poor decision is made, and coarse in the long tail.
// Changing edges invalidates stored histograms (indices would mean different ranges): add a new metric
// version instead of editing these in place.
// ---------------------------------------------------------------------------------------------------
export const BUCKET_EDGES: Record<Metric, readonly number[]> = {
  /** milliseconds */
  LCP: [0, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000],
  /** milliseconds */
  INP: [0, 50, 100, 150, 200, 300, 400, 500, 750, 1000],
  /** unitless layout-shift score */
  CLS: [0, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.5, 1],
  /** milliseconds */
  TTFB: [0, 100, 200, 400, 600, 800, 1000, 1500, 2000, 3000],
};

/** Upper bound for accepted values; anything beyond is junk (or a tab left open for hours). */
const MAX_VALUE: Record<Metric, number> = { LCP: 120_000, INP: 120_000, CLS: 100, TTFB: 120_000 };

export const THRESHOLDS: Record<Metric, number> = { LCP: 2500, INP: 200, CLS: 0.1, TTFB: 800 };

export function bucketIndex(metric: Metric, value: number): number {
  const edges = BUCKET_EDGES[metric];
  let i = 0;
  while (i + 1 < edges.length && value >= edges[i + 1]!) i++;
  return i;
}

/**
 * 75th percentile from a histogram, linearly interpolated inside the bucket holding rank 0.75·n.
 * For the open last bucket the lower edge is returned (a lower bound). null without samples.
 */
export function p75FromBuckets(metric: Metric, buckets: Record<string, number>): number | null {
  const edges = BUCKET_EDGES[metric];
  const counts = edges.map((_, i) => Number(buckets[String(i)] ?? 0));
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const rank = 0.75 * total;
  let cum = 0;
  for (let i = 0; i < counts.length; i++) {
    const c = counts[i]!;
    if (c > 0 && cum + c >= rank) {
      const lower = edges[i]!;
      const upper = edges[i + 1];
      if (upper === undefined) return lower;
      return lower + ((rank - cum) / c) * (upper - lower);
    }
    cum += c;
  }
  return edges[edges.length - 1]!;
}

function mergeBuckets(into: Record<string, number>, from: Record<string, number>): void {
  for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + Number(v);
}

// ---------------------------------------------------------------------------------------------------
// Input normalisation
// ---------------------------------------------------------------------------------------------------
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Characters a normalised path may contain; anything else is junk or an attack, not a page of ours. */
const PATH_CHARS_RE = /^[a-z0-9/\-_.:~]+$/;
const MAX_PATH = 200;

/**
 * Removes query and hash (they can carry tokens) and replaces invite codes and UUIDs with placeholders.
 * Returns null for anything that is not a same-origin absolute path.
 */
export function scrubPath(raw: string): string | null {
  if (typeof raw !== "string" || raw.length > 2048 || !raw.startsWith("/") || raw.startsWith("//")) return null;
  const bare = raw.split(/[?#]/, 1)[0]!;
  const segments = bare.split("/").map((seg, i, all) => {
    if (all[i - 1]?.toLowerCase() === "einladung" && seg) return ":code";
    if (UUID_RE.test(seg)) return ":id";
    return seg.toLowerCase();
  });
  let path = segments.join("/");
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}

/** Path as stored in page_view_daily / web_vital_daily, or null if it must not be recorded. */
export function normalisePath(raw: string): string | null {
  const path = scrubPath(raw);
  if (path === null) return null;
  if (path !== "/de" && !path.startsWith("/de/")) return null;
  if (path.length > MAX_PATH || !PATH_CHARS_RE.test(path)) return null;
  return path;
}

const BOT_RE =
  /bot|crawl|spider|slurp|scrap|fetch|monitor|lighthouse|pagespeed|headless|phantom|preview|facebookexternalhit|embedly|curl|wget|python|httpclient|okhttp|java\/|go-http|node-fetch|axios|postman|insomnia/i;

/** Device class from a User-Agent header; the UA itself is never stored. Empty UA counts as a bot. */
export function deviceFromUserAgent(ua: string): Device | "bot" {
  if (!ua || BOT_RE.test(ua)) return "bot";
  if (/ipad|tablet|playbook|silk|kindle/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return "tablet";
  if (/mobi|iphone|ipod|android|windows phone/i.test(ua)) return "mobile";
  return "desktop";
}

/** Hostname of a referrer URL (lowercase, max 100 chars), or "" if none/invalid. */
export function referrerHostOf(raw: string | undefined): string {
  if (!raw || raw.length > 2048) return "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const host = u.hostname.toLowerCase();
    return host.length <= 100 ? host : "";
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------------------------------
/**
 * The beacon is public, so its paths and referrer hosts are attacker-chosen. Each day accepts at most this
 * many distinct (path, referrer_host) page-view keys and distinct web-vital paths. Once the cap is reached,
 * new keys are not dropped: their views and samples are counted under OVERFLOW_KEY ("(andere)"), so real
 * pages of that day still count. The overflow key itself always stays open. Concurrent inserts can overshoot
 * by a few rows (no lock); that is fine for a flood guard.
 */
export const MAX_NEW_KEYS_PER_DAY = 500;

/** Bucket for paths, referrer hosts and web-vital paths beyond the daily key cap ("other" in German). */
export const OVERFLOW_KEY = "(andere)";

export async function recordPageView(
  db: Db,
  input: { path: string; referrerHost: string; device: Device; day?: Date },
): Promise<void> {
  const day = toDay(input.day ?? new Date());
  await db.$client`
    WITH existing AS (
      SELECT EXISTS (
        SELECT 1 FROM page_view_daily
        WHERE day = ${day}::date AND path = ${input.path} AND referrer_host = ${input.referrerHost}
      ) AS found
    ),
    keys AS (
      SELECT count(*)::int AS n
      FROM (SELECT DISTINCT path, referrer_host FROM page_view_daily WHERE day = ${day}::date) k
    ),
    target AS (
      SELECT
        CASE WHEN existing.found OR keys.n < ${MAX_NEW_KEYS_PER_DAY}
          THEN ${input.path}::text ELSE ${OVERFLOW_KEY}::text END AS path,
        CASE WHEN existing.found OR keys.n < ${MAX_NEW_KEYS_PER_DAY}
          THEN ${input.referrerHost}::text ELSE ${OVERFLOW_KEY}::text END AS referrer_host
      FROM existing, keys
    )
    INSERT INTO page_view_daily (day, path, referrer_host, device, views)
    SELECT ${day}::date, path, referrer_host, ${input.device}::device_kind, 1 FROM target
    ON CONFLICT (day, path, referrer_host, device) DO UPDATE SET views = page_view_daily.views + 1`;
}

export function isValidVital(metric: Metric, value: number): boolean {
  return METRICS.includes(metric) && Number.isFinite(value) && value >= 0 && value <= MAX_VALUE[metric];
}

export async function recordWebVital(
  db: Db,
  input: { path: string; metric: Metric; value: number; day?: Date },
): Promise<void> {
  if (!isValidVital(input.metric, input.value)) return;
  const day = toDay(input.day ?? new Date());
  const idx = String(bucketIndex(input.metric, input.value));
  await db.$client`
    WITH existing AS (
      SELECT EXISTS (
        SELECT 1 FROM web_vital_daily WHERE day = ${day}::date AND path = ${input.path}
      ) AS found
    ),
    keys AS (
      SELECT count(DISTINCT path)::int AS n FROM web_vital_daily WHERE day = ${day}::date
    ),
    target AS (
      SELECT CASE WHEN existing.found OR keys.n < ${MAX_NEW_KEYS_PER_DAY}
        THEN ${input.path}::text ELSE ${OVERFLOW_KEY}::text END AS path
      FROM existing, keys
    )
    INSERT INTO web_vital_daily (day, path, metric, samples, sum, p75_bucket)
    SELECT ${day}::date, path, ${input.metric}::web_vital_metric, 1, ${input.value}::double precision,
      jsonb_build_object(${idx}::text, 1)
    FROM target
    ON CONFLICT (day, path, metric) DO UPDATE SET
      samples = web_vital_daily.samples + 1,
      sum = web_vital_daily.sum + excluded.sum,
      p75_bucket = jsonb_set(
        web_vital_daily.p75_bucket,
        ARRAY[${idx}::text],
        to_jsonb(COALESCE((web_vital_daily.p75_bucket ->> ${idx}::text)::int, 0) + 1)
      )`;
}

export const MAX_ERROR_MESSAGE = 500;

/** `scheme://userinfo@` — userinfo carries URL credentials (user:password), never an email we keep. */
const URL_USERINFO_RE = /([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/@]*@/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
/** Session tokens, magic-link tokens, invite codes, API keys: 24+ chars of [A-Za-z0-9_-]. */
const TOKEN_RE = /[A-Za-z0-9_-]{24,}/g;

/** Replaces URL credentials with "[credentials]", emails with "[email]" and tokens with "[redacted]". */
export function redactSecrets(message: string): string {
  return message
    .replace(URL_USERINFO_RE, "$1[credentials]@")
    .replace(EMAIL_RE, "[email]")
    .replace(TOKEN_RE, "[redacted]");
}

/** Stores a server error. The message is redacted first, then cut to 500 chars (no fragment survives). */
export async function recordError(
  db: Db,
  input: { path: string; kind: string; message: string; digest?: string },
): Promise<void> {
  const message = redactSecrets(input.message).slice(0, MAX_ERROR_MESSAGE);
  await db.$client`
    INSERT INTO error_event (path, kind, message, digest)
    VALUES (${input.path.slice(0, MAX_PATH)}, ${input.kind.slice(0, 50)}, ${message},
      ${input.digest?.slice(0, 100) ?? null})`;
}

// ---------------------------------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------------------------------
export const ERROR_RETENTION_DAYS = 30;
export const AGGREGATE_RETENTION_MONTHS = 25;

/** Deletes errors older than 30 days and daily aggregates older than 25 months. */
export async function pruneMetrics(db: Db, now: Date): Promise<void> {
  const errorCutoff = new Date(now.getTime() - ERROR_RETENTION_DAYS * DAY_MS);
  const d = new Date(`${toDay(now)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - AGGREGATE_RETENTION_MONTHS);
  const dayCutoff = d.toISOString().slice(0, 10);
  await db.$client`DELETE FROM error_event WHERE at < ${errorCutoff.toISOString()}::timestamptz`;
  await db.$client`DELETE FROM page_view_daily WHERE day < ${dayCutoff}::date`;
  await db.$client`DELETE FROM web_vital_daily WHERE day < ${dayCutoff}::date`;
}

const PRUNED_KEY = "metrics_pruned_at";

/**
 * Runs pruneMetrics if the last run is more than 24 h ago. The check-and-claim is a single upsert, so
 * concurrent callers never prune twice. Returns whether this call pruned.
 */
export async function maybePruneMetrics(db: Db, now: Date): Promise<boolean> {
  const due = new Date(now.getTime() - DAY_MS);
  const claimed = await db.$client`
    INSERT INTO meta (key, value) VALUES (${PRUNED_KEY}, ${now.toISOString()})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value
    WHERE meta.value::timestamptz <= ${due.toISOString()}::timestamptz
    RETURNING key`;
  if (claimed.length === 0) return false;
  await pruneMetrics(db, now);
  return true;
}

// ---------------------------------------------------------------------------------------------------
// Reading (admin cockpit)
// ---------------------------------------------------------------------------------------------------
export type Overview = {
  users: { total: number; new7d: number; new30d: number };
  activeSessions: number;
  invites: { created30d: number; redeemed30d: number; expiredUnused30d: number };
  workspaces: { personal: number; groups: number };
};

export async function getOverview(db: Db): Promise<Overview> {
  const [r] = await db.$client<
    {
      users_total: number; users_7d: number; users_30d: number; sessions: number;
      inv_created: number; inv_redeemed: number; inv_expired: number; ws_personal: number; ws_groups: number;
    }[]
  >`
    SELECT
      (SELECT count(*)::int FROM "user") AS users_total,
      (SELECT count(*)::int FROM "user" WHERE created_at > now() - interval '7 days') AS users_7d,
      (SELECT count(*)::int FROM "user" WHERE created_at > now() - interval '30 days') AS users_30d,
      (SELECT count(*)::int FROM session WHERE expires_at > now()) AS sessions,
      (SELECT count(*)::int FROM invitation WHERE created_at > now() - interval '30 days') AS inv_created,
      (SELECT count(*)::int FROM invitation WHERE redeemed_at > now() - interval '30 days') AS inv_redeemed,
      (SELECT count(*)::int FROM invitation
        WHERE redeemed_at IS NULL AND expires_at <= now() AND expires_at > now() - interval '30 days') AS inv_expired,
      (SELECT count(*)::int FROM workspace WHERE kind = 'personal') AS ws_personal,
      (SELECT count(*)::int FROM workspace WHERE kind = 'group') AS ws_groups`;
  return {
    users: { total: r!.users_total, new7d: r!.users_7d, new30d: r!.users_30d },
    activeSessions: r!.sessions,
    invites: { created30d: r!.inv_created, redeemed30d: r!.inv_redeemed, expiredUnused30d: r!.inv_expired },
    workspaces: { personal: r!.ws_personal, groups: r!.ws_groups },
  };
}

export type AnalyticsRange = 7 | 30 | 90;
export type Analytics = {
  viewsPerDay: { day: string; views: number }[];
  topPaths: { path: string; views: number }[];
  topReferrers: { host: string; views: number }[];
  devices: Record<Device, number>;
};

export async function getAnalytics(db: Db, days: AnalyticsRange): Promise<Analytics> {
  const range = dayRange(days);
  const from = range[0]!;
  const sql = db.$client;
  const [perDay, paths, refs, devs] = await Promise.all([
    sql<{ day: string; views: number }[]>`
      SELECT day::text AS day, sum(views)::int AS views FROM page_view_daily
      WHERE day >= ${from}::date GROUP BY day`,
    sql<{ path: string; views: number }[]>`
      SELECT path, sum(views)::int AS views FROM page_view_daily
      WHERE day >= ${from}::date GROUP BY path ORDER BY views DESC, path LIMIT 20`,
    sql<{ host: string; views: number }[]>`
      SELECT referrer_host AS host, sum(views)::int AS views FROM page_view_daily
      WHERE day >= ${from}::date AND referrer_host <> '' GROUP BY referrer_host ORDER BY views DESC, host LIMIT 10`,
    sql<{ device: Device; views: number }[]>`
      SELECT device, sum(views)::int AS views FROM page_view_daily
      WHERE day >= ${from}::date GROUP BY device`,
  ]);
  const byDay = new Map(perDay.map((r) => [r.day, r.views]));
  const devices: Record<Device, number> = { desktop: 0, mobile: 0, tablet: 0 };
  for (const d of devs) devices[d.device] = d.views;
  return {
    viewsPerDay: range.map((day) => ({ day, views: byDay.get(day) ?? 0 })),
    topPaths: paths.map((r) => ({ path: r.path, views: r.views })),
    topReferrers: refs.map((r) => ({ host: r.host, views: r.views })),
    devices,
  };
}

export type ErrorRow = { id: string; at: Date; path: string; kind: string; message: string; digest: string | null };
export type Performance = {
  /** p75 per metric per day; null where no samples. */
  p75: ({ day: string } & Record<Metric, number | null>)[];
  /** p75 per metric over the whole range. */
  overall: Record<Metric, { p75: number | null; samples: number }>;
  slowestPaths: { path: string; p75: number; samples: number }[];
  errorsPerDay: { day: string; errors: number }[];
  recentErrors: ErrorRow[];
};

export async function getPerformance(db: Db, days: AnalyticsRange): Promise<Performance> {
  const range = dayRange(days);
  const from = range[0]!;
  const sql = db.$client;
  const [vitals, errorsPerDay, recent] = await Promise.all([
    sql<{ day: string; path: string; metric: Metric; samples: number; p75_bucket: Record<string, number> }[]>`
      SELECT day::text AS day, path, metric, samples, p75_bucket FROM web_vital_daily WHERE day >= ${from}::date`,
    sql<{ day: string; errors: number }[]>`
      SELECT (at AT TIME ZONE ${METRICS_TIME_ZONE})::date::text AS day, count(*)::int AS errors
      FROM error_event WHERE (at AT TIME ZONE ${METRICS_TIME_ZONE})::date >= ${from}::date GROUP BY 1`,
    sql<{ id: string; at: string; path: string; kind: string; message: string; digest: string | null }[]>`
      SELECT id, at, path, kind, message, digest FROM error_event ORDER BY at DESC LIMIT 50`,
  ]);

  const perDay = new Map<string, Record<string, number>>();
  const overall = new Map<Metric, { buckets: Record<string, number>; samples: number }>();
  const lcpByPath = new Map<string, { buckets: Record<string, number>; samples: number }>();
  for (const v of vitals) {
    const key = `${v.day}|${v.metric}`;
    const dayBuckets = perDay.get(key) ?? {};
    mergeBuckets(dayBuckets, v.p75_bucket);
    perDay.set(key, dayBuckets);
    const o = overall.get(v.metric) ?? { buckets: {}, samples: 0 };
    mergeBuckets(o.buckets, v.p75_bucket);
    o.samples += v.samples;
    overall.set(v.metric, o);
    if (v.metric === "LCP") {
      const p = lcpByPath.get(v.path) ?? { buckets: {}, samples: 0 };
      mergeBuckets(p.buckets, v.p75_bucket);
      p.samples += v.samples;
      lcpByPath.set(v.path, p);
    }
  }

  const errorsByDay = new Map(errorsPerDay.map((r) => [r.day, r.errors]));
  return {
    p75: range.map((day) => {
      const row = { day } as { day: string } & Record<Metric, number | null>;
      for (const m of METRICS) row[m] = p75FromBuckets(m, perDay.get(`${day}|${m}`) ?? {});
      return row;
    }),
    overall: Object.fromEntries(
      METRICS.map((m) => {
        const o = overall.get(m);
        return [m, { p75: o ? p75FromBuckets(m, o.buckets) : null, samples: o?.samples ?? 0 }];
      }),
    ) as Performance["overall"],
    slowestPaths: [...lcpByPath.entries()]
      .map(([path, p]) => ({ path, p75: p75FromBuckets("LCP", p.buckets) ?? 0, samples: p.samples }))
      .sort((a, b) => b.p75 - a.p75 || b.samples - a.samples)
      .slice(0, 10),
    errorsPerDay: range.map((day) => ({ day, errors: errorsByDay.get(day) ?? 0 })),
    recentErrors: recent.map((r) => ({ ...r, at: new Date(r.at) })),
  };
}

export type DbStats = {
  sizeBytes: number;
  tables: { name: string; rows: number }[];
  connections: number;
  version: string;
};

export async function getDbStats(db: Db): Promise<DbStats> {
  const sql = db.$client;
  const [[size], [conn], [ver], tables] = await Promise.all([
    sql<{ bytes: string }[]>`SELECT pg_database_size(current_database())::text AS bytes`,
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database()`,
    sql<{ server_version: string }[]>`SHOW server_version`,
    sql<{ name: string }[]>`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  ]);
  // Exact counts: the tables are small in Phase 1. Names come from the catalog and are quoted.
  const counts = await Promise.all(
    tables.map(async ({ name }) => {
      const [r] = await sql.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "public"."${name.replaceAll('"', '""')}"`);
      return { name, rows: r!.n };
    }),
  );
  return { sizeBytes: Number(size!.bytes), tables: counts, connections: conn!.n, version: ver!.server_version };
}
