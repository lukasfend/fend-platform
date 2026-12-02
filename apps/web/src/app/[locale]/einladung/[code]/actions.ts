"use server";
import { claimInvite, InviteError, normaliseEmail, type InviteFailure } from "@fend/db";
import { z } from "zod";
import { getDb } from "@/lib/db";

export type AcceptInviteResult = { ok: true } | { ok: false; reason: InviteFailure | "INVALID_EMAIL" };

/**
 * Claims the invite for this email (server-side, no cookie), so the magic link works in any browser.
 * The claim is what the auth gate checks when the link is requested and when the account is created.
 */
export async function acceptInvite(code: string, rawEmail: string): Promise<AcceptInviteResult> {
  const email = normaliseEmail(String(rawEmail));
  if (!z.email().safeParse(email).success) return { ok: false, reason: "INVALID_EMAIL" };
  try {
    await claimInvite(getDb(), String(code), email);
  } catch (err) {
    if (err instanceof InviteError && err.code !== "QUOTA_EXCEEDED") return { ok: false, reason: err.code };
    throw err;
  }
  return { ok: true };
}
