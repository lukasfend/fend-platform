import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

export type AppSession = { user: { id: string; email: string; role: "user" | "admin" } };

export async function getSession(): Promise<AppSession | null> {
  // Read headers first: it marks the route dynamic before auth (and env) is touched.
  const requestHeaders = await headers();
  const result = await auth.api.getSession({ headers: requestHeaders });
  if (!result) return null;
  const { id, email, role } = result.user as { id: string; email: string; role?: string };
  return { user: { id, email, role: role === "admin" ? "admin" : "user" } };
}

/** Returns the session or redirects to the login page of the given locale. */
export async function requireUser(locale: string): Promise<AppSession> {
  const s = await getSession();
  if (!s) redirect(`/${locale}/anmelden`);
  return s;
}
