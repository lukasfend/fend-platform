import { ensurePersonalWorkspace } from "@fend/db";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "./auth";
import { getDb } from "./db";

export type AppSession = { user: { id: string; email: string; role: "user" | "admin" } };

export async function getSession(): Promise<AppSession | null> {
  // Read headers first: it marks the route dynamic before auth (and env) is touched.
  const requestHeaders = await headers();
  const result = await auth.api.getSession({ headers: requestHeaders });
  if (!result) return null;
  const { id, email, role } = result.user as { id: string; email: string; role?: string };
  return { user: { id, email, role: role === "admin" ? "admin" : "user" } };
}

/**
 * Returns the session or redirects to the login page of the given locale. Also repairs a missing
 * personal workspace (the sign-up step that creates it runs after the user insert and may fail).
 */
export async function requireUser(locale: string): Promise<AppSession> {
  const s = await getSession();
  if (!s) redirect(`/${locale}/anmelden`);
  await ensurePersonalWorkspace(getDb(), s.user.id);
  return s;
}

/** Admin-only pages: anyone else (anonymous or non-admin) gets a plain 404 so the area stays hidden. */
export async function requireAdmin(): Promise<AppSession> {
  const s = await getSession();
  if (!s || s.user.role !== "admin") notFound();
  return s;
}
