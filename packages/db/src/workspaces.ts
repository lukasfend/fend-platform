import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { membership, user, workspace, type Workspace } from "./schema";

export type Role = "owner" | "editor" | "viewer";
export type Action = "read" | "write" | "manage";
export type WorkspaceErrorCode = "INVALID_NAME" | "PERSONAL" | "USER_NOT_FOUND" | "LAST_OWNER" | "FORBIDDEN" | "NOT_MEMBER";

export class WorkspaceError extends Error {
  constructor(public readonly code: WorkspaceErrorCode) {
    super(code);
    this.name = "WorkspaceError";
  }
}

const ALLOWED: Record<Role, readonly Action[]> = {
  owner: ["read", "write", "manage"],
  editor: ["read", "write"],
  viewer: ["read"],
};

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Conn = Db | Tx;

async function roleOf(
  db: Conn,
  userId: string,
  workspaceId: string,
  lock?: "update" | "share",
): Promise<Role | null> {
  const query = db
    .select({ role: membership.role })
    .from(membership)
    .where(and(eq(membership.workspaceId, workspaceId), eq(membership.userId, userId)));
  const [row] = lock ? await query.for(lock) : await query;
  return row?.role ?? null;
}

export async function can(db: Db, userId: string, workspaceId: string, action: Action): Promise<boolean> {
  const role = await roleOf(db, userId, workspaceId);
  return role !== null && ALLOWED[role].includes(action);
}

export async function createPersonalWorkspace(db: Db, userId: string): Promise<Workspace> {
  return db.transaction(async (tx) => {
    // Serialise per user so concurrent calls cannot create two personal workspaces.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
    const [existing] = await tx
      .select({ ws: workspace })
      .from(workspace)
      .innerJoin(membership, eq(membership.workspaceId, workspace.id))
      .where(and(eq(membership.userId, userId), eq(workspace.kind, "personal")));
    if (existing) return existing.ws;
    const [ws] = await tx.insert(workspace).values({ name: "Persönlich", kind: "personal" }).returning();
    await tx.insert(membership).values({ workspaceId: ws!.id, userId, role: "owner" });
    return ws!;
  });
}

/**
 * Repair on demand: creates the personal workspace if the user has none (e.g. the sign-up follow-up
 * step failed). The common case is one unlocked read; only a missing workspace takes the user-row lock.
 */
export async function ensurePersonalWorkspace(db: Db, userId: string): Promise<void> {
  const [existing] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .innerJoin(membership, eq(membership.workspaceId, workspace.id))
    .where(and(eq(membership.userId, userId), eq(workspace.kind, "personal")))
    .limit(1);
  if (!existing) await createPersonalWorkspace(db, userId);
}

export async function createGroup(db: Db, ownerId: string, name: string): Promise<Workspace> {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 60) throw new WorkspaceError("INVALID_NAME");
  return db.transaction(async (tx) => {
    const [ws] = await tx.insert(workspace).values({ name: trimmed, kind: "group" }).returning();
    await tx.insert(membership).values({ workspaceId: ws!.id, userId: ownerId, role: "owner" });
    return ws!;
  });
}

/**
 * Checks that `actorId` may manage the group and takes the locks that make the check race-free.
 *
 * Every membership mutation of a group goes through this lock first, so mutators of the same
 * workspace are serialised: a concurrent owner removal that commits before this call runs is visible
 * to the role check below. The actor's membership row is also locked (FOR UPDATE), because a removal
 * from a transaction that does NOT take the workspace lock would otherwise stay invisible: the locked
 * read blocks on the uncommitted delete and re-checks the row after it commits.
 */
async function assertManageableGroup(tx: Tx, actorId: string, workspaceId: string) {
  const [ws] = await tx.select().from(workspace).where(eq(workspace.id, workspaceId)).for("no key update"); // serialises mutators without blocking FK inserts (documents)
  if (!ws) throw new WorkspaceError("FORBIDDEN");
  if ((await roleOf(tx, actorId, workspaceId, "update")) !== "owner") throw new WorkspaceError("FORBIDDEN");
  if (ws.kind === "personal") throw new WorkspaceError("PERSONAL");
}

/** Locks all memberships of the workspace and returns the owner count after the change. */
async function ownersAfter(tx: Tx, workspaceId: string, userId: string, newRole: Role | null): Promise<number> {
  const rows = await tx.select().from(membership).where(eq(membership.workspaceId, workspaceId)).for("update");
  return rows.filter((r) => (r.userId === userId ? newRole : r.role) === "owner").length;
}

export async function addMember(db: Db, actorId: string, workspaceId: string, email: string, role: Role): Promise<void> {
  await db.transaction(async (tx) => {
    await assertManageableGroup(tx, actorId, workspaceId);
    const [target] = await tx.select({ id: user.id }).from(user).where(eq(user.email, normaliseEmail(email)));
    if (!target) throw new WorkspaceError("USER_NOT_FOUND");
    // An existing member gets a role change here: apply the same last-owner rule as setRole.
    // ownersAfter locks the membership rows; for a new member the count only grows.
    if ((await ownersAfter(tx, workspaceId, target.id, role)) === 0) throw new WorkspaceError("LAST_OWNER");
    await tx
      .insert(membership)
      .values({ workspaceId, userId: target.id, role })
      .onConflictDoUpdate({ target: [membership.workspaceId, membership.userId], set: { role } });
  });
}

export async function setRole(db: Db, actorId: string, workspaceId: string, userId: string, role: Role): Promise<void> {
  await db.transaction(async (tx) => {
    await assertManageableGroup(tx, actorId, workspaceId);
    if ((await roleOf(tx, userId, workspaceId)) === null) throw new WorkspaceError("NOT_MEMBER");
    if ((await ownersAfter(tx, workspaceId, userId, role)) === 0) throw new WorkspaceError("LAST_OWNER");
    await tx.update(membership).set({ role }).where(and(eq(membership.workspaceId, workspaceId), eq(membership.userId, userId)));
  });
}

export async function removeMember(db: Db, actorId: string, workspaceId: string, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [ws] = await tx.select().from(workspace).where(eq(workspace.id, workspaceId));
    if (ws?.kind === "personal") throw new WorkspaceError("LAST_OWNER");
    await assertManageableGroup(tx, actorId, workspaceId);
    if ((await ownersAfter(tx, workspaceId, userId, null)) === 0) throw new WorkspaceError("LAST_OWNER");
    await tx.delete(membership).where(and(eq(membership.workspaceId, workspaceId), eq(membership.userId, userId)));
  });
}

export async function listWorkspaces(db: Db, userId: string): Promise<Array<Workspace & { role: Role }>> {
  const rows = await db
    .select({ ws: workspace, role: membership.role })
    .from(membership)
    .innerJoin(workspace, eq(workspace.id, membership.workspaceId))
    .where(eq(membership.userId, userId))
    .orderBy(workspace.kind, workspace.createdAt);
  // enum order: personal before group
  return rows.map((r) => ({ ...r.ws, role: r.role }));
}

const ROLE_ORDER: Record<Role, number> = { owner: 0, editor: 1, viewer: 2 };

export async function listMembers(db: Db, workspaceId: string): Promise<Array<{ userId: string; email: string; role: Role }>> {
  const rows = await db
    .select({ userId: membership.userId, email: user.email, role: membership.role })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(eq(membership.workspaceId, workspaceId))
    .orderBy(user.email);
  return rows.sort((x, y) => ROLE_ORDER[x.role] - ROLE_ORDER[y.role]);
}
