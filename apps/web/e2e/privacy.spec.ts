import { expect, test, type ConsoleMessage, type Page, type Request } from "@playwright/test";
import { loginAs } from "./helpers";

// Production policy (lib/csp.ts). `next dev` may append dev-only sources after form-action; nothing else differs.
const CSP_RE =
  /^default-src 'self'; script-src 'self' 'nonce-([A-Za-z0-9+/=]+)' 'strict-dynamic'(?: '[a-z-]+')*; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'(?: [^;]+)?; frame-ancestors 'none'; base-uri 'self'; form-action 'self'$/;

const STATIC_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

const SESSION_COOKIE = /^(__Secure-)?better-auth\.session_token$/;

/** Every request the page makes and every CSP violation or page error it reports. */
function watch(page: Page) {
  const requests: Request[] = [];
  const violations: string[] = [];
  page.on("request", (r) => requests.push(r));
  page.on("console", (m: ConsoleMessage) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(m.text())) violations.push(m.text());
  });
  page.on("pageerror", (e) => violations.push(`pageerror: ${e.message}`));
  return { requests, violations };
}

/** Clicks the theme toggle until <html> is dark: proves React hydrated and next-themes ran under the CSP. */
async function expectHydrated(page: Page): Promise<void> {
  const html = page.locator("html");
  const toggle = page.getByRole("button", { name: /^Farbmodus:/ });
  await expect(async () => {
    if (!/\bdark\b/.test((await html.getAttribute("class")) ?? "")) await toggle.click();
    await expect(html).toHaveClass(/\bdark\b/, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
}

for (const path of ["/de", "/de/anmelden", "/de/impressum", "/api/health"]) {
  test(`@prod security headers on ${path}`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers["content-security-policy"]).toMatch(CSP_RE);
    for (const [name, value] of Object.entries(STATIC_HEADERS)) expect(headers[name], name).toBe(value);
  });
}

test("@prod each response gets a fresh nonce, and every server-rendered script carries it", async ({ request }) => {
  const a = await request.get("/de");
  const b = await request.get("/de");
  const nonce = a.headers()["content-security-policy"]!.match(CSP_RE)?.[1];
  expect(nonce).toBeTruthy();
  expect(b.headers()["content-security-policy"]!.match(CSP_RE)?.[1]).not.toBe(nonce);

  // Scripts that Next adds later in the browser are trusted through 'strict-dynamic'; the HTML's own must match.
  const tags = (await a.text()).match(/<script\b[^>]*>/g) ?? [];
  expect(tags.length).toBeGreaterThan(0);
  expect(tags.filter((t) => !t.includes(`nonce="${nonce}"`))).toEqual([]);
});

test("@prod redirects carry the CSP too", async ({ request }) => {
  for (const path of ["/", "/konto", "/en/konto"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBeGreaterThanOrEqual(300);
    expect(res.status(), path).toBeLessThan(400);
    expect(res.headers()["content-security-policy"], path).toMatch(CSP_RE);
  }
});

test("@prod public pages make no third-party requests, no CSP violations, and hydrate", async ({ page }) => {
  const { requests, violations } = watch(page);
  for (const path of ["/de", "/de/anmelden", "/de/impressum", "/de/datenschutz", "/de/nutzungsbedingungen"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expectHydrated(page);
  }
  // Host of the app under test (localhost:3100 in dev, localhost:3443 in the prod smoke run).
  const appHost = new URL(page.url()).host;
  const foreign = requests
    .map((r) => new URL(r.url()))
    .filter((u) => u.protocol === "http:" || u.protocol === "https:")
    .filter((u) => u.host !== appHost)
    .map((u) => u.href);
  expect(foreign).toEqual([]);
  expect(violations).toEqual([]);
});

test("@prod logged-in pages and admin make no third-party requests, and only the session cookie exists", async ({
  page,
  context,
}) => {
  const { requests, violations } = watch(page);
  await loginAs(page, "admin@fend.test");
  for (const path of ["/de", "/de/konto", "/admin", "/admin/analytics", "/admin/performance"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    expect(res?.headers()["content-security-policy"], path).toMatch(CSP_RE);
    await page.waitForLoadState("networkidle");
  }
  await expectHydrated(page);
  const appHost = new URL(page.url()).host;
  const foreign = requests
    .map((r) => new URL(r.url()))
    .filter((u) => u.protocol === "http:" || u.protocol === "https:")
    .filter((u) => u.host !== appHost)
    .map((u) => u.href);
  expect(foreign).toEqual([]);
  expect(violations).toEqual([]);

  const cookies = await context.cookies();
  expect(cookies).toHaveLength(1);
  expect(cookies[0]!.name).toMatch(SESSION_COOKIE);
  // Production (https) must use the __Secure- prefix and the Secure flag.
  if (new URL(page.url()).protocol === "https:") {
    expect(cookies[0]!.secure).toBe(true);
    expect(cookies[0]!.name.startsWith("__Secure-")).toBe(true);
  }
});

test("footer links to the legal pages from every public page", async ({ page }) => {
  for (const path of ["/de", "/de/anmelden"]) {
    await page.goto(path);
    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "Impressum" })).toHaveAttribute("href", "/de/impressum");
    await expect(footer.getByRole("link", { name: "Datenschutz" })).toHaveAttribute("href", "/de/datenschutz");
    await expect(footer.getByRole("link", { name: "Nutzungsbedingungen" })).toHaveAttribute(
      "href",
      "/de/nutzungsbedingungen",
    );
  }
  await page.goto("/de");
  await page.locator("footer").getByRole("link", { name: "Nutzungsbedingungen" }).click();
  await expect(page).toHaveURL(/\/de\/nutzungsbedingungen$/);
});

test("legal pages render their Markdown", async ({ page }) => {
  for (const [path, title] of [
    ["/de/impressum", "Impressum"],
    ["/de/datenschutz", "Datenschutz"],
    ["/de/nutzungsbedingungen", "Nutzungsbedingungen"],
  ] as const) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("Platzhalter – Text folgt").first()).toBeVisible();
  }

  await page.goto("/de/nutzungsbedingungen");
  await expect(page.getByRole("heading", { name: "Keine Patientendaten" })).toBeVisible();
  await expect(page.getByText("Das Eintragen von Patientendaten ist nicht erlaubt.")).toBeVisible();

  await page.goto("/de/datenschutz");
  const main = page.locator("main");
  await expect(main).toContainText("ohne Cookies");
  await expect(main).toContainText("Do Not Track");
  await expect(main).toContainText("Global Privacy Control");
  await expect(main).toContainText("30 Tage");
  await expect(main).toContainText("25 Monate");
  await expect(main).toContainText("better-auth.session_token");
});

test("@prod unknown /de route answers a German 404 page", async ({ page }) => {
  const res = await page.goto("/de/gibt-es-nicht/wirklich");
  expect(res?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
  await page.getByRole("link", { name: "Zur Startseite" }).click();
  await expect(page).toHaveURL(/\/de$/);
});

test("@prod malformed percent-encoding answers 400 instead of 500", async ({ request }) => {
  // src/proxy.ts: next-intl threw a URIError (→ 500) on /%ZZ before this guard existed.
  const res = await request.get("/%ZZ", { maxRedirects: 0 });
  expect(res.status()).toBe(400);
});

test("a dotted /de path still goes through the proxy and carries the CSP", async ({ request }) => {
  const res = await request.get("/de/x.y", { maxRedirects: 0 });
  expect(res.status()).toBe(404);
  expect(res.headers()["content-security-policy"]).toMatch(CSP_RE);
});

test("robots.txt is served directly without a locale redirect", async ({ request }) => {
  const res = await request.get("/robots.txt", { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()["location"]).toBeUndefined();
});

test("@prod the German /de 404 renders without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const res = await page.goto("/de/gibt-es-nicht");
  expect(res?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
  await context.close();
});
