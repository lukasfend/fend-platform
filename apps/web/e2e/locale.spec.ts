import { expect, test } from "@playwright/test";

test("@prod root redirects to /de", async ({ page }) => {
  const res = await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/de");
  expect(res?.status()).toBe(200);
});

test("@prod path without locale gets /de prefix", async ({ page }) => {
  await page.goto("/konto");
  expect(new URL(page.url()).pathname).toMatch(/^\/de\//);
});

test("@prod unknown locale redirects to /de and never 500s", async ({ page }) => {
  const res = await page.goto("/en/konto");
  expect(res?.status()).not.toBe(500);
  expect(new URL(page.url()).pathname).toMatch(/^\/de\//);
});

test("html lang and hreflang alternates on /de", async ({ page }) => {
  await page.goto("/de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.locator('link[rel="alternate"][hreflang="de"]')).toHaveAttribute("href", /\/de$/);
  await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
});

test("no locale cookie is set", async ({ page, context }) => {
  await page.goto("/de");
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "NEXT_LOCALE")).toBeUndefined();
});
