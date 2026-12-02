import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { invitation, user } from "./schema";

export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/**
 * How long a claim (email entered on the invite page) blocks the invite for other emails. Long enough to
 * open the mail on another device and click the link; afterwards another code holder may take it over.
 */
export const CLAIM_TTL_MS = 30 * 60 * 1000;

export type InviteFailure = "NOT_FOUND" | "EXPIRED" | "USED" | "EMAIL_MISMATCH";
export type InviteErrorCode = InviteFailure | "QUOTA_EXCEEDED" | "INVALID_EMAIL";

/** Conservative shape check (one @, a dot in the domain, no whitespace); zod's z.email() is stricter. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class InviteError extends Error {
  constructor(public readonly code: InviteErrorCode) {
    super(code);
    this.name = "InviteError";
  }
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Conn = Db | Tx;
type InvitationRow = typeof invitation.$inferSelect;

/** SHA-256 (hex) of an invite code; only this is stored. */
export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/** Invites that count against the inviter's quota: redeemed, or not yet expired. */
function countedFor(inviterId: string, now: Date) {
  return and(
    eq(invitation.invitedById, inviterId),
    or(isNotNull(invitation.redeemedAt), gt(invitation.expiresAt, now)),
  );
}

export async function usedCount(db: Conn, inviterId: string, now: Date): Promise<number> {
  const [row] = await db.select({ n: count() }).from(invitation).where(countedFor(inviterId, now));
  return row?.n ?? 0;
}

export async function createInvite(
  db: Db,
  inviterId: string,
  opts: { email?: string } = {},
): Promise<{ code: string; expiresAt: Date }> {
  const email = opts.email ? normaliseEmail(opts.email) : null;
  if (email !== null && !EMAIL_RE.test(email)) throw new InviteError("INVALID_EMAIL");
  return db.transaction(async (tx) => {
    // Lock the inviter so parallel calls see each other's inserts before counting.
    const [inviter] = await tx
      .select({ role: user.role, quota: user.inviteQuota })
      .from(user)
      .where(eq(user.id, inviterId))
      .for("update");
    if (!inviter) throw new Error(`inviter ${inviterId} not found`);
    const now = new Date();
    if (inviter.role !== "admin" && (await usedCount(tx, inviterId, now)) >= inviter.quota) {
      throw new InviteError("QUOTA_EXCEEDED");
    }
    const code = randomBytes(24).toString("base64url");
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    await tx.insert(invitation).values({
      codeHash: hashInviteCode(code),
      email,
      invitedById: inviterId,
      expiresAt,
    });
    return { code, expiresAt };
  });
}

/** Invite-level checks shared by the invite page and claimInvite; claims by other emails are not considered here. */
function evaluate(row: InvitationRow | undefined, email: string | undefined, now: Date): InviteFailure | null {
  if (!row) return "NOT_FOUND";
  if (row.redeemedAt) return "USED";
  if (row.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  if (email !== undefined && row.email !== null && row.email !== normaliseEmail(email)) return "EMAIL_MISMATCH";
  return null;
}

/** Validates a code for the invite page. A pending claim does not make it USED; only a redemption does. */
export async function checkInvite(
  db: Db,
  code: string,
  email?: string,
): Promise<{ ok: true; email: string | null } | { ok: false; reason: InviteFailure }> {
  const [row] = await db.select().from(invitation).where(eq(invitation.codeHash, hashInviteCode(code)));
  const reason = evaluate(row, email, new Date());
  return reason ? { ok: false, reason } : { ok: true, email: row!.email };
}

/** Whether a stale claim by `claimedEmail` led to an account (user created at or after the claim). */
async function registeredThroughClaim(tx: Tx, claimedEmail: string, claimedAt: Date): Promise<boolean> {
  const [u] = await tx.select({ createdAt: user.createdAt }).from(user).where(eq(user.email, claimedEmail));
  return !!u && u.createdAt.getTime() >= claimedAt.getTime();
}

/**
 * Binds the invite to `email` for CLAIM_TTL_MS (invite page, before the magic link is requested).
 * The same email refreshes its claim (resend). Another email may take over only a stale claim, and not
 * when the stale claimant registered through it. Existing users claim too, so the page behaves the same
 * for everyone; their claim never redeems the invite.
 */
export async function claimInvite(db: Db, code: string, email: string): Promise<void> {
  const target = normaliseEmail(email);
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(invitation)
      .where(eq(invitation.codeHash, hashInviteCode(code)))
      .for("update");
    const now = new Date();
    const reason = evaluate(row, target, now);
    if (reason) throw new InviteError(reason);
    const { claimedEmail, claimedAt } = row!;
    if (claimedEmail && claimedAt && claimedEmail !== target) {
      if (now.getTime() - claimedAt.getTime() < CLAIM_TTL_MS) throw new InviteError("USED");
      if (await registeredThroughClaim(tx, claimedEmail, claimedAt)) throw new InviteError("USED");
    }
    await tx.update(invitation).set({ claimedEmail: target, claimedAt: now }).where(eq(invitation.id, row!.id));
  });
}

