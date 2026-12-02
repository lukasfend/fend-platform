import { eq, or } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "../test/setup";
import {
  checkInvite,
  CLAIM_TTL_MS,
  claimInvite,
  completeInvite,
  createInvite,
  hasOpenClaim,
  hashInviteCode,
  InviteError,
  redeemClaim,
  remainingInvites,
} from "./invites";
import { invitation, user } from "./schema";
import { seedUser } from "./seed";

const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(InviteError);
  await expect(p).rejects.toMatchObject({ code });
};

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

/** The sign-up path as auth.ts runs it: claim on the invite page, redeem at verify, complete after insert. */
async function signUp(db: Parameters<typeof seedUser>[0], code: string, email: string) {
  await claimInvite(db, code, email);
  const redeemed = await redeemClaim(db, email);
  if (!redeemed) throw new Error("no claim to redeem");
  const n = await seedUser(db, { email });
  await completeInvite(db, email, n.id, redeemed.invitationId);
  return n;
}

describe("invites", () => {
  it("creates a base64url code of 24 random bytes and stores only its SHA-256 hash", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "a@x.at" });
      const { code, expiresAt } = await createInvite(db, a.id);
      expect(code).toMatch(/^[A-Za-z0-9_-]{32}$/);
      const days = (expiresAt.getTime() - Date.now()) / (24 * HOUR);
      expect(days).toBeGreaterThan(13.99);
      expect(days).toBeLessThanOrEqual(14);
      const rows = await db.select().from(invitation);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.codeHash).toBe(hashInviteCode(code));
      expect(rows[0]!.codeHash).not.toContain(code);
    }));

  it("enforces quota 3 for users and none for admins", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      expect(await remainingInvites(db, u.id)).toBe(3);
      for (let i = 0; i < 3; i++) await createInvite(db, u.id);
      expect(await remainingInvites(db, u.id)).toBe(0);
      await expectCode(createInvite(db, u.id), "QUOTA_EXCEEDED");

      const admin = await seedUser(db, { email: "admin@x.at", role: "admin" });
      for (let i = 0; i < 10; i++) await createInvite(db, admin.id);
      expect(await remainingInvites(db, admin.id)).toBe("unlimited");
    }));

  it("does not count an expired, unredeemed invite against the quota", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const codes = [];
      for (let i = 0; i < 3; i++) codes.push((await createInvite(db, u.id)).code);
      await db
        .update(invitation)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(invitation.codeHash, hashInviteCode(codes[0]!)));
      expect(await remainingInvites(db, u.id)).toBe(1);
      await createInvite(db, u.id);
      await expectCode(createInvite(db, u.id), "QUOTA_EXCEEDED");
    }));

  it("keeps counting a redeemed invite after it expired", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await signUp(db, code, "new@x.at");
      await db.update(invitation).set({ expiresAt: new Date(Date.now() - 1000) });
      expect(await remainingInvites(db, u.id)).toBe(2);
    }));

  it("keeps a redeemed invite USED and counted after the redeeming user is deleted", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      const n = await signUp(db, code, "gone@x.at");
      await db.delete(user).where(eq(user.id, n.id));
      const [row] = await db.select().from(invitation);
      expect(row!.redeemedById).toBeNull();
      expect(row!.redeemedAt).toBeInstanceOf(Date);
      expect(await checkInvite(db, code)).toEqual({ ok: false, reason: "USED" });
      await db.update(invitation).set({ expiresAt: new Date(Date.now() - 1000) });
      expect(await remainingInvites(db, u.id)).toBe(2);
    }));

  it("lets exactly one of two parallel createInvite calls through with 1 remaining", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      await createInvite(db, u.id);
      await createInvite(db, u.id);
      const results = await Promise.allSettled([createInvite(db, u.id), createInvite(db, u.id)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(rejected.reason).toMatchObject({ code: "QUOTA_EXCEEDED" });
      expect(await db.select().from(invitation)).toHaveLength(3);
    }));

  it("reports NOT_FOUND and EXPIRED", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      expect(await checkInvite(db, "does-not-exist")).toEqual({ ok: false, reason: "NOT_FOUND" });
      const { code } = await createInvite(db, u.id);
      expect(await checkInvite(db, code)).toEqual({ ok: true, email: null });
      await db.update(invitation).set({ expiresAt: new Date(Date.now() - 1000) });
      expect(await checkInvite(db, code)).toEqual({ ok: false, reason: "EXPIRED" });
      await expectCode(claimInvite(db, code, "new@x.at"), "EXPIRED");
      await expectCode(claimInvite(db, "does-not-exist", "new@x.at"), "NOT_FOUND");
    }));

  it("lets exactly one of two parallel claims win; the other gets USED", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      const results = await Promise.allSettled([claimInvite(db, code, "b@x.at"), claimInvite(db, code, "c@x.at")]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(rejected.reason).toBeInstanceOf(InviteError);
      expect(rejected.reason).toMatchObject({ code: "USED" });
      // A claim alone does not make the invite page say USED; only a redemption does.
      expect(await checkInvite(db, code)).toEqual({ ok: true, email: null });
    }));

  it("rejects an invalid bound email and stores a normalised one", () =>
    withTestDb(async (db) => {
      const admin = await seedUser(db, { email: "admin@x.at", role: "admin" });
      await expectCode(createInvite(db, admin.id, { email: "not-an-email" }), "INVALID_EMAIL");
      expect(await db.select().from(invitation)).toHaveLength(0);
      await createInvite(db, admin.id, { email: "  Anna@Example.at " });
      const rows = await db.select().from(invitation);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.email).toBe("anna@example.at");
    }));

  it("matches the invited email case-insensitively", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id, { email: "Anna@Example.at" });
      expect(await checkInvite(db, code)).toEqual({ ok: true, email: "anna@example.at" });
      expect(await checkInvite(db, code, " ANNA@example.at")).toEqual({ ok: true, email: "anna@example.at" });
      expect(await checkInvite(db, code, "bob@example.at")).toEqual({ ok: false, reason: "EMAIL_MISMATCH" });
      await expectCode(claimInvite(db, code, "bob@example.at"), "EMAIL_MISMATCH");
      await claimInvite(db, code, "anna@example.at");
      const [row] = await db.select().from(invitation);
      expect(row!.claimedEmail).toBe("anna@example.at");
      expect(row!.claimedAt).toBeInstanceOf(Date);
    }));

  it("redeemClaim + completeInvite mark the claim as redeemed; the code is USED afterwards", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "New@X.at");
      const redeemed = await redeemClaim(db, "NEW@x.at");
      expect(redeemed).not.toBeNull();
      const n = await seedUser(db, { email: "new@x.at", createdAt: redeemed!.claimedAt });
      await completeInvite(db, "NEW@x.at", n.id, redeemed!.invitationId);
      const [row] = await db.select().from(invitation);
      expect(row!.redeemedById).toBe(n.id);
      expect(row!.redeemedAt).toBeInstanceOf(Date);
      expect(await checkInvite(db, code)).toEqual({ ok: false, reason: "USED" });
      await expectCode(claimInvite(db, code, "other@x.at"), "USED");
    }));

  it("refreshes the claim when the same email claims again (resend)", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "a@x.at");
      const old = new Date(Date.now() - 20 * MINUTE);
      await db.update(invitation).set({ claimedAt: old });
      await claimInvite(db, code, "A@x.at");
      const [row] = await db.select().from(invitation);
      expect(row!.claimedEmail).toBe("a@x.at");
      expect(Date.now() - row!.claimedAt!.getTime()).toBeLessThan(MINUTE);
    }));

  it("rejects a claim by another email while the first claim is fresh (< 30 min)", () =>
    withTestDb(async (db) => {
      expect(CLAIM_TTL_MS).toBe(30 * MINUTE);
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "a@x.at");
      await db.update(invitation).set({ claimedAt: new Date(Date.now() - 29 * MINUTE) });
      await expectCode(claimInvite(db, code, "b@x.at"), "USED");
    }));

  it("lets another email take over a stale claim (> 30 min)", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "a@x.at");
      await db.update(invitation).set({ claimedAt: new Date(Date.now() - 31 * MINUTE) });
      await claimInvite(db, code, "b@x.at");
      const [row] = await db.select().from(invitation);
      expect(row!.claimedEmail).toBe("b@x.at");
      expect(await hasOpenClaim(db, "a@x.at")).toBe(false);
      expect(await hasOpenClaim(db, "b@x.at")).toBe(true);
      expect(await redeemClaim(db, "a@x.at")).toBeNull();
    }));

  it("keeps a stale claim USED when its email registered through it (user created after the claim)", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "half@x.at");
      const claimedAt = new Date(Date.now() - 31 * MINUTE);
      await db.update(invitation).set({ claimedAt });
      // User created through the claim, but completeInvite never ran.
      await seedUser(db, { email: "half@x.at", createdAt: new Date(claimedAt.getTime() + 1000) });
      await expectCode(claimInvite(db, code, "other@x.at"), "USED");
    }));

  it("lets an existing user claim without burning the invite", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      await seedUser(db, { email: "old@x.at", createdAt: new Date(Date.now() - 24 * HOUR) });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "old@x.at");
      expect(await checkInvite(db, code)).toEqual({ ok: true, email: null });
      await db.update(invitation).set({ claimedAt: new Date(Date.now() - 31 * MINUTE) });
      await claimInvite(db, code, "new@x.at");
      const [row] = await db.select().from(invitation);
      expect(row!.claimedEmail).toBe("new@x.at");
      expect(row!.redeemedAt).toBeNull();
    }));

  it("lets exactly one of two parallel redeemClaim calls for one email and one invite succeed", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "new@x.at");
      const results = await Promise.all([redeemClaim(db, "new@x.at"), redeemClaim(db, "new@x.at")]);
      expect(results.filter((r) => r !== null)).toHaveLength(1);
    }));

  it("burns only one of two open claims for one email when redemptions race", () =>
    withTestDb(async (db) => {
      const admin = await seedUser(db, { email: "admin@x.at", role: "admin" });
      const anna = await seedUser(db, { email: "anna@example.at" });
      for (let loop = 0; loop < 5; loop++) {
        const first = (await createInvite(db, admin.id)).code;
        const second = (await createInvite(db, admin.id)).code;
        await claimInvite(db, first, "anna@example.at");
        await claimInvite(db, second, "anna@example.at");
        const results = await Promise.all([
          redeemClaim(db, "anna@example.at"),
          redeemClaim(db, "anna@example.at"),
        ]);
        const used = results.filter((r) => r !== null);
        expect(used, `loop ${loop}`).toHaveLength(1);
        const both = await db
          .select()
          .from(invitation)
          .where(or(eq(invitation.codeHash, hashInviteCode(first)), eq(invitation.codeHash, hashInviteCode(second))));
        expect(both.filter((r) => r.redeemedAt !== null), `loop ${loop}`).toHaveLength(1);
        expect(both.filter((r) => r.redeemedAt === null), `loop ${loop}`).toHaveLength(1);
        expect(both.find((r) => r.redeemedAt === null)!.claimedEmail, `loop ${loop}`).toBe("anna@example.at");
        // Finish the sign-up: completeInvite records the user and frees the other open claim.
        await completeInvite(db, "anna@example.at", anna.id, used[0]!.invitationId);
        const after = await db
          .select()
          .from(invitation)
          .where(or(eq(invitation.codeHash, hashInviteCode(first)), eq(invitation.codeHash, hashInviteCode(second))));
        expect(after.find((r) => r.redeemedAt === null)!.claimedEmail, `loop ${loop}`).toBeNull();
      }
    }));

  it("does not redeem a claim whose invite expired before verification", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "late@x.at");
      await db.update(invitation).set({ expiresAt: new Date(Date.now() - 1000) });
      expect(await hasOpenClaim(db, "late@x.at")).toBe(false);
      expect(await redeemClaim(db, "late@x.at")).toBeNull();
    }));

  it("completeInvite frees the other open claims of that email", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const first = (await createInvite(db, u.id)).code;
      const second = (await createInvite(db, u.id)).code;
      await claimInvite(db, first, "multi@x.at");
      await claimInvite(db, second, "multi@x.at");
      const redeemed = await redeemClaim(db, "multi@x.at");
      const n = await seedUser(db, { email: "multi@x.at" });
      await completeInvite(db, "multi@x.at", n.id, redeemed!.invitationId);
      const rows = await db.select().from(invitation);
      const used = rows.find((r) => r.id === redeemed!.invitationId)!;
      const other = rows.find((r) => r.id !== redeemed!.invitationId)!;
      expect(used.redeemedById).toBe(n.id);
      expect(other.claimedEmail).toBeNull();
      expect(other.redeemedAt).toBeNull();
      // The freed invite is immediately claimable by someone else.
      const freeCode = other.codeHash === hashInviteCode(first) ? first : second;
      await claimInvite(db, freeCode, "someone@x.at");
    }));
});
