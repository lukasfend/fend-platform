// Runs a command with the monorepo root .env loaded. Variables already set in the
// environment win (e.g. DATABASE_URL from Playwright). Missing .env is fine (production).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // no root .env
}

const [cmd, ...args] = process.argv.slice(2);
// Windows: package bins are .cmd shims, which spawn only finds through a shell.
const child = spawn(cmd, args, { stdio: "inherit", env: process.env, shell: process.platform === "win32" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 1)));
