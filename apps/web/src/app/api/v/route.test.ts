import { randomBytes } from "node:crypto";
import { createDb, type Db } from "@fend/db";
import { runMigrations } from "@fend/db/migrate";
import { adminClient, urlFor } from "@fend/db/test";
import { OVERFLOW_KEY, toDay } from "@fend/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// A dedicated, freshly migrated database for this file (never the dev or e2e DB).
const dbName = `fend_web_t_${randomBytes(6).toString("hex")}`;
let db: Db;

vi.mock("@/lib/db", () => ({ getDb: () => db }));

const { POST } = await import("./route");

const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GOOGLEBOT_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

// Each test gets its own client IP, so the per-IP limit of one test never affects another.
let ipCounter = 0;
let ip = "";

/** A beacon as a browser sends it from our own page; `headers` overrides (null removes a header). */
function beacon(body: string, headers: Record<string, string | null> = {}): Request {
  const all: Record<string, string | null> = {
    "content-type": "text/plain;charset=UTF-8",
    "user-agent": DESKTOP_UA,
    "sec-fetch-site": "same-origin",
    origin: new URL(process.env.BETTER_AUTH_URL!).origin,
    "x-real-ip": ip,
    ...headers,
  };
  const h = new Headers();
  for (const [k, v] of Object.entries(all)) if (v !== null) h.set(k, v);
  return new Request("http://localhost:3000/api/v", { method: "POST", body, headers: h });
}

const PV = JSON.stringify({ t: "pv", p: "/de" });

async function pageViews() {
  return db.$client<{ path: string; referrer_host: string; device: string; views: number }[]>`
    SELECT path, referrer_host, device, views FROM page_view_daily ORDER BY path`;
}

beforeAll(async () => {
  const admin = adminClient();
  await admin.unsafe(`CREATE DATABASE "${dbName}"`);
  await admin.end();
  await runMigrations(urlFor(dbName));
  db = createDb(urlFor(dbName), { max: 2 });
}, 60_000);

afterAll(async () => {
  await db.$client.end();
  const admin = adminClient();
  await admin.unsafe(`DROP DATABASE "${dbName}" WITH (FORCE)`);
  await admin.end();
});

beforeEach(async () => {
  await db.$client`TRUNCATE page_view_daily, web_vital_daily`;
  ip = `198.51.100.${++ipCounter}`;
});

