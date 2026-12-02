import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { invitation, user } from "./schema";
import { findUserIdByEmail } from "./users";

export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** A claim this old without redemption (and without a user for the claimed email) is treated as a crashed sign-up. */
export const CLAIM_STALE_MS = 60 * 60 * 1000;

export type InviteFailure = "NOT_FOUND" | "EXPIRED" | "USED" | "EMAIL_MISMATCH";
export type InviteErrorCode = InviteFailure | "QUOTA_EXCEEDED";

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

async function usedCount(db: Conn, inviterId: string, now: Date): Promise<number> {
  const [row] = await db.select({ n: count() }).from(invitation).where(countedFor(inviterId, now));
  return row?.n ?? 0;
}

export async function createInvite(
  db: Db,
  inviterId: string,
  opts: { email?: string } = {},
): Promise<{ code: string; expiresAt: Date }> {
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
      email: opts.email ? normaliseEmail(opts.email) : null,
      invitedById: inviterId,
      expiresAt,
    });
    return { code, expiresAt };
  });
}

/** Whether a claim (sign-up in progress or done) still blocks the code. */
async function isClaimed(db: Conn, row: InvitationRow, now: Date): Promise<boolean> {
  if (row.redeemedAt) return true;
  if (!row.claimedAt || !row.claimedEmail) return false;
  if (now.getTime() - row.claimedAt.getTime() <= CLAIM_STALE_MS) return true;
  // Stale claim: crash recovery frees it, unless the user was created and only completeInvite failed.
  return (await findUserIdByEmail(db, row.claimedEmail)) !== null;
}

async function evaluate(db: Conn, row: InvitationRow | undefined, email: string | undefined): Promise<InviteFailure | null> {
  if (!row) return "NOT_FOUND";
  const now = new Date();
  if (await isClaimed(db, row, now)) return "USED";
  if (row.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  if (email !== undefined && row.email !== null && row.email !== normaliseEmail(email)) return "EMAIL_MISMATCH";
  return null;
}

export async function checkInvite(
  db: Db,
  code: string,
  email?: string,
): Promise<{ ok: true; email: string | null } | { ok: false; reason: InviteFailure }> {
  const [row] = await db.select().from(invitation).where(eq(invitation.codeHash, hashInviteCode(code)));
  const reason = await evaluate(db, row, email);
  return reason ? { ok: false, reason } : { ok: true, email: row!.email };
}

export async function claimInvite(db: Db, code: string, email: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(invitation)
      .where(eq(invitation.codeHash, hashInviteCode(code)))
      .for("update");
    const reason = await evaluate(tx, row, email);
    if (reason) throw new InviteError(reason);
    await tx
      .update(invitation)
      .set({ claimedEmail: normaliseEmail(email), claimedAt: new Date() })
      .where(eq(invitation.id, row!.id));
  });
}

/** Marks the most recent open claim for `email` as redeemed by `userId`. Idempotent. */
export async function completeInvite(db: Db, email: string, userId: string): Promise<void> {
  const [row] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(and(eq(invitation.claimedEmail, normaliseEmail(email)), isNull(invitation.redeemedAt)))
    .orderBy(desc(invitation.claimedAt))
    .limit(1);
  if (!row) return;
  await db
    .update(invitation)
    .set({ redeemedById: userId, redeemedAt: new Date() })
    .where(and(eq(invitation.id, row.id), isNull(invitation.redeemedAt)));
}

export async function remainingInvites(db: Db, userId: string): Promise<number | "unlimited"> {
  const [u] = await db.select({ role: user.role, quota: user.inviteQuota }).from(user).where(eq(user.id, userId));
  if (!u) return 0;
  if (u.role === "admin") return "unlimited";
  return Math.max(0, u.quota - (await usedCount(db, userId, new Date())));
}
