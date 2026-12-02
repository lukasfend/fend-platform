import { describe, expect, it, vi } from "vitest";

let behaviour: "ok" | "fail" = "ok";
vi.mock("@/lib/db", () => ({
  getDb: () => ({
    $client: async () => {
      if (behaviour === "fail") throw new Error("connection refused");
      return [{ ok: 1 }];
    },
  }),
}));

describe("GET /api/health", () => {
  it("returns 200 when the database answers", async () => {
    behaviour = "ok";
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });

  it("returns 503 when the database query fails", async () => {
    behaviour = "fail";
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error", db: "down" });
  });
});
