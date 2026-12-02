import { createDb } from "@fend/db";
import { expect, test } from "@playwright/test";
import { countMailsAfter, loginAs, magicLinkIn, mailIdsTo, mailText, openMagicLink, waitForMail } from "./helpers";

test("@prod magic-link login with mixed-case email", async ({ page }) => {
  const since = new Date();
  await page.goto("/de/anmelden");
  await page.getByLabel("E-Mail-Adresse").fill("  Anna@Fend.test ");
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();

  const summary = await waitForMail("anna@fend.test", since);
  expect(summary.Subject).toBe("Dein Login-Link für Fend");
  const text = await mailText(summary.ID);
  expect(text).toContain("Der Link ist 15 Minuten gültig.");

  const link = magicLinkIn(text);
  const token = new URL(link).searchParams.get("token")!;
  const db = createDb(process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e", { max: 1 });
  try {
    // storeToken "hashed": the DB holds only a digest of the token, never the token itself.
    const rows = await db.$client`SELECT 1 FROM verification WHERE identifier LIKE ${"%" + token + "%"}`;
    expect(rows).toHaveLength(0);
  } finally {
    await db.$client.end();
  }

  await openMagicLink(page, link);
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText("anna@fend.test")).toBeVisible();
});

test("link scanners: a plain GET of the mailed link neither logs in nor uses up the token", async ({ page, request }) => {
  const since = new Date();
  const earlier = await mailIdsTo("anna@fend.test");
  const res = await request.post("/api/auth/sign-in/magic-link", {
    data: { email: "anna@fend.test", callbackURL: "/de/konto", errorCallbackURL: "/de/anmelden" },
  });
  expect(res.status()).toBe(200);
  const link = magicLinkIn(await mailText((await waitForMail("anna@fend.test", since, earlier)).ID));
  expect(new URL(link).pathname).toBe("/de/anmelden/bestaetigen");

  // What Safe Links & co. do: fetch the URL (twice), follow redirects, keep cookies.
  for (let i = 0; i < 2; i++) {
    const scan = await request.get(link);
    expect(scan.status()).toBe(200);
    expect(scan.headers()["set-cookie"] ?? "").not.toContain("session_token");
    const html = await scan.text();
    expect(html).toContain("Jetzt anmelden");
    expect(html).not.toMatch(/href="[^"]*magic-link\/verify/); // nothing a crawler could follow
  }
  expect((await request.storageState()).cookies.find((c) => c.name.includes("session_token"))).toBeUndefined();

  // The person clicks the button: the token still works.
  await page.goto(link);
  await expect(page).toHaveURL(link); // the confirm page does not redirect on its own
  expect((await page.context().cookies()).find((c) => c.name.includes("session_token"))).toBeUndefined();
  await page.getByRole("button", { name: "Jetzt anmelden" }).click();
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText("anna@fend.test")).toBeVisible();
});

test("konto repairs a missing personal workspace", async ({ page }) => {
  const email = "anna@fend.test";
  const db = createDb(process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e", { max: 1 });
  try {
    const [{ id }] = await db.$client<{ id: string }[]>`SELECT id FROM "user" WHERE email = ${email}`;
    const personal = () => db.$client`
      SELECT w.id FROM workspace w JOIN membership m ON m.workspace_id = w.id
      WHERE m.user_id = ${id} AND w.kind = 'personal' AND m.role = 'owner'`;
    await db.$client`
      DELETE FROM workspace WHERE id IN (SELECT workspace_id FROM membership WHERE user_id = ${id})`;
    expect(await personal()).toHaveLength(0);

    const since = new Date();
    const earlier = await mailIdsTo(email);
    await page.goto("/de/anmelden");
    await page.getByLabel("E-Mail-Adresse").fill(email);
    await page.getByRole("button", { name: "Login-Link senden" }).click();
    await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();
    await openMagicLink(page, magicLinkIn(await mailText((await waitForMail(email, since, earlier)).ID)));
    await expect(page).toHaveURL(/\/de\/konto$/);
    await expect(page.getByText(email)).toBeVisible();
    expect(await personal()).toHaveLength(1);
  } finally {
    await db.$client.end();
  }
});

test("konto redirects to anmelden without a session", async ({ page }) => {
  await page.goto("/de/konto");
  await expect(page).toHaveURL(/\/de\/anmelden$/);
});

test("unknown email without invite: same confirmation, but no mail is sent", async ({ page }) => {
  const since = new Date();
  const email = `unbekannt-${Date.now()}@fend.test`;
  await page.goto("/de/anmelden");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();
  expect(await countMailsAfter(email, since)).toBe(0);
});

test("a session token taken from the DB (e.g. a leaked backup) is no valid cookie without the signature", async ({ browser }) => {
  // Better Auth stores session tokens in plain text but signs the cookie with BETTER_AUTH_SECRET.
  // This guards that property (e.g. against adding the bearer plugin, which accepts raw tokens).
  const victim = await browser.newContext();
  const attacker = await browser.newContext();
  try {
    const page = await victim.newPage();
    await loginAs(page, "anna@fend.test");
    await expect(page).toHaveURL(/\/de\/konto$/);
    const cookie = (await victim.cookies()).find((c) => c.name.includes("session_token"))!;
    const rawToken = decodeURIComponent(cookie.value).split(".")[0]!;
    await attacker.addCookies([{ ...cookie, value: rawToken }]);
    const probe = await attacker.newPage();
    await probe.goto("/de/konto");
    await expect(probe).toHaveURL(/\/de\/anmelden/);
  } finally {
    await victim.close();
    await attacker.close();
  }
});

test("the session row stores neither IP address nor user agent", async ({ browser }) => {
  // x-real-ip is the header the app trusts for the client IP (Traefik sets it in production).
  const context = await browser.newContext({ extraHTTPHeaders: { "x-real-ip": "203.0.113.7" } });
  const page = await context.newPage();
  const db = createDb(process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e", { max: 1 });
  try {
    await loginAs(page, "anna@fend.test");
    await expect(page).toHaveURL(/\/de\/konto$/);
    const cookie = (await context.cookies()).find((c) => c.name.includes("session_token"));
    expect(cookie).toBeDefined();
    const token = decodeURIComponent(cookie!.value).split(".")[0]!;
    const rows = await db.$client<{ ip_address: string | null; user_agent: string | null }[]>`
      SELECT ip_address, user_agent FROM session WHERE token = ${token}`;
    expect([...rows]).toEqual([{ ip_address: null, user_agent: null }]);
  } finally {
    await db.$client.end();
    await context.close();
  }
});
