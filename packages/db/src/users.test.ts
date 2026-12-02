import { describe, expect, it } from "vitest";
import { withTestDb } from "../test/setup";
import { createInvite } from "./invites";
import { seedUser } from "./seed";
import { listUsersForAdmin, setInviteQuota, UserError } from "./users";

describe("admin user functions", () => {
  it("lists users with invites used and quota", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "anna@x.at" });
      await seedUser(db, { email: "admin@x.at", role: "admin" });
      await createInvite(db, a.id);
      const rows = await listUsersForAdmin(db);
      expect(rows.map((r) => r.email)).toEqual(["admin@x.at", "anna@x.at"]);
      expect(rows.find((r) => r.email === "anna@x.at")).toMatchObject({ role: "user", invitesUsed: 1, inviteQuota: 3 });
      expect(rows[0]!.createdAt).toBeInstanceOf(Date);
    }));

  it("sets a quota between 0 and 100 only", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "anna@x.at" });
      await setInviteQuota(db, a.id, 5);
      expect((await listUsersForAdmin(db))[0]!.inviteQuota).toBe(5);
      await expect(setInviteQuota(db, a.id, 101)).rejects.toBeInstanceOf(UserError);
      await expect(setInviteQuota(db, a.id, -1)).rejects.toBeInstanceOf(UserError);
      await expect(setInviteQuota(db, a.id, 2.5)).rejects.toBeInstanceOf(UserError);
    }));
});
