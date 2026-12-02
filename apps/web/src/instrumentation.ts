/** Runs once when a Next.js server instance starts, before it handles requests. */
export async function register(): Promise<void> {
  // env.ts is Node-only; `next build` runs without secrets (env stays lazy there, see lib/env.ts).
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  // Parse eagerly so a bad production config stops the server at boot, not at the first login.
  const { parseEnv } = await import("./lib/env");
  parseEnv(process.env);
}
