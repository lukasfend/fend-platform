import { describe, expect, it } from "vitest";
import { withTestDb } from "../test/setup";
import { createInvite } from "./invites";
import {
  deviceFromUserAgent,
  getAnalytics,
  getDbStats,
  getOverview,
  getPerformance,
  maybePruneMetrics,
  normalisePath,
  p75FromBuckets,
  pruneMetrics,
  recordError,
  redactSecrets,
  MAX_NEW_KEYS_PER_DAY,
  OVERFLOW_KEY,
  recordPageView,
  recordWebVital,
  toDay,
} from "./metrics";
import { seedUser } from "./seed";
import { createGroup } from "./workspaces";

const DAY = 24 * 60 * 60 * 1000;

describe("normalisePath", () => {
  it("strips query and hash and replaces invite codes", () => {
    expect(normalisePath("/de/einladung/AbC123?x=1")).toBe("/de/einladung/:code");
    expect(normalisePath("/de/Konto#top")).toBe("/de/konto");
    expect(normalisePath("/de")).toBe("/de");
    expect(normalisePath("/de/")).toBe("/de");
  });

  it("replaces UUIDs", () => {
    expect(normalisePath("/de/konto/gruppen/3f2b8c1e-1d2a-4b5c-9e8f-0123456789ab")).toBe("/de/konto/gruppen/:id");
  });

  it("rejects anything that is not a /de path", () => {
    expect(normalisePath("https://evil/x")).toBeNull();
    expect(normalisePath("//evil/de")).toBeNull();
    expect(normalisePath("/admin")).toBeNull();
    expect(normalisePath("/deutsch")).toBeNull();
    expect(normalisePath("/de/" + "a".repeat(300))).toBeNull();
    expect(normalisePath("/de/<script>")).toBeNull();
  });
});

