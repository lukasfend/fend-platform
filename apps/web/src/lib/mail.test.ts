import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sendMail } from "./mail";

const MAILPIT = process.env.MAILPIT_API ?? "http://localhost:8025/api/v1";

describe("sendMail", () => {
  it("delivers a message via SMTP (Mailpit)", async () => {
    const to = `mailtest-${randomBytes(6).toString("hex")}@fend.test`;
    await sendMail({ to, subject: "Testbetreff", text: "Hallo Welt" });

    const res = await fetch(`${MAILPIT}/messages`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as { messages: { To: { Address: string }[]; Subject: string }[] };
    const msg = body.messages.find((m) => m.To.some((t) => t.Address === to));
    expect(msg).toBeDefined();
    expect(msg!.Subject).toBe("Testbetreff");
  });
});
