/**
 * Content-Security-Policy for every page (set per request in src/proxy.ts).
 * Scripts need the per-request nonce; 'strict-dynamic' lets those scripts load Next's chunks.
 * style-src keeps 'unsafe-inline': shadcn's ChartStyle and Radix inject inline styles.
 * `dev` adds 'unsafe-eval', which React needs in development only (Next.js CSP guide).
 */
export function buildCsp(nonce: string, opts: { dev?: boolean } = {}): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/** A fresh, unguessable nonce (128 bits, base64). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
