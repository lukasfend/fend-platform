"use server";
import { createInvite, InviteError, listUsersForAdmin, setInviteQuota, UserError } from "@fend/db";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/session";

export async function adminCreateInvite(email?: string): Promise<ActionResult<{ url: string }>> {
  const { user } = await requireAdmin();
  try {
    const { code } = await createInvite(getDb(), user.id, email ? { email } : {});
    return { ok: true, data: { url: `${env.BETTER_AUTH_URL}/de/einladung/${code}` } };
  } catch (e) {
    if (e instanceof InviteError) return { ok: false, error: e.code };
    throw e;
  }
}

export async function adminSetQuota(userId: string, quota: number): Promise<ActionResult> {
  await requireAdmin();
  try {
    await setInviteQuota(getDb(), String(userId), Number(quota));
    revalidatePath("/admin/nutzer");
    return { ok: true, data: undefined };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.code };
    throw e;
  }
}

export async function adminListUsers() {
  await requireAdmin();
  return listUsersForAdmin(getDb());
}
