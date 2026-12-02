import "server-only";
import { createDb, type Db } from "@fend/db";
import { env } from "./env";

const globalForDb = globalThis as unknown as { fendDb?: Db };

/** One pooled client per process; cached on globalThis so dev reloads don't leak connections. */
export function getDb(): Db {
  globalForDb.fendDb ??= createDb(env.DATABASE_URL);
  return globalForDb.fendDb;
}
