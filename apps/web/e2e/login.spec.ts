import { createDb } from "@fend/db";
import { expect, test } from "@playwright/test";
import { countMailsAfter, magicLinkIn, mailText, waitForMail } from "./helpers";

test("magic-link login with mixed-case email", async ({ page }) => {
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

  await page.goto(link);
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText("anna@fend.test")).toBeVisible();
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
