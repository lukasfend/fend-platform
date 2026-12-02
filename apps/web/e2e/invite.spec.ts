import { expect, test } from "@playwright/test";
import { magicLinkIn, mailText, seededInvites, waitForMail } from "./helpers";

test("new user signs up with an invite; the invite is used afterwards", async ({ page }) => {
  const { open } = seededInvites();
  const email = `neu-${Date.now()}@fend.test`;
  await page.goto(`/de/einladung/${open}`);
  await expect(page.getByRole("heading", { name: "Du bist eingeladen" })).toBeVisible();

  const since = new Date();
  await page.getByLabel("E-Mail-Adresse").fill(`  ${email.toUpperCase()} `);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();

  const cookie = (await page.context().cookies()).find((c) => c.name === "fend_invite");
  expect(cookie).toMatchObject({ value: open, httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
  expect(cookie!.expires - Date.now() / 1000).toBeLessThanOrEqual(3600);

  const link = magicLinkIn(await mailText((await waitForMail(email, since)).ID));
  await page.goto(link);
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText(email)).toBeVisible();
  expect((await page.context().cookies()).find((c) => c.name === "fend_invite")).toBeUndefined();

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

test("magic link opened without the invite cookie creates no account", async ({ page }) => {
  const { cookieLost } = seededInvites();
  const email = `ohne-cookie-${Date.now()}@fend.test`;
  await page.goto(`/de/einladung/${cookieLost}`);
  const since = new Date();
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();
  const link = magicLinkIn(await mailText((await waitForMail(email, since)).ID));

  await page.context().clearCookies();
  const res = await page.goto(link);
  expect(res?.status()).not.toBe(500);
  await expect(page).toHaveURL(/\/de\/anmelden\?error=SIGNUP_NOT_ALLOWED/);
  await expect(page.getByText("Für diese E-Mail-Adresse gibt es noch kein Konto.")).toBeVisible();
  expect((await page.context().cookies()).find((c) => c.name.includes("session_token"))).toBeUndefined();

  // The invite was not claimed, so it still works.
  await page.goto(`/de/einladung/${cookieLost}`);
  await expect(page.getByLabel("E-Mail-Adresse")).toBeVisible();
});
