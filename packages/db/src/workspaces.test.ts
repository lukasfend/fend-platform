import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "../test/setup";
import { membership, workspace } from "./schema";
import { seedUser } from "./seed";
import {
  addMember,
  can,
  createGroup,
  createPersonalWorkspace,
  ensurePersonalWorkspace,
  listWorkspaces,
  removeMember,
  setRole,
  WorkspaceError,
  type Action,
  type Role,
} from "./workspaces";

const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(WorkspaceError);
  await expect(p).rejects.toMatchObject({ code });
};

/** Rejects after `ms` so a test waiting on a blocked database call cannot hang forever. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    timer.unref?.();
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

describe("workspaces", () => {
  it("seedUser creates exactly one personal workspace owned by the user", () =>
    withTestDb(async (db) => {
      const { id } = await seedUser(db, { email: "anna@example.at" });
      const list = await listWorkspaces(db, id);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ kind: "personal", name: "Persönlich", role: "owner" });
      await createPersonalWorkspace(db, id); // idempotent
      expect(await listWorkspaces(db, id)).toHaveLength(1);
    }));

  it("ensurePersonalWorkspace repairs a user without one, exactly once under parallel calls", () =>
    withTestDb(async (db) => {
      const { id } = await seedUser(db, { email: "repair@example.at" });
      await db.delete(workspace); // e.g. the sign-up follow-up step failed
      expect(await listWorkspaces(db, id)).toHaveLength(0);
      await Promise.all([ensurePersonalWorkspace(db, id), ensurePersonalWorkspace(db, id)]);
      const list = await listWorkspaces(db, id);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ kind: "personal", role: "owner" });
      await ensurePersonalWorkspace(db, id);
      expect(await listWorkspaces(db, id)).toHaveLength(1);
    }));

  it("applies the permission matrix", () =>
    withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@x.at" });
      const g = await createGroup(db, owner.id, "Station 3");
      const users: Record<Role, string> = { owner: owner.id, editor: "", viewer: "" };
      for (const role of ["editor", "viewer"] as const) {
        const u = await seedUser(db, { email: `${role}@x.at` });
        await addMember(db, owner.id, g.id, `${role}@x.at`, role);
        users[role] = u.id;
      }
      const outsider = await seedUser(db, { email: "out@x.at" });
      const expected: Record<Role, Record<Action, boolean>> = {
        owner: { read: true, write: true, manage: true },
        editor: { read: true, write: true, manage: false },
        viewer: { read: true, write: false, manage: false },
      };
      for (const role of ["owner", "editor", "viewer"] as const)
        for (const action of ["read", "write", "manage"] as const)
          expect(await can(db, users[role], g.id, action), `${role}/${action}`).toBe(expected[role][action]);
      for (const action of ["read", "write", "manage"] as const)
        expect(await can(db, outsider.id, g.id, action)).toBe(false);
    }));

  it("protects the last owner", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "a@x.at" });
      const b = await seedUser(db, { email: "b@x.at" });
      const g = await createGroup(db, a.id, "Team");
      await expectCode(removeMember(db, a.id, g.id, a.id), "LAST_OWNER");
      await expectCode(setRole(db, a.id, g.id, a.id, "editor"), "LAST_OWNER");
      // addMember on an existing member changes the role: same last-owner rule.
      await expectCode(addMember(db, a.id, g.id, "a@x.at", "viewer"), "LAST_OWNER");
      await addMember(db, a.id, g.id, "b@x.at", "owner");
      await removeMember(db, a.id, g.id, a.id);
      const rows = await db.select().from(membership).where(eq(membership.workspaceId, g.id));
      expect(rows.map((r) => r.userId)).toEqual([b.id]);
    }));

  it("rechecks owner authority after a concurrent removal of the actor commits", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "a@x.at" });
      const x = await seedUser(db, { email: "x@x.at" });
      await seedUser(db, { email: "someone@x.at" });
      const g = await createGroup(db, a.id, "Team");
      await addMember(db, a.id, g.id, "x@x.at", "owner");

      let attempt!: Promise<void>;
      await db.transaction(async (tx) => {
        // Owner X removes owner A; the delete stays uncommitted until the callback returns.
        await tx
          .delete(membership)
          .where(and(eq(membership.workspaceId, g.id), eq(membership.userId, a.id)));
        attempt = addMember(db, a.id, g.id, "someone@x.at", "viewer");
        // addMember must wait for the uncommitted delete to settle before it can decide.
        await new Promise((resolve) => setTimeout(resolve, 200));
        const state = await Promise.race([
          attempt.then(
            () => "settled",
            () => "settled",
          ),
          new Promise((resolve) => setTimeout(() => resolve("pending"), 50)),
        ]);
        expect(state).toBe("pending");
      });

      await expectCode(withTimeout(attempt, 3_000, "addMember after concurrent owner removal"), "FORBIDDEN");
      const rows = await db.select().from(membership).where(eq(membership.workspaceId, g.id));
      expect(rows.map((r) => r.userId)).toEqual([x.id]);
    }));

  it("rejects members on personal workspaces and finds users case-insensitively", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "a@x.at" });
      await seedUser(db, { email: "anna@example.at" });
      const [personal] = await listWorkspaces(db, a.id);
      await expectCode(addMember(db, a.id, personal!.id, "anna@example.at", "viewer"), "PERSONAL");
      const g = await createGroup(db, a.id, "Team");
      await addMember(db, a.id, g.id, "Anna@Example.at", "viewer");
      await expectCode(addMember(db, a.id, g.id, "nobody@x.at", "viewer"), "USER_NOT_FOUND");
    }));

  it("validates group names and requires manage rights", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "a@x.at" });
      await seedUser(db, { email: "v@x.at" });
      await expectCode(createGroup(db, a.id, "   "), "INVALID_NAME");
      await expectCode(createGroup(db, a.id, "x".repeat(61)), "INVALID_NAME");
      const g = await createGroup(db, a.id, "  Team  ");
      expect(g.name).toBe("Team");
      const v = await seedUser(db, { email: "v2@x.at" });
      await addMember(db, a.id, g.id, "v2@x.at", "viewer");
      await expectCode(addMember(db, v.id, g.id, "v@x.at", "viewer"), "FORBIDDEN");
    }));
});

describe("listMembers", () => {
  it("lists members with email and role, owners first", () =>
    withTestDb(async (db) => {
      const a = await seedUser(db, { email: "a@x.at" });
      await seedUser(db, { email: "b@x.at" });
      const g = await createGroup(db, a.id, "Team");
      await addMember(db, a.id, g.id, "b@x.at", "viewer");
      const { listMembers } = await import("./workspaces");
      expect(await listMembers(db, g.id)).toEqual([
        { userId: a.id, email: "a@x.at", role: "owner" },
        expect.objectContaining({ email: "b@x.at", role: "viewer" }),
      ]);
    }));
});
