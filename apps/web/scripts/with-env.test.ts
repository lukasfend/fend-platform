import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("./with-env.mjs", import.meta.url));

describe("with-env", () => {
  // On Windows, local bins are .cmd shims (tsx.cmd); spawn without a shell cannot find them.
  it("runs a package bin from node_modules/.bin", () => {
    const out = execFileSync(process.execPath, [script, "tsx", "--version"], { encoding: "utf8" });
    expect(out).toMatch(/tsx v\d+/);
  });
});
