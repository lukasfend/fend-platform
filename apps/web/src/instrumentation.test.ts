import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "./instrumentation";

// register() starts the retention timer; keep it from connecting to the fake DB host below.
const startRetentionTimer = vi.hoisted(() => vi.fn());
vi.mock("./lib/retention", () => ({ startRetentionTimer }));

const valid = {
  DATABASE_URL: "postgres://u:p@db:5432/fend",
  BETTER_AUTH_SECRET: "s".repeat(40),
  BETTER_AUTH_URL: "https://fend.software",
  SMTP_HOST: "smtp.example.eu",
  SMTP_PORT: "587",
  MAIL_FROM: "Fend <login@fend.software>",
  NODE_ENV: "production",
};

function stub(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
}

describe("instrumentation register()", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("fails server start on an invalid production env (Node runtime)", async () => {
    stub({ ...valid, NEXT_RUNTIME: "nodejs", BETTER_AUTH_URL: "http://fend.software" });
    await expect(register()).rejects.toThrow(/BETTER_AUTH_URL/);
  });

  it("passes on a valid production env", async () => {
    stub({ ...valid, NEXT_RUNTIME: "nodejs" });
    await expect(register()).resolves.toBeUndefined();
    expect(startRetentionTimer).toHaveBeenCalledTimes(1);
  });

  it("does not parse env in the edge runtime or during next build", async () => {
    stub({ ...valid, NEXT_RUNTIME: "edge", BETTER_AUTH_URL: "http://fend.software" });
    await expect(register()).resolves.toBeUndefined();
    stub({ ...valid, NEXT_RUNTIME: "nodejs", NEXT_PHASE: "phase-production-build", BETTER_AUTH_URL: "x" });
    await expect(register()).resolves.toBeUndefined();
  });
});
