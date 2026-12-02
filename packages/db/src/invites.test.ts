import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "../test/setup";
import {
  checkInvite,
  claimInvite,
  completeInvite,
  createInvite,
  hashInviteCode,
  InviteError,
  remainingInvites,
} from "./invites";
import { invitation, user } from "./schema";
import { seedUser } from "./seed";

const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(InviteError);
  await expect(p).rejects.toMatchObject({ code });
};

const HOUR = 60 * 60 * 1000;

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
      await claimInvite(db, code, "new@x.at");
      const n = await seedUser(db, { email: "new@x.at" });
      await completeInvite(db, "new@x.at", n.id);
      await db.update(invitation).set({ expiresAt: new Date(Date.now() - 1000) });
      expect(await remainingInvites(db, u.id)).toBe(2);
    }));

  it("keeps a redeemed invite USED and counted after the redeeming user is deleted", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "gone@x.at");
      const n = await seedUser(db, { email: "gone@x.at" });
      await completeInvite(db, "gone@x.at", n.id);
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
      expect(await checkInvite(db, code)).toEqual({ ok: false, reason: "USED" });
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

  it("completeInvite marks the claim as redeemed; the code is USED afterwards", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "New@X.at");
      const n = await seedUser(db, { email: "new@x.at" });
      await completeInvite(db, "NEW@x.at", n.id);
      const [row] = await db.select().from(invitation);
      expect(row!.redeemedById).toBe(n.id);
      expect(await checkInvite(db, code)).toEqual({ ok: false, reason: "USED" });
      await expectCode(claimInvite(db, code, "other@x.at"), "USED");
    }));

  it("treats a claim older than 1 hour without redemption and without user as unclaimed", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "crashed@x.at");
      await expectCode(claimInvite(db, code, "other@x.at"), "USED");
      await db.update(invitation).set({ claimedAt: new Date(Date.now() - HOUR - 1000) });
      expect(await checkInvite(db, code)).toEqual({ ok: true, email: null });
      await claimInvite(db, code, "other@x.at");
      const [row] = await db.select().from(invitation);
      expect(row!.claimedEmail).toBe("other@x.at");
    }));

  it("keeps a stale claim whose user exists (completeInvite failed) as USED", () =>
    withTestDb(async (db) => {
      const u = await seedUser(db, { email: "u@x.at" });
      const { code } = await createInvite(db, u.id);
      await claimInvite(db, code, "half@x.at");
      await seedUser(db, { email: "half@x.at" }); // user created, completeInvite never ran
      await db.update(invitation).set({ claimedAt: new Date(Date.now() - HOUR - 1000) });
      expect(await checkInvite(db, code)).toEqual({ ok: false, reason: "USED" });
      await expectCode(claimInvite(db, code, "other@x.at"), "USED");
    }));
});
