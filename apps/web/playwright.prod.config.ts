import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Production smoke suite (M15): same e2e DB and specs as playwright.config.ts, but against
// `next build` + `next start` behind a local HTTPS proxy, so production-only behaviour
// (CSP without 'unsafe-eval', Secure cookie, 404 pages) is actually exercised.
const APP_PORT = 3101;
const PROXY_PORT = 3443;
const SMTP_RELAY_PORT = 1587;
const SMTP_CERT_DIR = join(tmpdir(), "fend-e2e-smtp");
const E2E_DATABASE_URL = process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e";
export const BASE_URL = `https://localhost:${PROXY_PORT}`;

const APP_ENV = {
  NODE_ENV: "production",
  DATABASE_URL: E2E_DATABASE_URL,
  DATABASE_URL_E2E: E2E_DATABASE_URL,
  // env.ts rejects production without https (the session cookie would lose its Secure flag).
  BETTER_AUTH_URL: BASE_URL,
  // Production mail requires STARTTLS. Mailpit speaks plaintext, so the relay below terminates
  // STARTTLS and forwards to Mailpit; the app trusts the relay's self-signed cert here.
  SMTP_HOST: "localhost",
  SMTP_PORT: String(SMTP_RELAY_PORT),
  NODE_EXTRA_CA_CERTS: join(SMTP_CERT_DIR, "cert.pem"),
};

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 120_000,
  workers: 1,
  // Tests tagged @prod are the smoke subset; they also run in the normal dev suite.
  grep: /@prod/,
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    trace: "off",
    launchOptions: {
      executablePath:
        process.env.PW_CHROMIUM ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined),
    },
  },
  webServer: [
    {
      // Starts before the app so the cert exists when the app reads NODE_EXTRA_CA_CERTS.
      name: "smtp starttls relay",
      command: "node scripts/smtp-starttls.mjs",
      port: SMTP_RELAY_PORT,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { SMTP_RELAY_PORT: String(SMTP_RELAY_PORT), SMTP_CERT_DIR },
    },
    {
      name: "next build + start",
      // `next build` is the slow part; 5 min covers a cold build on CI.
      command: `pnpm exec next build && pnpm exec next start -p ${APP_PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${APP_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: APP_ENV,
    },
    {
      name: "https proxy",
      command: "node scripts/https-proxy.mjs",
      url: `${BASE_URL}/api/health`,
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PROXY_PORT: String(PROXY_PORT),
        PROXY_TARGET: `http://127.0.0.1:${APP_PORT}`,
      },
    },
  ],
});
