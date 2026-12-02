/**
 * Mail scanners (e.g. Microsoft Safe Links) fetch every link in a mail, which would use up a single-use
 * magic-link token. So the mail links to a confirm page that never verifies on GET; its button sends
 * the browser to Better Auth's verify endpoint.
 */
export const MAGIC_LINK_VERIFY_PATH = "/api/auth/magic-link/verify";

const VERIFY_PARAMS = ["token", "callbackURL", "newUserCallbackURL", "errorCallbackURL"] as const;

/** Rewrites Better Auth's verify URL (the `url` passed to sendMagicLink) to the confirm page, same origin and query. */
export function confirmPageUrl(verifyUrl: string, locale: string): string {
  const verify = new URL(verifyUrl);
  const confirm = new URL(`/${locale}/anmelden/bestaetigen`, verify.origin);
  verify.searchParams.forEach((value, key) => confirm.searchParams.set(key, value));
  return confirm.toString();
}

/** The confirm page's search params, reduced to what the verify endpoint accepts. */
export function verifyParams(search: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of VERIFY_PARAMS) {
    const value = search[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) out[key] = first;
  }
  return out;
}