describe("deviceFromUserAgent", () => {
  it("classifies phones, tablets, desktops and bots", () => {
    expect(
      deviceFromUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("mobile");
    expect(deviceFromUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe("bot");
    expect(
      deviceFromUserAgent("Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"),
    ).toBe("tablet");
    expect(
      deviceFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    ).toBe("desktop");
    expect(deviceFromUserAgent("")).toBe("bot");
  });
});

describe("p75FromBuckets", () => {
  it("interpolates the 75th percentile inside the bucket that holds it", () => {
    // LCP edges start 0, 500, 1000, 1500, 2000, 2500 …; 4 samples per bucket in the first 4 buckets.
    // 16 samples → rank 12 falls at the end of bucket 2 (1000–1500).
    expect(p75FromBuckets("LCP", { "0": 4, "1": 4, "2": 4, "3": 4 })).toBe(1500);
    expect(p75FromBuckets("LCP", { "4": 1 })).toBeCloseTo(2375);
    expect(p75FromBuckets("LCP", {})).toBeNull();
  });
});

describe("metrics recording", () => {
  it("counts two page views for the same key as views = 2", () =>
    withTestDb(async (db) => {
      const day = new Date("2026-12-01T10:00:00Z");
      await recordPageView(db, { path: "/de", referrerHost: "", device: "desktop", day });
      await recordPageView(db, { path: "/de", referrerHost: "", device: "desktop", day });
      await recordPageView(db, { path: "/de", referrerHost: "", device: "mobile", day });
      const rows = await db.$client<{ device: string; views: number }[]>`
        SELECT device, views FROM page_view_daily WHERE path = '/de' ORDER BY device`;
      expect(rows).toEqual([
        { device: "desktop", views: 2 },
        { device: "mobile", views: 1 },
      ]);
    }));

  it("caps new (path, referrer_host) keys per day under an overflow key; existing keys still count", () =>
    withTestDb(async (db) => {
      const at = new Date("2026-12-01T10:00:00Z");
      const day = toDay(at);
      await db.$client`
        INSERT INTO page_view_daily (day, path, referrer_host, device, views)
        SELECT ${day}::date, '/de/p' || i, '', 'desktop', 1 FROM generate_series(1, ${MAX_NEW_KEYS_PER_DAY}::int) i`;
      await recordPageView(db, { path: "/de/new", referrerHost: "", device: "desktop", day: at });
      await recordPageView(db, { path: "/de/p1", referrerHost: "evil.example", device: "desktop", day: at });
      await recordPageView(db, { path: "/de/p1", referrerHost: "", device: "desktop", day: at });
      await recordPageView(db, { path: "/de/p1", referrerHost: "", device: "mobile", day: at });
      await recordPageView(db, { path: "/de/new", referrerHost: "", device: "desktop", day: new Date("2026-12-02T10:00:00Z") });
      const rows = await db.$client<{ day: string; path: string; referrer_host: string; device: string; views: number }[]>`
        SELECT day::text, path, referrer_host, device, views FROM page_view_daily
        WHERE path IN ('/de/new', '/de/p1', ${OVERFLOW_KEY}) ORDER BY day, path, device`;
      expect([...rows]).toEqual([
        { day: "2026-12-01", path: OVERFLOW_KEY, referrer_host: OVERFLOW_KEY, device: "desktop", views: 2 },
        { day: "2026-12-01", path: "/de/p1", referrer_host: "", device: "desktop", views: 2 },
        { day: "2026-12-01", path: "/de/p1", referrer_host: "", device: "mobile", views: 1 },
        { day: "2026-12-02", path: "/de/new", referrer_host: "", device: "desktop", views: 1 },
      ]);
    }));

  it("caps new web-vital paths per day under an overflow path; existing paths still count", () =>
    withTestDb(async (db) => {
      const at = new Date("2026-12-01T10:00:00Z");
      const day = toDay(at);
      await db.$client`
        INSERT INTO web_vital_daily (day, path, metric, samples, sum, p75_bucket)
        SELECT ${day}::date, '/de/p' || i, 'LCP', 1, 100, '{"0":1}'::jsonb FROM generate_series(1, ${MAX_NEW_KEYS_PER_DAY}::int) i`;
      await recordWebVital(db, { path: "/de/new", metric: "LCP", value: 100, day: at });
      await recordWebVital(db, { path: "/de/p1", metric: "LCP", value: 100, day: at });
      await recordWebVital(db, { path: "/de/p1", metric: "INP", value: 100, day: at });
      const rows = await db.$client<{ path: string; metric: string; samples: number }[]>`
        SELECT path, metric::text, samples FROM web_vital_daily
        WHERE path IN ('/de/new', '/de/p1', ${OVERFLOW_KEY}) ORDER BY path, metric`;
      expect([...rows]).toEqual([
        { path: OVERFLOW_KEY, metric: "LCP", samples: 1 },
        { path: "/de/p1", metric: "INP", samples: 1 },
        { path: "/de/p1", metric: "LCP", samples: 2 },
      ]);
    }));

  it("aggregates web vitals into histogram buckets", () =>
    withTestDb(async (db) => {
      await recordWebVital(db, { path: "/de", metric: "LCP", value: 1200 });
      await recordWebVital(db, { path: "/de", metric: "LCP", value: 1300 });
      await recordWebVital(db, { path: "/de", metric: "LCP", value: 3100 });
      const [row] = await db.$client<{ samples: number; sum: number; p75_bucket: Record<string, number> }[]>`
        SELECT samples, sum, p75_bucket FROM web_vital_daily WHERE path = '/de' AND metric = 'LCP'`;
      expect(row).toMatchObject({ samples: 3, sum: 5600, p75_bucket: { "2": 2, "6": 1 } });
      const perf = await getPerformance(db, 7);
      expect(perf.slowestPaths[0]).toMatchObject({ path: "/de", samples: 3 });
      expect(perf.p75.find((d) => d.day === toDay(new Date()))?.LCP).toBeGreaterThan(1000);
    }));

  it("truncates error messages to 500 chars", () =>
    withTestDb(async (db) => {
      // Spaces keep the input from looking like a token (those are redacted, see below).
      await recordError(db, { path: "/de", kind: "render", message: "x ".repeat(450), digest: "123" });
      const perf = await getPerformance(db, 7);
      expect(perf.recentErrors).toHaveLength(1);
      expect(perf.recentErrors[0]!.message).toHaveLength(500);
      expect(perf.recentErrors[0]!.at).toBeInstanceOf(Date);
    }));

  it("redacts email addresses and long token-like strings before storing", () =>
    withTestDb(async (db) => {
      const token = "aB3_dE6-gH9iJ2kL5mN8oP1qR4sT7uV0";
      await recordError(db, {
        path: "/de",
        kind: "render",
        message: `User Anna.Muster+x@Example.at failed: token=${token} (id short_123, ok)`,
      });
      const [row] = await db.$client<{ message: string }[]>`SELECT message FROM error_event`;
      expect(row!.message).toBe("User [email] failed: token=[redacted] (id short_123, ok)");
      expect(row!.message).not.toContain("Example.at");
      expect(row!.message).not.toContain(token.slice(0, 10));
    }));

  it("redacts credentials in URLs, keeping scheme, host and path", () => {
    expect(redactSecrets("connect failed: postgres://fend:s3cret@db:5432/fend")).toBe(
      "connect failed: postgres://[credentials]@db:5432/fend",
    );
    expect(redactSecrets("https://user:pa%40ss@example.com/x")).toBe("https://[credentials]@example.com/x");
    expect(redactSecrets("redis://:onlypass@cache:6379")).toBe("redis://[credentials]@cache:6379");
  });

  it("redacts before truncating, so no token fragment survives the 500-char cut", () =>
    withTestDb(async (db) => {
      const message = `${"a ".repeat(245)}${"Z".repeat(40)}`;
      await recordError(db, { path: "/de", kind: "render", message });
      const [row] = await db.$client<{ message: string }[]>`SELECT message FROM error_event`;
      expect(row!.message.endsWith("[redacted]")).toBe(true);
      expect(row!.message).not.toContain("ZZ");
    }));

  it("pruneMetrics deletes a 31-day-old error and keeps a 29-day-old one", () =>
    withTestDb(async (db) => {
      const now = new Date();
      await recordError(db, { path: "/de/a", kind: "render", message: "old" });
      await recordError(db, { path: "/de/b", kind: "render", message: "recent" });
      await db.$client`UPDATE error_event SET at = ${new Date(now.getTime() - 31 * DAY).toISOString()}::timestamptz WHERE message = 'old'`;
      await db.$client`UPDATE error_event SET at = ${new Date(now.getTime() - 29 * DAY).toISOString()}::timestamptz WHERE message = 'recent'`;
      await recordPageView(db, { path: "/de", referrerHost: "", device: "desktop", day: new Date(now.getTime() - 800 * DAY) });
      await recordPageView(db, { path: "/de", referrerHost: "", device: "desktop", day: new Date(now.getTime() - 700 * DAY) });
      await pruneMetrics(db, now);
      const errors = await db.$client<{ message: string }[]>`SELECT message FROM error_event`;
      expect(errors.map((e) => e.message)).toEqual(["recent"]);
      const [count] = await db.$client<{ n: number }[]>`SELECT count(*)::int AS n FROM page_view_daily`;
      expect(count!.n).toBe(1);
    }));

  it("maybePruneMetrics runs at most once per 24 hours", () =>
    withTestDb(async (db) => {
      const now = new Date();
      expect(await maybePruneMetrics(db, now)).toBe(true);
      expect(await maybePruneMetrics(db, new Date(now.getTime() + 60_000))).toBe(false);
      expect(await maybePruneMetrics(db, new Date(now.getTime() + DAY + 60_000))).toBe(true);
    }));
});

describe("admin overview and analytics", () => {
  it("getOverview counts seeded users, invites and workspaces", () =>
    withTestDb(async (db) => {
      const admin = await seedUser(db, { email: "admin@x.at", role: "admin" });
      const anna = await seedUser(db, { email: "anna@x.at" });
      await db.$client`UPDATE "user" SET created_at = now() - interval '20 days' WHERE id = ${anna.id}`;
      await createInvite(db, admin.id);
      await createInvite(db, admin.id);
      await db.$client`UPDATE invitation SET expires_at = now() - interval '1 day'
        WHERE id = (SELECT id FROM invitation LIMIT 1)`;
      await createGroup(db, anna.id, "Station 3");
      await db.$client`INSERT INTO session (id, token, expires_at, user_id)
        VALUES ('s1', 't1', now() + interval '1 day', ${anna.id}), ('s2', 't2', now() - interval '1 day', ${anna.id})`;

      const o = await getOverview(db);
      expect(o.users).toEqual({ total: 2, new7d: 1, new30d: 2 });
      expect(o.activeSessions).toBe(1);
      expect(o.invites).toEqual({ created30d: 2, redeemed30d: 0, expiredUnused30d: 1 });
      expect(o.workspaces).toEqual({ personal: 2, groups: 1 });
    }));

  it("getAnalytics returns views per day, top paths, referrers and devices", () =>
    withTestDb(async (db) => {
      const today = new Date();
      await recordPageView(db, { path: "/de", referrerHost: "duckduckgo.com", device: "desktop" });
      await recordPageView(db, { path: "/de", referrerHost: "", device: "mobile" });
      await recordPageView(db, { path: "/de/konto", referrerHost: "", device: "desktop", day: new Date(today.getTime() - 2 * DAY) });
      await recordPageView(db, { path: "/de/alt", referrerHost: "", device: "desktop", day: new Date(today.getTime() - 10 * DAY) });
      const a = await getAnalytics(db, 7);
      expect(a.viewsPerDay).toHaveLength(7);
      expect(a.viewsPerDay.at(-1)).toEqual({ day: toDay(today), views: 2 });
      expect(a.viewsPerDay.reduce((s, d) => s + d.views, 0)).toBe(3);
      expect(a.topPaths).toEqual([
        { path: "/de", views: 2 },
        { path: "/de/konto", views: 1 },
      ]);
      expect(a.topReferrers).toEqual([{ host: "duckduckgo.com", views: 1 }]);
      expect(a.devices).toEqual({ desktop: 2, mobile: 1, tablet: 0 });
    }));
});

describe("getDbStats", () => {
  it("reports size, row counts, connections and version", () =>
    withTestDb(async (db) => {
      await seedUser(db, { email: "anna@x.at" });
      const s = await getDbStats(db);
      expect(s.sizeBytes).toBeGreaterThan(0);
      expect(s.connections).toBeGreaterThan(0);
      expect(s.version).toMatch(/^\d+/);
      expect(s.tables.find((t) => t.name === "user")?.rows).toBe(1);
      expect(s.tables.map((t) => t.name)).toContain("page_view_daily");
    }));
});
