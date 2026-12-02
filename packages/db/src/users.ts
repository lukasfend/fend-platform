import { eq } from "drizzle-orm";
import { usedCount } from "./invites";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { user } from "./schema";

type Conn = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Id of the user with this email (normalised), or null. */
export async function findUserIdByEmail(db: Conn, email: string): Promise<string | null> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, normaliseEmail(email)));
  return row?.id ?? null;
}

export class UserError extends Error {
  constructor(public readonly code: "INVALID_QUOTA" | "NOT_FOUND") {
    super(code);
    this.name = "UserError";
  }
}

export type AdminUserRow = {
  id: string;
  email: string;
  role: "user" | "admin";
  createdAt: Date;
  lastLoginAt: Date | null;
  inviteQuota: number;
  invitesUsed: number;
  workspaces: number;
};

/** All users for the admin table, sorted by email. Fine for the expected few hundred users. */
export async function listUsersForAdmin(db: Db): Promise<AdminUserRow[]> {
  const rows = await db.$client<
    { id: string; email: string; role: "user" | "admin"; created_at: string; last_login_at: string | null; invite_quota: number; workspaces: number }[]
  >`
    SELECT u.id, u.email, u.role, u.created_at, u.invite_quota,
      (SELECT max(s.created_at) FROM session s WHERE s.user_id = u.id) AS last_login_at,
      (SELECT count(*)::int FROM membership m WHERE m.user_id = u.id) AS workspaces
    FROM "user" u ORDER BY u.email`;
  const now = new Date();
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      email: r.email,
      role: r.role,
      createdAt: new Date(r.created_at),
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at) : null,
      inviteQuota: r.invite_quota,
      workspaces: r.workspaces,
      invitesUsed: await usedCount(db, r.id, now),
    })),
  );
}

export async function setInviteQuota(db: Db, userId: string, quota: number): Promise<void> {
  if (!Number.isInteger(quota) || quota < 0 || quota > 100) throw new UserError("INVALID_QUOTA");
  const res = await db.update(user).set({ inviteQuota: quota }).where(eq(user.id, userId)).returning({ id: user.id });
  if (res.length === 0) throw new UserError("NOT_FOUND");
}
