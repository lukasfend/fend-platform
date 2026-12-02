import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { routing } from "./i18n/routing";

export const intlMiddleware = createMiddleware(routing);

const LOCALE_RE = /^\/([a-z]{2})(?=\/|$)/;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const m = pathname.match(LOCALE_RE);
  // Two-letter prefix that is not an active locale (e.g. /en/konto) → /de/konto
  if (m && !(routing.locales as readonly string[]).includes(m[1]!)) {
    const rest = pathname.slice(3);
    return NextResponse.redirect(new URL(`/${routing.defaultLocale}${rest}${search}`, request.url));
  }
  return intlMiddleware(request);
}

export const config = {
  matcher: ["/((?!api|admin|_next|_vercel|.*\\..*).*)"],
};
