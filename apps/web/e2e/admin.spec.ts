import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test("anonymous visitors get 404 on /admin", async ({ page }) => {
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("non-admins get 404 on /admin", async ({ page }) => {
  await loginAs(page, "anna@fend.test");
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("admin sees users and changes a quota", async ({ page, browser }) => {
  await loginAs(page, "admin@fend.test");
  await page.goto("/admin/nutzer");
  const row = page.getByRole("row").filter({ hasText: "anna@fend.test" });
  await expect(row).toBeVisible();
  await row.getByLabel("Kontingent").fill("101");
  await row.getByRole("button", { name: "Speichern" }).click();
  await expect(row.getByText("Erlaubt sind 0 bis 100.")).toBeVisible();
  await row.getByLabel("Kontingent").fill("5");
  await row.getByRole("button", { name: "Speichern" }).click();
  await expect(row.getByText("Gespeichert")).toBeVisible();

  const anna = await (await browser.newContext()).newPage();
  await loginAs(anna, "anna@fend.test");
  await expect(anna.getByText(/Noch [45] Einladungen/)).toBeVisible();
});

test("admin creates an invite link", async ({ page }) => {
  await loginAs(page, "admin@fend.test");
  await page.goto("/admin");
  await page.getByRole("button", { name: "Einladung erstellen" }).click();
  await expect(page.getByTestId("invite-link")).toContainText("/de/einladung/");
});
