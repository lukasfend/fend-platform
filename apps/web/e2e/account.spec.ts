import { createDb } from "@fend/db";
import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./helpers";

test("start page shows the EU badge and the three tools", async ({ page }) => {
  await page.goto("/de");
  await expect(page.getByText("Gehostet in Deutschland · DSGVO-konform")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Werkzeuge für deine Arbeit.");
  for (const tool of ["Flow", "Shot", "Plan"]) await expect(page.getByRole("heading", { name: tool })).toBeVisible();
  // Until Plan 2 ships the editor, Flow is "Bald" and nothing links to /de/flow (404).
  await expect(page.getByText("Neu")).toHaveCount(0);
  await expect(page.getByText("Bald")).toHaveCount(2);
  await expect(page.getByText("Geplant")).toBeVisible();
  await expect(page.locator('a[href*="/flow"]')).toHaveCount(0);
  const main = page.getByRole("main");
  await expect(main.getByRole("link")).toHaveCount(1);
  const cta = main.getByRole("link", { name: "Anmelden" });
  await expect(cta).toHaveAttribute("href", "/de/anmelden");
  await expect(cta).toHaveAttribute("data-variant", "default"); // the primary button
});

test("account: invites count down, groups and members", async ({ page }) => {
  await loginAs(page, "anna@fend.test");
  await expect(page).toHaveURL(/\/de\/konto$/);
  await expect(page.getByText("Noch 3 Einladungen")).toBeVisible();

  await page.getByRole("button", { name: "Einladung erstellen" }).click();
  const link = page.getByTestId("invite-link");
  await expect(link).toContainText("/de/einladung/");
  await expect(page.getByRole("button", { name: "Link kopieren" })).toBeVisible();
  await expect(page.getByText("Noch 2 Einladungen")).toBeVisible();

  await page.goto("/de/konto/gruppen");
  await page.getByLabel("Name der Gruppe").fill("Station 3");
  await page.getByRole("button", { name: "Gruppe erstellen" }).click();
  const group = page.getByTestId("group").filter({ hasText: "Station 3" });
  await expect(group).toBeVisible();

  await group.getByLabel("E-Mail-Adresse").fill("Admin@Fend.test");
  await group.getByLabel("Rolle").selectOption("viewer");
  await group.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(group.getByRole("row").filter({ hasText: "admin@fend.test" })).toContainText("Betrachter:in");

  await group.getByLabel("E-Mail-Adresse").fill("niemand@fend.test");
  await group.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(group.getByText("Zu dieser E-Mail gibt es noch keinen Account.")).toBeVisible();

  await group.getByRole("row").filter({ hasText: "anna@fend.test" }).getByRole("button", { name: "Entfernen" }).click();
  await expect(group.getByText("Eine Gruppe braucht mindestens eine:n Besitzer:in.")).toBeVisible();
});

const sessionCookie = async (page: Page) =>
  (await page.context().cookies()).find((c) => c.name.includes("session_token"));

test("sign out on /de/konto ends the session", async ({ page }) => {
  await loginAs(page, "anna@fend.test");
  await expect(page).toHaveURL(/\/de\/konto$/);
  const token = decodeURIComponent((await sessionCookie(page))!.value).split(".")[0]!;
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/de$/);
  expect(await sessionCookie(page)).toBeUndefined();
  await page.goto("/de/konto");
  await expect(page).toHaveURL(/\/de\/anmelden$/);
  const db = createDb(process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e", { max: 1 });
  try {
    expect(await db.$client`SELECT 1 FROM session WHERE token = ${token}`).toHaveLength(0); // deleted, not just the cookie
  } finally {
    await db.$client.end();
  }
});

test("sign out in the admin sidebar ends the session", async ({ page }) => {
  await loginAs(page, "admin@fend.test");
  await page.goto("/admin");
  await page.getByRole("complementary").getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/de$/);
  expect(await sessionCookie(page)).toBeUndefined();
  await page.goto("/de/konto");
  await expect(page).toHaveURL(/\/de\/anmelden$/);
  expect((await page.goto("/admin"))?.status()).toBe(404);
});
