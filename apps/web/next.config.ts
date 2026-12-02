import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (Task 10).
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  transpilePackages: ["@fend/db"],
  // Legal pages read content/legal/*.md at request time; the standalone bundle must ship them.
  outputFileTracingIncludes: { "/\\[locale\\]/*": ["./content/legal/*.md"] },
  // Without a session cookie, /admin must look like any unknown URL (root 404, full HTML without JS).
  // A config rewrite stays internal; a rewrite from proxy.ts took the forwarded https origin and broke behind TLS.
  // requireAdmin() still guards every admin page for logged-in non-admins.
  async rewrites() {
    const missing = [
      { type: "cookie" as const, key: "better-auth.session_token" },
      { type: "cookie" as const, key: "__Secure-better-auth.session_token" },
    ];
    return {
      beforeFiles: ["/admin", "/admin/:path*"].map((source) => ({ source, missing, destination: "/api/_not-found" })),
    };
  },
  // The Content-Security-Policy carries a per-request nonce, so it is set in src/proxy.ts.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default withNextIntl(nextConfig);