describe("POST /api/v", () => {
  it("records a valid page view and answers 204 without cookies", async () => {
    const res = await POST(beacon(JSON.stringify({ t: "pv", p: "/de/einladung/AbC123?x=1", r: "https://duckduckgo.com/?q=fend" })));
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await pageViews()).toEqual([
      { path: "/de/einladung/:code", referrer_host: "duckduckgo.com", device: "desktop", views: 1 },
    ]);
  });

  it("ignores a 2 KB body", async () => {
    const res = await POST(beacon(JSON.stringify({ t: "pv", p: "/de", r: `https://x.at/${"a".repeat(2048)}` })));
    expect(res.status).toBe(204);
    expect(await pageViews()).toEqual([]);
  });

  it("does not record bots", async () => {
    const res = await POST(beacon(PV, { "user-agent": GOOGLEBOT_UA }));
    expect(res.status).toBe(204);
    expect(await pageViews()).toEqual([]);
  });

  it("silently ignores invalid input", async () => {
    for (const body of ["not json", "null", "[]", JSON.stringify({ t: "pv", p: "https://evil/x" }), JSON.stringify({ t: "xx", p: "/de" })]) {
      const res = await POST(beacon(body));
      expect(res.status).toBe(204);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect(await pageViews()).toEqual([]);
  });

  it("blanks a referrer from our own host", async () => {
    await POST(beacon(JSON.stringify({ t: "pv", p: "/de", r: "http://localhost:3000/de/konto" })));
    expect((await pageViews())[0]).toMatchObject({ referrer_host: "" });
  });

  it("records a web vital and rejects nonsense values", async () => {
    await POST(beacon(JSON.stringify({ t: "wv", p: "/de", m: "LCP", v: 1234.5 })));
    await POST(beacon(JSON.stringify({ t: "wv", p: "/de", m: "LCP", v: -1 })));
    await POST(beacon(JSON.stringify({ t: "wv", p: "/de", m: "FCP", v: 100 })));
    await POST(beacon(JSON.stringify({ t: "wv", p: "/de", m: "INP", v: "200" })));
    const rows = await db.$client<{ metric: string; samples: number }[]>`SELECT metric, samples FROM web_vital_daily`;
    expect(rows).toEqual([{ metric: "LCP", samples: 1 }]);
  });

  it("records only same-origin requests", async () => {
    const ours = new URL(process.env.BETTER_AUTH_URL!).origin;
    const rejected: Record<string, string | null>[] = [
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "none" },
      { "sec-fetch-site": "cross-site", origin: ours }, // Sec-Fetch-Site wins when present
      { "sec-fetch-site": null, origin: "https://evil.example" },
      { "sec-fetch-site": null, origin: ours.replace(/:\d+$/, ":4000") }, // other port, other origin
      { "sec-fetch-site": null, origin: "null" },
      { "sec-fetch-site": null, origin: null },
    ];
    for (const headers of rejected) {
      const res = await POST(beacon(PV, headers));
      expect(res.status).toBe(204);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect(await pageViews()).toEqual([]);
    await POST(beacon(PV, { "sec-fetch-site": null, origin: ours })); // older browsers: Origin only
    await POST(beacon(PV));
    expect(await pageViews()).toEqual([{ path: "/de", referrer_host: "", device: "desktop", views: 2 }]);
  });

  it("honours Do Not Track and Global Privacy Control on the server", async () => {
    for (const headers of [{ dnt: "1" }, { "sec-gpc": "1" }] as Record<string, string>[]) {
      expect((await POST(beacon(PV, headers))).status).toBe(204);
    }
    await POST(beacon(JSON.stringify({ t: "wv", p: "/de", m: "LCP", v: 1000 }), { "sec-gpc": "1" }));
    expect(await pageViews()).toEqual([]);
    expect(await db.$client`SELECT 1 FROM web_vital_daily`).toHaveLength(0);
    await POST(beacon(PV, { dnt: "0" }));
    expect(await pageViews()).toHaveLength(1);
  });

  it("records at most 300 beacons per minute and client IP", async () => {
    for (let i = 0; i < 301; i++) expect((await POST(beacon(PV))).status).toBe(204);
    expect((await pageViews())[0]).toMatchObject({ views: 300 });
    await POST(beacon(PV, { "x-real-ip": "203.0.113.99" })); // another client has its own budget
    expect((await pageViews())[0]).toMatchObject({ views: 301 });
  });

  it("without X-Real-Ip: no limit in development, one shared bucket in production", async () => {
    for (let i = 0; i < 301; i++) await POST(beacon(PV, { "x-real-ip": null }));
    expect((await pageViews())[0]).toMatchObject({ views: 301 });
    vi.stubEnv("NODE_ENV", "production");
    try {
      for (let i = 0; i < 301; i++) await POST(beacon(PV, { "x-real-ip": null }));
    } finally {
      vi.unstubAllEnvs();
    }
    expect((await pageViews())[0]).toMatchObject({ views: 601 });
  });

  it("counts new keys beyond the 500-key cap under (andere)", async () => {
    const day = toDay(new Date());
    await db.$client`
      INSERT INTO page_view_daily (day, path, referrer_host, device, views)
      SELECT ${day}::date, '/de/p' || i, '', 'desktop', 1 FROM generate_series(1, 500) i`;
    await POST(beacon(JSON.stringify({ t: "pv", p: "/de/neu" })));
    await POST(beacon(JSON.stringify({ t: "pv", p: "/de/p1", r: "https://evil.example/" })));
    await POST(beacon(JSON.stringify({ t: "pv", p: "/de/p1" })));
    const rows = await db.$client<{ n: number; p1: number; overflow: number }[]>`
      SELECT count(*)::int AS n, sum(views) FILTER (WHERE path = '/de/p1')::int AS p1,
        sum(views) FILTER (WHERE path = ${OVERFLOW_KEY})::int AS overflow FROM page_view_daily`;
    expect([...rows]).toEqual([{ n: 501, p1: 2, overflow: 2 }]);
  });
});
