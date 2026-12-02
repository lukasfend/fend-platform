import { describe, expect, it } from "vitest";
import { confirmPageUrl, MAGIC_LINK_VERIFY_PATH, verifyParams } from "./magic-link-url";

describe("confirmPageUrl", () => {
  it("points the mailed link at the confirm page and carries Better Auth's query over", () => {
    const verify =
      "https://fend.software/api/auth/magic-link/verify?token=abcDEF&callbackURL=%2Fde%2Fkonto&errorCallbackURL=%2Fde%2Fanmelden";
    const url = new URL(confirmPageUrl(verify, "de"));
    expect(url.origin).toBe("https://fend.software");
    expect(url.pathname).toBe("/de/anmelden/bestaetigen");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      token: "abcDEF",
      callbackURL: "/de/konto",
      errorCallbackURL: "/de/anmelden",
    });
    expect(new URL(verify).pathname).toBe(MAGIC_LINK_VERIFY_PATH);
  });
});

describe("verifyParams", () => {
  it("keeps only the verify endpoint's parameters, as strings", () => {
    expect(
      verifyParams({ token: "t", callbackURL: "/de/konto", newUserCallbackURL: ["/a", "/b"], evil: "x" }),
    ).toEqual({ token: "t", callbackURL: "/de/konto", newUserCallbackURL: "/a" });
    expect(verifyParams({})).toEqual({});
  });
});
