import "@testing-library/jest-dom/vitest";

// Load the monorepo root .env for tests that need SMTP etc.; already-set variables win.
try {
  process.loadEnvFile("../../.env");
} catch {
  // no .env (e.g. CI provides the variables)
}
