import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { buildCsp, createNonce } from "./lib/csp";

export const intlMiddleware = createMiddleware(routing);

const LOCALE_RE = /^\/([a-z]{2})(?=\/|$)/;

/** Locale routing for page URLs (everything outside /api, /admin and /_next). */
function routeLocale(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const m = pathname.match(LOCALE_RE);
  // Two-letter prefix that is not an active locale (e.g. /en/konto) → /de/konto
  if (m && !(routing.locales as readonly string[]).includes(m[1]!)) {
    const rest = pathname.slice(3);
    return NextResponse.redirect(new URL(`/${routing.defaultLocale}${rest}${search}`, request.url));
  }
  return intlMiddleware(request);
}

function isDecodable(pathname: string): boolean {
  try {
    decodeURIComponent(pathname);
    return true;
  } catch {
    return false;
  }
}

// /_next/* besides static and image (e.g. the dev HMR socket) must never get a locale prefix either.
const isUnlocalised = (pathname: string) => /^\/(api|admin|_next)(\/|$)/.test(pathname);

/**
 * Per-request nonce CSP. Next.js reads the nonce from the request's Content-Security-Policy header and puts
 * it on its own scripts; layouts read `x-nonce` for next-themes' inline script.
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV !== "production" });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);

  // Malformed percent-encoding (/%ZZ) made next-intl throw a URIError → 500 in production. Answer 400.
  if (!isDecodable(request.nextUrl.pathname)) {
    return new NextResponse("Bad Request", { status: 400, headers: { "Content-Security-Policy": csp } });
  }

  const response = isUnlocalised(request.nextUrl.pathname)
    ? NextResponse.next({ request: { headers } })
    : routeLocale(new NextRequest(request, { headers }));
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Skip only real static files: build assets, image optimisation and the file types we serve from
  // public/ or app/ (robots.txt, favicon.ico, …). Everything else — including /de/x.y — gets the CSP.
  matcher: [
    "/((?!_next/static|_next/image|_vercel|.*\\.(?:ico|png|jpe?g|svg|webp|gif|txt|xml|webmanifest|woff2?|css|js|map)$).*)",
  ],
};
