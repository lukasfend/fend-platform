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
