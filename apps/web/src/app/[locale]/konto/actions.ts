"use server";
import { createInvite } from "@fend/db";
import { revalidatePath } from "next/cache";
import { errorKey, type ActionResult } from "@/lib/action-result";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";

export async function createInviteAction(): Promise<ActionResult<{ url: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "FORBIDDEN" };
  try {
    const { code } = await createInvite(getDb(), session.user.id);
    revalidatePath("/[locale]/konto", "page");
    return { ok: true, data: { url: `${env.BETTER_AUTH_URL}/de/einladung/${code}` } };
  } catch (e) {
    return { ok: false, error: errorKey(e) };
  }
}
