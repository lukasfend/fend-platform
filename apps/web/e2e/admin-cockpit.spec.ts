import { createDb } from "@fend/db";
import { expect, test, type Page, type Request } from "@playwright/test";
import { loginAs } from "./helpers";

const E2E_DATABASE_URL = process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e";

// Playwright's default UA says "HeadlessChrome", which the beacon rightly treats as a bot.
const DESKTOP_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
test.use({ userAgent: DESKTOP_UA });

const ADMIN_PAGES = ["/admin", "/admin/nutzer", "/admin/analytics", "/admin/performance", "/admin/system"];

const isBeacon = (r: Request) => r.method() === "POST" && new URL(r.url()).pathname === "/api/v";
const isPageView = (path: string) => (r: Request) => {
  if (!isBeacon(r)) return false;
  const body = r.postData() ?? "";
  return body.includes('"t":"pv"') && body.includes(`"p":"${path}"`);
};

/** Opens `path` and waits until its page-view beacon has been answered. */
async function visitAndCount(page: Page, path: string): Promise<void> {
  const answered = page.waitForResponse((res) => isPageView(path)(res.request()));
  await page.goto(path);
  expect((await answered).status()).toBe(204);
}

/** Beacon requests sent by `page` while running `fn` and during `settleMs` after it. */
async function beaconsDuring(page: Page, fn: () => Promise<unknown>, settleMs = 2500): Promise<Request[]> {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (isBeacon(r)) seen.push(r);
  });
  await fn();
  await page.waitForTimeout(settleMs);
  return seen;
}

test("page views of a visitor show up in admin analytics", async ({ page, browser }) => {
  await loginAs(page, "anna@fend.test");
  await visitAndCount(page, "/de");
  await visitAndCount(page, "/de");

  const admin = await (await browser.newContext({ userAgent: DESKTOP_UA })).newPage();
  await loginAs(admin, "admin@fend.test");
  await admin.goto("/admin/analytics");
  await expect(admin.getByRole("heading", { name: "Analytics" })).toBeVisible();
  const row = admin.getByTestId("top-paths").getByRole("row").filter({ has: admin.getByRole("cell", { name: "/de", exact: true }) });
  const views = Number(await row.getByRole("cell").last().innerText());
  expect(views).toBeGreaterThanOrEqual(2);

  await admin.getByRole("link", { name: "90 Tage" }).click();
  await expect(admin).toHaveURL(/tage=90/);
  await expect(admin.getByTestId("top-paths").getByRole("cell", { name: "/de", exact: true })).toBeVisible();
});

test("admin system page shows memory and database figures", async ({ page }) => {
  await loginAs(page, "admin@fend.test");
  await page.goto("/admin/system");
  await expect(page.getByText("Arbeitsspeicher").first()).toBeVisible();
  await expect(page.getByText("Datenbank").first()).toBeVisible();
  await expect(page.getByText("Backups: Coolify, täglich 03:00")).toBeVisible();
});

test("admin overview and performance pages render", async ({ page }) => {
  await loginAs(page, "admin@fend.test");
  await page.goto("/admin");
  await expect(page.getByText("Nutzer gesamt")).toBeVisible();
  await expect(page.getByTestId("system-status")).toHaveText(/OK|Warnung/);
  await page.goto("/admin/performance");
  await expect(page.getByRole("heading", { name: "Performance" })).toBeVisible();
  await expect(page.getByText("Langsamste Seiten")).toBeVisible();
});

test("non-admins get 404 on every /admin page", async ({ page, browser }) => {
  const anonymous = await (await browser.newContext()).newPage();
  for (const path of ADMIN_PAGES) {
    expect((await anonymous.goto(path))?.status(), `anonymous ${path}`).toBe(404);
  }
  await loginAs(page, "anna@fend.test");
  for (const path of ADMIN_PAGES) {
    expect((await page.goto(path))?.status(), `anna ${path}`).toBe(404);
  }
});

test("@prod sends exactly one page view per visit, and none with Do Not Track or GPC", async ({ browser }) => {
  // Positive control: a normal browser does send the beacon (once, despite StrictMode in dev).
  const normal = await (await browser.newContext({ userAgent: DESKTOP_UA })).newPage();
  const sent = await beaconsDuring(normal, () => normal.goto("/de/anmelden"));
  expect(sent.filter(isPageView("/de/anmelden"))).toHaveLength(1);
  // Web Vitals: one sample per metric per navigation (dev StrictMode registers the observers twice).
  expect(sent.filter((r) => (r.postData() ?? "").includes('"m":"TTFB"'))).toHaveLength(1);

  for (const signal of ["doNotTrack", "globalPrivacyControl"] as const) {
    const ctx = await browser.newContext({ userAgent: DESKTOP_UA });
    await ctx.addInitScript((s) => {
      if (s === "doNotTrack") Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => "1" });
      else Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true });
    }, signal);
    const page = await ctx.newPage();
    const none = await beaconsDuring(page, () => page.goto("/de/anmelden"));
    expect(none, signal).toHaveLength(0);
  }
});

test("@prod beacon records same-origin page views and ignores cross-origin ones", async ({ request }) => {
  // Unique path so the row can only come from this test. normalisePath lowercases and keeps /de/*.
  const path = `/de/prod-smoke-${Date.now()}`;
  const userAgent = DESKTOP_UA;
  const send = (secFetchSite: string) =>
    request.post("/api/v", {
      headers: { "user-agent": userAgent, "sec-fetch-site": secFetchSite },
      data: { t: "pv", p: path },
    });

  // The endpoint always answers 204; only the same-origin request may reach the database.
  expect((await send("cross-site")).status()).toBe(204);
  expect((await send("same-origin")).status()).toBe(204);

  const db = createDb(E2E_DATABASE_URL, { max: 1 });
  try {
    const rows = await db.$client<{ views: number }[]>`
      SELECT views FROM page_view_daily WHERE path = ${path}`;
    expect([...rows].map((r) => r.views)).toEqual([1]);
  } finally {
    await db.$client.end();
  }
});
