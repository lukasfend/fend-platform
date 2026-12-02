"use server";
import { addMember, createGroup, removeMember, type Role } from "@fend/db";
import { revalidatePath } from "next/cache";
import { errorKey, type ActionResult } from "@/lib/action-result";
import { getDb } from "@/lib/db";
import { getSession } from "@/lib/session";

const ROLES: readonly Role[] = ["owner", "editor", "viewer"];

async function run(fn: (userId: string) => Promise<unknown>): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "FORBIDDEN" };
  try {
    await fn(session.user.id);
    revalidatePath("/[locale]/konto/gruppen", "page");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: errorKey(e) };
  }
}

export async function createGroupAction(name: string): Promise<ActionResult> {
  return run((uid) => createGroup(getDb(), uid, String(name)));
}

export async function addMemberAction(workspaceId: string, email: string, role: string): Promise<ActionResult> {
  if (!ROLES.includes(role as Role)) return { ok: false, error: "UNKNOWN" };
  return run((uid) => addMember(getDb(), uid, String(workspaceId), String(email), role as Role));
}

export async function removeMemberAction(workspaceId: string, userId: string): Promise<ActionResult> {
  return run((uid) => removeMember(getDb(), uid, String(workspaceId), String(userId)));
}
