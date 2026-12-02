import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

describe("proxy", () => {
  // M2: malformed percent-encoding made next-intl throw (URIError) → 500 in production.
  it.each(["/%ZZ", "/konto%ZZ", "/de/%E0%A4%A"])("answers 400 with CSP for malformed encoding: %s", async (path) => {
    const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(res.status).toBe(400);
    expect(res.headers.get("content-security-policy")).toContain("default-src");
  });

  it("still redirects a path without locale", async () => {
    const res = await proxy(new NextRequest("http://localhost:3000/konto"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/de/konto");
  });
});
