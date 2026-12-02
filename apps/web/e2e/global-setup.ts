import { execSync } from "node:child_process";

/** Resets and seeds the e2e database before the suite runs. */
export default function globalSetup() {
  execSync("pnpm run e2e:seed", { cwd: `${__dirname}/..`, stdio: "inherit" });
}
