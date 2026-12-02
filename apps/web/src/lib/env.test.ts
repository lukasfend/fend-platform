import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const base = {
  DATABASE_URL: "postgres://u:p@db:5432/fend",
  BETTER_AUTH_SECRET: "s".repeat(40),
  BETTER_AUTH_URL: "https://fend.software",
  SMTP_HOST: "smtp.example.eu",
  SMTP_PORT: "587",
  MAIL_FROM: "Fend <login@fend.software>",
};

describe("parseEnv", () => {
  it("accepts a valid production environment without ADMIN_EMAIL", () => {
    const env = parseEnv({ ...base, NODE_ENV: "production" });
    expect(env.SMTP_PORT).toBe(587);
    expect(env.ADMIN_EMAIL).toBeUndefined();
  });

  it("rejects http BETTER_AUTH_URL in production but allows it in development", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", BETTER_AUTH_URL: "http://fend.software" })).toThrow(
      /BETTER_AUTH_URL/,
    );
    expect(parseEnv({ ...base, NODE_ENV: "development", BETTER_AUTH_URL: "http://localhost:3000" }).BETTER_AUTH_URL).toBe(
      "http://localhost:3000",
    );
  });

  it("rejects the .env.example placeholder secret in production", () => {
    const placeholder = "change-me-32-chars-minimum-xxxxxxxx";
    expect(() => parseEnv({ ...base, NODE_ENV: "production", BETTER_AUTH_SECRET: placeholder })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
    expect(parseEnv({ ...base, NODE_ENV: "development", BETTER_AUTH_SECRET: placeholder }).BETTER_AUTH_SECRET).toBe(
      placeholder,
    );
  });

  it("still validates ADMIN_EMAIL when it is set", () => {
    expect(() => parseEnv({ ...base, ADMIN_EMAIL: "not-an-email" })).toThrow();
  });
});