/** Condition for a claim that can still be redeemed by `email`. */
const openClaimFor = (email: string, now: Date) =>
  and(eq(invitation.claimedEmail, email), isNull(invitation.redeemedAt), gt(invitation.expiresAt, now));

/** Send gate for new emails: an unredeemed claim on an unexpired invite exists for exactly this email. */
export async function hasOpenClaim(db: Conn, email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(openClaimFor(normaliseEmail(email), new Date()))
    .limit(1);
  return !!row;
}

/**
 * How long a redemption counts as "in flight" after it marked an invite redeemed: the magic-link verify
 * redeemed the invite but the user insert has not completed yet (`redeemedById` is still null). A second
 * sign-up for the same email within this window gets null, so it cannot burn a second open claim. A
 * failed user insert therefore blocks a retry of the same email for at most this window.
 */
const REDEMPTION_IN_FLIGHT_WINDOW_MS = 10 * 60 * 1000;

/**
 * Called when a new user is about to be created (magic-link verify). Locks the newest open claim for
 * `email`, re-stamps `claimedAt` and marks it redeemed in the same statement, so two parallel sign-ups
 * cannot both pass on one invite. Returns null when no open claim exists. Use the returned `claimedAt`
 * as the new user's `createdAt`.
 *
 * Redemptions for one email are serialised with an advisory lock: a person can hold open claims on two
 * invites for the same email, and without serialisation each parallel sign-up would redeem a different
 * invite. While a redemption for this email is in flight (see REDEMPTION_IN_FLIGHT_WINDOW_MS), the call
 * returns null; the other open claim is later freed by completeInvite.
 */
export async function redeemClaim(db: Db, email: string): Promise<{ invitationId: string; claimedAt: Date } | null> {
  const target = normaliseEmail(email);
  return db.transaction(async (tx) => {
    // One advisory lock per email; released when this transaction commits.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`redeem:${target}`}, 0))`);
    const now = new Date();
    // A sign-up for this email is in flight: an invite was redeemed within the window but the user
    // insert has not completed. Return null instead of burning a second invite for the same email.
    const [inFlight] = await tx
      .select({ id: invitation.id })
      .from(invitation)
      .where(
        and(
          eq(invitation.claimedEmail, target),
          isNotNull(invitation.redeemedAt),
          isNull(invitation.redeemedById),
          gt(invitation.redeemedAt, new Date(now.getTime() - REDEMPTION_IN_FLIGHT_WINDOW_MS)),
        ),
      )
      .limit(1);
    if (inFlight) return null;
    const [row] = await tx
      .select({ id: invitation.id })
      .from(invitation)
      .where(openClaimFor(target, now))
      .orderBy(desc(invitation.claimedAt))
      .limit(1)
      .for("update");
    if (!row) return null;
    // FOR UPDATE re-checks the WHERE after a concurrent commit; setting redeemedAt makes the row drop out.
    const [updated] = await tx
      .update(invitation)
      .set({ claimedAt: now, redeemedAt: now })
      .where(and(eq(invitation.id, row.id), isNull(invitation.redeemedAt)))
      .returning({ id: invitation.id });
    return updated ? { invitationId: updated.id, claimedAt: now } : null;
  });
}

/**
 * After the user row committed: records who redeemed the invite and frees every other open claim of the
 * same email, so those invites return to their holders. Without `invitationId` (no endpoint context), the
 * newest claim for the email without a redeemer is used. Idempotent.
 */
export async function completeInvite(db: Db, email: string, userId: string, invitationId?: string): Promise<void> {
  const target = normaliseEmail(email);
  await db.transaction(async (tx) => {
    let id = invitationId;
    if (!id) {
      const [row] = await tx
        .select({ id: invitation.id })
        .from(invitation)
        .where(and(eq(invitation.claimedEmail, target), isNull(invitation.redeemedById)))
        .orderBy(desc(invitation.claimedAt))
        .limit(1);
      id = row?.id;
    }
    if (!id) return;
    const [current] = await tx.select({ redeemedAt: invitation.redeemedAt }).from(invitation).where(eq(invitation.id, id));
    await tx
      .update(invitation)
      .set({ redeemedById: userId, redeemedAt: current?.redeemedAt ?? new Date() })
      .where(and(eq(invitation.id, id), isNull(invitation.redeemedById)));
    await tx
      .update(invitation)
      .set({ claimedEmail: null, claimedAt: null })
      .where(and(eq(invitation.claimedEmail, target), isNull(invitation.redeemedAt), ne(invitation.id, id)));
  });
}

export async function remainingInvites(db: Db, userId: string): Promise<number | "unlimited"> {
  const [u] = await db.select({ role: user.role, quota: user.inviteQuota }).from(user).where(eq(user.id, userId));
  if (!u) return 0;
  if (u.role === "admin") return "unlimited";
  return Math.max(0, u.quota - (await usedCount(db, userId, new Date())));
}
