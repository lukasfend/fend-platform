import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows max hits per key and window, then blocks until the window ends", () => {
    let now = 1_000_000;
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000, now: () => now });
    expect([1, 2, 3, 4].map(() => limiter.allow("a"))).toEqual([true, true, true, false]);
    expect(limiter.allow("b")).toBe(true); // other keys have their own budget
    now += 59_999;
    expect(limiter.allow("a")).toBe(false);
    now += 1;
    expect(limiter.allow("a")).toBe(true);
  });

  it("keeps at most maxKeys entries (no memory growth under a flood of keys)", () => {
    let now = 0;
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, maxKeys: 100, now: () => now });
    for (let i = 0; i < 1000; i++) limiter.allow(`ip${i}`);
    expect(limiter.size()).toBeLessThanOrEqual(100);
    now += 60_000;
    limiter.allow("fresh");
    expect(limiter.size()).toBe(1); // expired entries are swept
  });
});
