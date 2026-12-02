import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { user } from "./schema";
import { createPersonalWorkspace } from "./workspaces";

export async function seedUser(
  db: Db,
  input: { email: string; role?: "user" | "admin"; createdAt?: Date },
): Promise<{ id: string }> {
  const email = normaliseEmail(input.email);
  const [row] = await db
    .insert(user)
    .values({ id: randomUUID(), name: email.split("@")[0]!, email, emailVerified: true, role: input.role ?? "user", createdAt: input.createdAt })
    .returning({ id: user.id });
  await createPersonalWorkspace(db, row!.id);
  return row!;
}

/** Makes `email` a platform admin: promotes an existing user or creates one (with personal workspace). Idempotent. */
export async function bootstrapAdmin(db: Db, email: string): Promise<{ id: string }> {
  const normalised = normaliseEmail(email);
  const [existing] = await db
    .update(user)
    .set({ role: "admin" })
    .where(eq(user.email, normalised))
    .returning({ id: user.id });
  if (existing) return existing;
  return seedUser(db, { email: normalised, role: "admin" });
}
