import { expect, test } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_API ?? "http://localhost:8025/api/v1";

type Summary = { ID: string; Created: string; To: { Address: string }[]; Subject: string };

async function waitForMail(to: string, since: Date): Promise<{ ID: string; Subject: string }> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT}/messages`);
    const { messages } = (await res.json()) as { messages: Summary[] };
    const hit = messages.find(
      (m) => m.To.some((t) => t.Address === to) && new Date(m.Created).getTime() >= since.getTime() - 1000,
    );
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no mail for ${to}`);
}

test("magic-link login with mixed-case email", async ({ page }) => {
  const since = new Date();
  await page.goto("/de/anmelden");
  await page.getByLabel("E-Mail-Adresse").fill("  Anna@Fend.test ");
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();

  const summary = await waitForMail("anna@fend.test", since);
  expect(summary.Subject).toBe("Dein Login-Link für Fend");
  const full = (await (await fetch(`${MAILPIT}/message/${summary.ID}`)).json()) as { Text: string };
  expect(full.Text).toContain("Der Link ist 15 Minuten gültig.");
  const link = full.Text.match(/https?:\/\/\S+magic-link\/verify\S+/)?.[0];
  expect(link).toBeTruthy();

  await page.goto(link!);
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText("anna@fend.test")).toBeVisible();
});

test("konto redirects to anmelden without a session", async ({ page }) => {
  await page.goto("/de/konto");
  await expect(page).toHaveURL(/\/de\/anmelden$/);
});

test("unknown email gets no account: link leads back to anmelden with an error", async ({ page }) => {
  const since = new Date();
  const email = `unbekannt-${Date.now()}@fend.test`;
  await page.goto("/de/anmelden");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  await expect(page.getByText("Wir haben dir einen Login-Link geschickt.")).toBeVisible();

  const summary = await waitForMail(email, since);
  const full = (await (await fetch(`${MAILPIT}/message/${summary.ID}`)).json()) as { Text: string };
  const link = full.Text.match(/https?:\/\/\S+magic-link\/verify\S+/)![0];

  const res = await page.goto(link);
  expect(res?.status()).not.toBe(500);
  await expect(page).toHaveURL(/\/de\/anmelden\?error=SIGNUP_NOT_ALLOWED/);
  await expect(page.getByText("Für diese E-Mail-Adresse gibt es noch kein Konto.")).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name.includes("session_token"))).toBeUndefined();
});
