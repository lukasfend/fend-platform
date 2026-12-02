# Fend

EU-hosted tool platform (fend.software). One account for several tools: Flow (flowchart editor, Plan 2), Shot (screenshots, later), Plan (rosters, later).

- Design: `docs/specs/2026-12-02-fend-platform-design.md`
- Plan 1 (platform foundation): `docs/superpowers/plans/2026-12-02-phase1-platform-foundation.md`
- Decisions made while building Plan 1: `docs/superpowers/ledgers/2026-12-02-phase1-platform-foundation.md`
- Deployment (Hetzner + Coolify): `docs/ops/deploy.md`

## Stack

pnpm monorepo · Next.js 16.5 (App Router, `src/proxy.ts` instead of middleware) · Better Auth (magic link, invite-only) · Drizzle + PostgreSQL 17 · next-intl (`/de/...`) · shadcn/ui (zinc, accent #2563eb, Geist) · Vitest · Playwright.

```
apps/web        Next.js app (UI, auth, admin cockpit, beacon /api/v)
packages/db     Drizzle schema, migrations, domain logic (invites, workspaces, metrics)
docs/           spec, plans, ledger, ops runbook
```

## Local setup

Requirements: Node.js 22+, pnpm 10 (`corepack enable`), Docker.

1. Install dependencies.
   ```bash
   pnpm install
   ```
2. Copy the environment file.
   ```bash
   cp .env.example .env
   ```
3. Start PostgreSQL 17 and Mailpit. This also creates the databases `fend_test` and `fend_e2e`.
   ```bash
   pnpm services:up
   ```
4. Apply migrations to the dev database.
   ```bash
   pnpm db:migrate
   ```
5. Create the admin user (`ADMIN_EMAIL` from `.env`).
   ```bash
   pnpm admin:bootstrap
   ```
6. Start the app at http://localhost:3000/de.
   ```bash
   pnpm dev
   ```
7. Log in at http://localhost:3000/de/anmelden. The login mail arrives in Mailpit: http://localhost:8025.

## Tests

```bash
pnpm test        # unit + DB tests (need Postgres running)
pnpm e2e         # Playwright, starts its own dev server on :3100 against fend_e2e
pnpm e2e:prod    # smoke subset against next build + next start over https (needs openssl, builds first, ~3 min)
pnpm lint
pnpm typecheck
```

First Playwright run on a new machine:
```bash
pnpm --filter web exec playwright install chromium
```

If `pnpm e2e` hangs or uses stale code, stop old dev servers on port 3100 first.

## Database changes

1. Edit `packages/db/src/schema.ts`.
2. Generate a migration: `pnpm db:generate`.
3. Apply it: `pnpm db:migrate`.
4. Keep all Drizzle queries inside `packages/db` (apps/web resolves a second drizzle-orm copy whose types clash).
