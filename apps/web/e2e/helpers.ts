import { readFileSync } from "node:fs";
import type { Page, Response } from "@playwright/test";
import { join } from "node:path";

export const MAILPIT = process.env.MAILPIT_API ?? "http://localhost:8025/api/v1";

type Summary = { ID: string; Created: string; To: { Address: string }[]; Subject: string };

async function mailsTo(to: string, since: Date): Promise<Summary[]> {
  const res = await fetch(`${MAILPIT}/messages`);
  const { messages } = (await res.json()) as { messages: Summary[] };
  return messages.filter(
    (m) => m.To.some((t) => t.Address === to) && new Date(m.Created).getTime() >= since.getTime() - 1000,
  );
}

/** IDs of all mails to `to` so far; pass them to waitForMail to skip mails sent just before. */
export async function mailIdsTo(to: string): Promise<string[]> {
  return (await mailsTo(to, new Date(0))).map((m) => m.ID);
}

export async function waitForMail(
  to: string,
  since: Date,
  skipIds: readonly string[] = [],
): Promise<{ ID: string; Subject: string }> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const [hit] = (await mailsTo(to, since)).filter((m) => !skipIds.includes(m.ID));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no mail for ${to}`);
}

/** Waits `ms` (sending is asynchronous) and returns how many mails reached `to` since `since`. */
export async function countMailsAfter(to: string, since: Date, ms = 3000): Promise<number> {
  await new Promise((r) => setTimeout(r, ms));
  return (await mailsTo(to, since)).length;
}

export async function mailText(id: string): Promise<string> {
  return ((await (await fetch(`${MAILPIT}/message/${id}`)).json()) as { Text: string }).Text;
}

/** The mailed link: a confirm page (`/de/anmelden/bestaetigen`), not Better Auth's verify endpoint. */
export function magicLinkIn(text: string): string {
  const link = text.match(/https?:\/\/\S+\/de\/anmelden\/bestaetigen\?\S+/)?.[0];
  if (!link) throw new Error("no magic link in mail");
  return link;
}

/** Opens the mailed link and confirms, as a person would (the confirm page itself never logs in). */
export async function openMagicLink(page: Page, link: string): Promise<Response | null> {
  await page.goto(link);
  const [res] = await Promise.all([
    page.waitForNavigation(),
    page.getByRole("button", { name: "Jetzt anmelden" }).click(),
  ]);
  return res;
}

export type SeededInvites = { open: string; crossDevice: string; takeover: string; expired: string };

/** Invite codes written by scripts/e2e-seed.ts. */
export function seededInvites(): SeededInvites {
  return JSON.parse(readFileSync(join(__dirname, ".fixtures", "invites.json"), "utf8")) as SeededInvites;
}

/** Logs `email` in through the real magic-link flow and lands on /de/konto. */
export async function loginAs(page: Page, email: string): Promise<void> {
  const since = new Date();
  const earlier = await mailIdsTo(email);
  await page.goto("/de/anmelden");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Login-Link senden" }).click();
  const link = magicLinkIn(await mailText((await waitForMail(email, since, earlier)).ID));
  await openMagicLink(page, link);
}
