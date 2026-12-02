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

test("known and unknown emails get the same answer from the endpoint's own checks; no mail for the unknown one", async ({
  request,
}) => {
  const since = new Date();
  const unknown = `fremd-${Date.now()}@example.at`;
  const known = "anna@fend.test";
  const post = (email: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
    request.post("/api/auth/sign-in/magic-link", { data: { email, ...extra }, headers });
  const answer = async (res: Awaited<ReturnType<typeof post>>) => ({ status: res.status(), body: await res.text() });

  // Bad Origin: the endpoint's CSRF/origin check must run for both.
  const badOrigin = { Origin: "https://evil.example" };
  const [oU, oK] = [await answer(await post(unknown, {}, badOrigin)), await answer(await post(known, {}, badOrigin))];
  expect(oU.status).toBe(403);
  expect(oU).toEqual(oK);

  // Cross-site navigation (Fetch Metadata) is blocked for both.
  const crossSite = { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" };
  const [cU, cK] = [await answer(await post(unknown, {}, crossSite)), await answer(await post(known, {}, crossSite))];
  expect(cU.status).toBe(403);
  expect(cU).toEqual(cK);

  // Body validation runs for both.
  const [nU, nK] = [await answer(await post(unknown, { name: 5 })), await answer(await post(known, { name: 5 }))];
  expect(nU.status).toBe(400);
  expect(nU).toEqual(nK);

  // Well-formed: identical success.
  const [wU, wK] = [await answer(await post(unknown)), await answer(await post(known))];
  expect(wU).toEqual({ status: 200, body: JSON.stringify({ status: true }) });
  expect(wU).toEqual(wK);

  expect(await countMailsAfter(unknown, since)).toBe(0);
});
