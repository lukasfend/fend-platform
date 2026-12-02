import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { normaliseEmail } from "./email";
import { user } from "./schema";

type Conn = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Id of the user with this email (normalised), or null. */
export async function findUserIdByEmail(db: Conn, email: string): Promise<string | null> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, normaliseEmail(email)));
  return row?.id ?? null;
}
