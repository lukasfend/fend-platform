# Fend – notes for Claude Code

Read before working: `README.md`, the spec `docs/specs/2026-12-02-fend-platform-design.md`, and the decision ledger `docs/superpowers/ledgers/2026-12-02-phase1-platform-foundation.md`.

## Owner preferences
- Owner: DGKP in an emergency department in Innsbruck, ANP master's student. Answer in German by default (English if the owner writes English); code, identifiers and commits in English; UI copy in German with Austrian spelling and gender colon (Pflegeexpert:innen).
- Answers follow ASD-STE100: answer first, short sentences, active voice, numbered steps, exact numbers, risks before actions, the decision needed on the last line. ADHD-friendly, concise.
- For decisions, always use the AskUserQuestion tool with a recommended option first.

## Hard constraints (from the spec)
- EU-only hosting (Hetzner, Bunny, EU mail provider). No US SaaS in the data path.
- No third-party requests from the browser, no tracking cookies. Only the Better Auth session cookie. Analytics are cookieless daily aggregates (no IP, no user agent).
- Patient data is forbidden (terms page says so).
- Budget: running costs 15–20 €/month, hard cap 35 €.
- Invite-only (Phase 1) with guest mode for the editor later (Plan 2).

## Tech gotchas
- Next.js 16.5 differs from training data: read `apps/web/node_modules/next/dist/docs/` before using Next APIs. Middleware is `apps/web/src/proxy.ts` (nonce CSP + next-intl).
- Better Auth source in `apps/web/node_modules/better-auth` is the reference for options.
- All Drizzle queries live in `packages/db`. Raw SQL via `$client` returns timestamps as strings.
- The root `.env` is loaded by `apps/web/scripts/with-env.mjs` (dev, bootstrap) and `vitest.setup.ts`.
- Work TDD: failing test first. Unit: `pnpm test`. E2E: `pnpm e2e`.
- Commit/push only on a branch, never directly to `main`.
