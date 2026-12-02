import { describe, expect, it } from "vitest";
import { assertE2eDatabaseName, e2eDatabaseFromUrl } from "./e2e-guard";

describe("e2e seed guard", () => {
  it("accepts a plain URL to a database ending in _e2e", () => {
    expect(e2eDatabaseFromUrl("postgres://postgres:postgres@localhost:5432/fend_e2e")).toBe("fend_e2e");
  });

  it("rejects other databases and URLs with search params", () => {
    expect(() => e2eDatabaseFromUrl("postgres://postgres:postgres@localhost:5432/fend")).toThrow(/_e2e/);
    expect(() => e2eDatabaseFromUrl("postgres://localhost:5432/fend_e2e?options=-c%20search_path%3Dx")).toThrow(
      /search params/,
    );
    expect(() => e2eDatabaseFromUrl("postgres://localhost:5432/fend_e2e?dbname=fend")).toThrow(/search params/);
  });

  it("checks the database the connection actually landed in", () => {
    expect(() => assertE2eDatabaseName("fend")).toThrow(/_e2e/);
    expect(() => assertE2eDatabaseName("fend_e2e")).not.toThrow();
  });
});
