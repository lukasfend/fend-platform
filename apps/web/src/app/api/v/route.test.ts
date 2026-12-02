import { randomBytes } from "node:crypto";
import { createDb, type Db } from "@fend/db";
import { runMigrations } from "@fend/db/migrate";
import { adminClient, urlFor } from "@fend/db/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// A dedicated, freshly migrated database for this file (never the dev or e2e DB).
const dbName = `fend_web_t_${randomBytes(6).toString("hex")}`;
let db: Db;

vi.mock("@/lib/db", () => ({ getDb: () => db }));

const { POST } = await import("./route");

const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GOOGLEBOT_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

function beacon(body: string, ua = DESKTOP_UA): Request {
  return new Request("http://localhost:3000/api/v", {
    method: "POST",
    body,
    headers: { "content-type": "text/plain;charset=UTF-8", "user-agent": ua },
  });
}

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
    const res = await POST(beacon(JSON.stringify({ t: "pv", p: "/de" }), GOOGLEBOT_UA));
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
});
