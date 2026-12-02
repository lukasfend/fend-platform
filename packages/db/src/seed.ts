import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { user } from "./schema";
import { createPersonalWorkspace } from "./workspaces";

export async function seedUser(db: Db, input: { email: string; role?: "user" | "admin" }): Promise<{ id: string }> {
  const email = normaliseEmail(input.email);
  const [row] = await db
    .insert(user)
    .values({ id: randomUUID(), name: email.split("@")[0]!, email, emailVerified: true, role: input.role ?? "user" })
    .returning({ id: user.id });
  await createPersonalWorkspace(db, row!.id);
  return row!;
}
