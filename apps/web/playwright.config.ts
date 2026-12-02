import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const PORT = 3100;
const E2E_DATABASE_URL = process.env.DATABASE_URL_E2E ?? "postgres://postgres:postgres@localhost:5432/fend_e2e";
export const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: BASE_URL,
    trace: "off",
    launchOptions: { executablePath: process.env.PW_CHROMIUM ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined) },
  },
  webServer: {
    command: `pnpm run dev -p ${PORT}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      DATABASE_URL_E2E: E2E_DATABASE_URL,
      BETTER_AUTH_URL: BASE_URL,
    },
  },
});
