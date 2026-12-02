/** Guards for scripts/e2e-seed.ts, which truncates every table: only ever run against a *_e2e database. */
export function assertE2eDatabaseName(name: string): void {
  if (!name.endsWith("_e2e")) {
    throw new Error(`refusing to reset "${name}": e2e seed only runs against a database ending in _e2e`);
  }
}

/** Database name from the URL path; URLs with search params are rejected (they can redirect the connection). */
export function e2eDatabaseFromUrl(url: string): string {
  const u = new URL(url);
  if (u.search) throw new Error("refusing e2e database URL with search params");
  const name = decodeURIComponent(u.pathname.slice(1));
  assertE2eDatabaseName(name);
  return name;
}
