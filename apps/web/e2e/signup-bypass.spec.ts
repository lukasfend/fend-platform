import { createDb, findUserIdByEmail } from "@fend/db";
import { expect, test } from "@playwright/test";
import { countMailsAfter } from "./helpers";

const E2E_DATABASE_URL = process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e";

test("direct magic-link POST for an unknown email without invite: same answer, no mail, no user", async ({ request }) => {
  const since = new Date();
  const bypass = await request.post("/api/auth/sign-in/magic-link", { data: { email: "fremd@example.at" } });
  // Mixed case and spaces: the gate normalises server-side, so the existing user still gets the link.
  const real = await request.post("/api/auth/sign-in/magic-link", { data: { email: " Anna@Fend.TEST " } });
  expect(bypass.status()).toBe(200);
  expect(bypass.status()).toBe(real.status());
  expect(await bypass.json()).toEqual(await real.json());

  expect(await countMailsAfter("fremd@example.at", since)).toBe(0);
  expect(await countMailsAfter("anna@fend.test", since, 0)).toBeGreaterThan(0);

  const db = createDb(E2E_DATABASE_URL, { max: 1 });
  try {
    expect(await findUserIdByEmail(db, "fremd@example.at")).toBeNull();
  } finally {
    await db.$client.end();
  }
});
