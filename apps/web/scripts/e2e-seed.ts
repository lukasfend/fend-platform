import { bootstrapAdmin, createDb, seedUser } from "@fend/db";
import { runMigrations } from "@fend/db/migrate";

/** Migrates and resets the e2e database, then seeds the fixed e2e users. Never touches another DB. */
const url = process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e";
const dbName = new URL(url).pathname.slice(1);
if (!dbName.endsWith("_e2e")) {
  throw new Error(`refusing to reset "${dbName}": e2e seed only runs against a database ending in _e2e`);
}

// apps/web is CommonJS for tsx, so no top-level await.
async function main() {
  await runMigrations(url);

  const db = createDb(url, { max: 1 });
  try {
    const tables = await db.$client<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    if (tables.length > 0) {
      const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
      await db.$client.unsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
    }
    await bootstrapAdmin(db, "admin@fend.test");
    await seedUser(db, { email: "anna@fend.test" });
    console.log(`e2e database ${dbName} reset and seeded`);
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
