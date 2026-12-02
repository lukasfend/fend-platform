import { createDb, findUserIdByEmail, hashInviteCode } from "@fend/db";
import { expect, test, type Page } from "@playwright/test";
import { magicLinkIn, mailText, openMagicLink, seededInvites, waitForMail } from "./helpers";

const E2E_DATABASE_URL = process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e";

/** Enters `email` on the invite page and returns the magic link from the mail. */
async function requestLinkOnInvitePage(page: Page, code: string, email: string): Promise<string> {
  await page.goto(`/de/einladung/${code}`);
  const since = new Date();
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();
  return magicLinkIn(await mailText((await waitForMail(email, since)).ID));
}

test("new user signs up with an invite; the invite is used afterwards", async ({ page }) => {
  const { open } = seededInvites();
  const email = `neu-${Date.now()}@fend.test`;
  await page.goto(`/de/einladung/${open}`);
  await expect(page.getByRole("heading", { name: "Du bist eingeladen" })).toBeVisible();

  const since = new Date();
  await page.getByLabel("E-Mail-Adresse").fill(`  ${email.toUpperCase()} `);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();

  // No invite cookie: the invite is bound to the email server-side.
  expect(await page.context().cookies()).toEqual([]);

  const link = magicLinkIn(await mailText((await waitForMail(email, since)).ID));
  await openMagicLink(page, link);
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText(email)).toBeVisible();
  expect((await page.context().cookies()).map((c) => c.name)).toEqual([expect.stringContaining("session_token")]);

  await page.goto(`/de/einladung/${open}`);
  await expect(page.getByText("Diese Einladung wurde schon verwendet.")).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toHaveCount(0);
});

test("unknown invite code", async ({ page }) => {
  await page.goto("/de/einladung/gibt-es-nicht");
  await expect(page.getByText("Diese Einladung existiert nicht.")).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toHaveCount(0);
});

test("expired invite code", async ({ page }) => {
  await page.goto(`/de/einladung/${seededInvites().expired}`);
  await expect(page.getByText("Diese Einladung ist abgelaufen.")).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toHaveCount(0);
});

test("cross-device: invite accepted in one browser, magic link opened in another creates the account", async ({
  browser,
}) => {
  const { crossDevice } = seededInvites();
  const email = `handy-${Date.now()}@fend.test`;
  const desktop = await browser.newContext();
  const link = await requestLinkOnInvitePage(await desktop.newPage(), crossDevice, email);
  await desktop.close();

  const phone = await browser.newContext(); // fresh browser: no cookies from the invite page
  const page = await phone.newPage();
  await openMagicLink(page, link);
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText(email)).toBeVisible();
  await page.goto(`/de/einladung/${crossDevice}`);
  await expect(page.getByText("Diese Einladung wurde schon verwendet.")).toBeVisible();
  await phone.close();
});

test("a link whose invite claim was taken over creates no account; the new claimant signs up", async ({ browser }) => {
  const { takeover } = seededInvites();
  const first = `erst-${Date.now()}@fend.test`;
  const second = `zweit-${Date.now()}@fend.test`;
  const a = await browser.newContext();
  const firstLink = await requestLinkOnInvitePage(await a.newPage(), takeover, first);

  // While the first claim is fresh, a second email is turned away.
  const b = await browser.newContext();
  const pageB = await b.newPage();
  await pageB.goto(`/de/einladung/${takeover}`);
  await pageB.getByLabel("E-Mail-Adresse").fill(second);
  await pageB.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(pageB.getByText("Diese Einladung wurde schon verwendet.")).toBeVisible();

  // After CLAIM_TTL the stale claim can be taken over.
  const db = createDb(E2E_DATABASE_URL, { max: 1 });
  try {
    await db.$client`
      UPDATE invitation SET claimed_at = now() - interval '31 minutes' WHERE code_hash = ${hashInviteCode(takeover)}`;
    const secondLink = await requestLinkOnInvitePage(pageB, takeover, second);

    const pageA = await a.newPage();
    const res = await openMagicLink(pageA, firstLink);
    expect(res?.status()).not.toBe(500);
    await expect(pageA).toHaveURL(/\/de\/anmelden\?error=SIGNUP_NOT_ALLOWED/);
    await expect(pageA.getByText("Für diese E-Mail-Adresse gibt es noch kein Konto.")).toBeVisible();
    expect((await a.cookies()).find((c) => c.name.includes("session_token"))).toBeUndefined();
    expect(await findUserIdByEmail(db, first)).toBeNull();

    await openMagicLink(pageB, secondLink);
    await expect(pageB).toHaveURL(/\/de\/konto$/);
    expect(await findUserIdByEmail(db, second)).not.toBeNull();
  } finally {
    await db.$client.end();
    await a.close();
    await b.close();
  }
});
