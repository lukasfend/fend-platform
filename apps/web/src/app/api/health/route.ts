import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Liveness + DB check for Coolify and Playwright. Leaks no details beyond up/down. */
export async function GET(): Promise<Response> {
  try {
    await getDb().$client`SELECT 1 AS ok`;
    return Response.json({ status: "ok", db: "ok" });
  } catch (e) {
    console.error(`health: database check failed: ${e instanceof Error ? e.message : String(e)}`);
    return Response.json({ status: "error", db: "down" }, { status: 503 });
  }
}
