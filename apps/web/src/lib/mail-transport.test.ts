import { describe, expect, it } from "vitest";
import { transportOptions } from "./mail";

const smtp = { SMTP_HOST: "smtp.example.eu", SMTP_PORT: 587, SMTP_USER: "u", SMTP_PASS: "p" };

describe("transportOptions", () => {
  it("requires STARTTLS on non-465 ports in production", () => {
    expect(transportOptions(smtp, "production")).toMatchObject({ secure: false, requireTLS: true, auth: { user: "u", pass: "p" } });
  });

  it("uses implicit TLS on port 465 (no STARTTLS needed)", () => {
    const o = transportOptions({ ...smtp, SMTP_PORT: 465 }, "production");
    expect(o).toMatchObject({ secure: true });
    expect(o.requireTLS).toBeFalsy();
  });

  it("does not require TLS in development (Mailpit), and omits auth without a user", () => {
    const o = transportOptions({ ...smtp, SMTP_PORT: 1025, SMTP_USER: "", SMTP_PASS: "" }, "development");
    expect(o.requireTLS).toBeFalsy();
    expect(o.auth).toBeUndefined();
  });
});
