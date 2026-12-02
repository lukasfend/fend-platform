import { describe, expect, it } from "vitest";
import { getSystemStats } from "./system-stats";

describe("getSystemStats", () => {
  it("returns numbers > 0 for memory and disk", async () => {
    const s = await getSystemStats();
    expect(s.memory.total).toBeGreaterThan(0);
    expect(s.memory.free).toBeGreaterThan(0);
    expect(s.disk.total).toBeGreaterThan(0);
    expect(s.disk.free).toBeGreaterThan(0);
    expect(s.cpuCount).toBeGreaterThan(0);
    expect(s.loadAvg).toHaveLength(3);
    expect(s.nodeVersion).toMatch(/^v\d+/);
    expect(typeof s.appVersion).toBe("string");
  });
});
