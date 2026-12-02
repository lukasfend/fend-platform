import { runMigrations } from "../src/migrate";
import { adminClient, TEMPLATE_DB, urlFor } from "./setup";

/** Builds the migrated template database once per test run. */
export default async function setup() {
  const admin = adminClient();
  await admin.unsafe(`DROP DATABASE IF EXISTS "${TEMPLATE_DB}" WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE "${TEMPLATE_DB}"`);
  await admin.end();
  await runMigrations(urlFor(TEMPLATE_DB));
}
