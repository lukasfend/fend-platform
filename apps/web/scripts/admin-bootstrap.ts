import { bootstrapAdmin, createDb, normaliseEmail } from "@fend/db";

// Env comes from the process (production) or the root .env via scripts/with-env.mjs.
// apps/web is CommonJS for tsx, so no top-level await.
async function main(url: string | undefined, email: string | undefined) {
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!email) throw new Error("ADMIN_EMAIL is not set");
  const db = createDb(url, { max: 1 });
  try {
    const { id } = await bootstrapAdmin(db, email);
    console.log(`admin ready: ${normaliseEmail(email)} (${id})`);
  } finally {
    await db.$client.end();
  }
}

main(process.env.DATABASE_URL, process.env.ADMIN_EMAIL).catch((err) => {
  console.error(err);
  process.exit(1);
});
