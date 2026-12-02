import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startRetentionTimer } from "./retention";

const HOUR = 60 * 60 * 1000;

describe("startRetentionTimer", () => {
  let stop: (() => void) | undefined;

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    stop?.();
    stop = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("runs once immediately, again after one hour and not before", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    stop = startRetentionTimer(run);

    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(HOUR - 1);
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("logs a failing run and still runs on the next tick", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(undefined);
    stop = startRetentionTimer(run);

    await vi.advanceTimersByTimeAsync(0);
    expect(error).toHaveBeenCalledWith("retention: run failed", "db down");

    await vi.advanceTimersByTimeAsync(HOUR);
    expect(run).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("does not start a second timer when called twice", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    stop = startRetentionTimer(run);
    const stopAgain = startRetentionTimer(run);

    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(run).toHaveBeenCalledTimes(2);

    // The second call hands back the running timer's stop function.
    stopAgain();
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("stops further runs after the stop function is called", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    stop = startRetentionTimer(run, { intervalMs: 1000 });

    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(2);

    stop();
    stop = undefined;
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
