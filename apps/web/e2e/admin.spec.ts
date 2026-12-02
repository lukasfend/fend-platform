import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test("anonymous visitors get 404 on /admin", async ({ page }) => {
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("the anonymous /admin 404 does not reveal the admin area in the title", async ({ page }) => {
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
  await expect(page).not.toHaveTitle(/Admin/);
  await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
});

test("an unknown /admin route answers a German 404 page", async ({ page }) => {
  const res = await page.goto("/admin/gibt-es-nicht");
  expect(res?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
});

test("an unknown /api route does not render the English default 404", async ({ request }) => {
  const res = await request.get("/api/gibt-es-nicht");
  expect(res.status()).toBe(404);
  expect(await res.text()).not.toContain("This page could not be found");
});

test("@prod anonymous /admin, its pages and unknown /admin routes are the same German 404 without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of ["/admin", "/admin/nutzer", "/admin/gibt-es-nicht"]) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(404);
    await expect(page).toHaveTitle("Seite nicht gefunden – Fend");
    await expect(page.getByRole("heading", { level: 1, name: "Seite nicht gefunden" })).toBeVisible();
  }
  await context.close();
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
