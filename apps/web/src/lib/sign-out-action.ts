"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

/**
 * Deletes the session row and the session cookie (nextCookies applies Better Auth's Set-Cookie inside
 * server actions), then opens the start page. A server action, so the form also works before hydration.
 */
export async function signOutAction(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/de");
}
