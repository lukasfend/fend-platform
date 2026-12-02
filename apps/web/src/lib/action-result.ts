import { InviteError, WorkspaceError } from "@fend/db";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Maps domain errors to message keys under `errors.*`; anything else becomes UNKNOWN. */
export function errorKey(e: unknown): string {
  if (e instanceof WorkspaceError || e instanceof InviteError) return e.code;
  console.error(e);
  return "UNKNOWN";
}
