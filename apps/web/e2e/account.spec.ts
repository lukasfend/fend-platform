import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test("start page shows the EU badge and the three tools", async ({ page }) => {
  await page.goto("/de");
  await expect(page.getByText("Gehostet in Deutschland · DSGVO-konform")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Werkzeuge für deine Arbeit.");
  for (const tool of ["Flow", "Shot", "Plan"]) await expect(page.getByRole("heading", { name: tool })).toBeVisible();
  await expect(page.getByText("Neu")).toBeVisible();
  await expect(page.getByText("Bald")).toBeVisible();
  await expect(page.getByText("Geplant")).toBeVisible();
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
