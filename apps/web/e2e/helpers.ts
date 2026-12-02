import { readFileSync } from "node:fs";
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

export async function waitForMail(to: string, since: Date): Promise<{ ID: string; Subject: string }> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const [hit] = await mailsTo(to, since);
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

export function magicLinkIn(text: string): string {
  const link = text.match(/https?:\/\/\S+magic-link\/verify\S+/)?.[0];
  if (!link) throw new Error("no magic link in mail");
  return link;
}

export type SeededInvites = { open: string; crossDevice: string; takeover: string; expired: string };

/** Invite codes written by scripts/e2e-seed.ts. */
export function seededInvites(): SeededInvites {
  return JSON.parse(readFileSync(join(__dirname, ".fixtures", "invites.json"), "utf8")) as SeededInvites;
}
