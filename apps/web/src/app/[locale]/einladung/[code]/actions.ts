"use server";
import { checkInvite, normaliseEmail, type InviteFailure } from "@fend/db";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { INVITE_COOKIE, INVITE_COOKIE_MAX_AGE } from "@/lib/invite-cookie";

export type AcceptInviteResult = { ok: true } | { ok: false; reason: InviteFailure | "INVALID_EMAIL" };

/**
 * Re-checks the invite for this email and stores the code in the short-lived `fend_invite` cookie,
 * which the auth gate reads when the magic link is requested and verified. Runs as a Server Function
 * because Server Components cannot set cookies.
 */
export async function acceptInvite(code: string, rawEmail: string): Promise<AcceptInviteResult> {
  const email = normaliseEmail(String(rawEmail));
  if (!z.email().safeParse(email).success) return { ok: false, reason: "INVALID_EMAIL" };
  const result = await checkInvite(getDb(), String(code), email);
  if (!result.ok) return result;
  (await cookies()).set(INVITE_COOKIE, String(code), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: INVITE_COOKIE_MAX_AGE,
  });
  return { ok: true };
}
