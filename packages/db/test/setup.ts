import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { createDb, type Db } from "../src/client";

const baseUrl = process.env.DATABASE_URL_TEST ?? "postgres://postgres:postgres@localhost:5432/fend_test";
export const TEMPLATE_DB = "fend_test_tpl";

export function urlFor(dbName: string): string {
  const u = new URL(baseUrl);
  u.pathname = `/${dbName}`;
  return u.toString();
}

/** Admin connection to the maintenance DB named in DATABASE_URL_TEST. */
export function adminClient() {
  return postgres(baseUrl, { max: 1, onnotice: () => {} });
}

/** Runs fn against a fresh database cloned from the migrated template; dropped afterwards. */
export async function withTestDb(fn: (db: Db) => Promise<void>): Promise<void> {
  const name = `fend_t_${randomBytes(6).toString("hex")}`;
  const admin = adminClient();
  await admin.unsafe(`CREATE DATABASE "${name}" TEMPLATE "${TEMPLATE_DB}"`);
  const db = createDb(urlFor(name));
  try {
    await fn(db);
  } finally {
    await db.$client.end();
    await admin.unsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
  }
}
