# Fend Phase 1 – Platform Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployable Next.js platform on fend.software with magic-link login, invite-only registration with quotas, workspaces with roles, an admin area, and a production setup on Hetzner + Coolify with backups. This plan ships no tool yet.

**Architecture:** pnpm monorepo. `apps/web` is the Next.js App Router app (UI, auth routes, admin). `packages/db` holds the Drizzle schema, migrations and domain functions (workspaces, invites) so the later sync server (Plan 2) can reuse them. Postgres runs on the same Hetzner server; Coolify builds the Docker image on git push.

**Tech Stack:** Node.js 22 LTS, pnpm, TypeScript (strict), Next.js (latest stable, App Router), Tailwind CSS, shadcn/ui, next-intl, Better Auth (magic-link plugin), Drizzle ORM + PostgreSQL 17, nodemailer (SMTP), Vitest, Playwright, Docker, Coolify.

**Spec:** `docs/specs/2026-12-02-fend-platform-design.md`

**Follow-up plans (not in scope):** Plan 2 – Flow editor (React Flow, Yjs, Hocuspocus, guest mode, documents, document roles, share links). Plan 3 – Templates (admin editing, public `/de/vorlagen/<slug>` pages, SEO). Note for Plan 3: the nonce CSP (Task 9) forces dynamic rendering; template pages must still be fast (cache data, not HTML).

## Global Constraints

- All hosting at EU companies only (Hetzner, Bunny, EU mail provider). No US SaaS in the data path.
- No third-party requests from the browser: no Google Fonts, no analytics, no external script CDNs. Geist via the `geist` npm package.
- Cookies: only the Better Auth session cookie (`httpOnly`, `secure`, `sameSite=lax`). No invite cookie (invites are claimed by email, Task 6 fix), no locale cookie.
- UI language German. Every page route lives under `/de/...`. Locales config: `['de']` active; `messages/en.json` exists with the same keys but is not routed.
- Design tokens: shadcn/ui base colour **zinc**, font **Geist**, accent **#2563eb**, light + dark mode.
- Roles: `owner`, `editor`, `viewer`. Platform role: `user`, `admin`.
- Invite quota default **3** per user; admins unlimited. An invite counts against the quota if it is redeemed or not yet expired. Expired, unredeemed invites do not count.
- Invite codes expire after **14 days**, single use. Magic links expire after **15 minutes**.
- Patient data is forbidden; the terms page states it.
- Monthly running cost target 15–20 €, hard cap 35 €.
- Code, identifiers, commits in English. User-facing copy in German.

## Review Focus

1. **Email case:** `Anna@Example.at` and `anna@example.at` are the same user and the same invite target. Normalise (trim + lowercase) everywhere (Tasks 3, 5, 6).
2. **Sign-up bypass:** a direct POST to the magic-link endpoint with an unknown email and no invite creates no user and sends no mail (Task 6).
3. **Concurrent redemption:** two sign-ups with one invite code at the same time → exactly one user is created (Task 6).
4. **Quota race:** a user with 1 invite left creating two in parallel → exactly one is created (Task 6).
5. **Last owner:** removing or downgrading the last `owner` of a group fails; personal workspaces never lose their owner (Task 4).
6. **URLs without or with an unknown locale:** `/konto`, `/en/konto` → redirect to `/de/konto`, never a 500 (Task 2).

---

## File Structure

```
fend-platform/
  package.json, pnpm-workspace.yaml, tsconfig.base.json, .env.example
  docker-compose.dev.yml            # postgres:17, mailpit
  docs/specs/…, docs/ops/deploy.md
  packages/db/
    src/schema.ts                   # all tables incl. Better Auth tables
    src/client.ts                   # createDb(url)
    src/email.ts                    # normaliseEmail
    src/workspaces.ts               # workspace domain functions
    src/invites.ts                  # invite domain functions
    src/seed.ts                     # seedUser, bootstrapAdmin
    src/index.ts
    drizzle.config.ts, migrations/
    test/setup.ts                   # withTestDb
  apps/web/
    Dockerfile, next.config.ts, middleware.ts
    messages/de.json, messages/en.json
    content/legal/*.md
    scripts/{admin-bootstrap.ts,e2e-seed.ts}
    src/i18n/{routing.ts,request.ts}
    src/lib/{env.ts,mail.ts,auth.ts,auth-client.ts,session.ts,csp.ts}
    src/app/api/auth/[...all]/route.ts
    src/app/api/health/route.ts
    src/app/[locale]/{layout.tsx,page.tsx}
    src/app/[locale]/anmelden/page.tsx
    src/app/[locale]/einladung/[code]/{page.tsx,actions.ts}
    src/app/[locale]/konto/{page.tsx,actions.ts}
    src/app/[locale]/konto/gruppen/{page.tsx,actions.ts}
    src/app/[locale]/{impressum,datenschutz,nutzungsbedingungen}/page.tsx
    src/app/admin/{layout.tsx,page.tsx,actions.ts}
    src/components/{logo.tsx,site-header.tsx,site-footer.tsx,theme-toggle.tsx}
    e2e/*.spec.ts
```

---

### Task 1: Monorepo scaffold, design tokens, dev services

**Files:**
- Create: root `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.env.example`, `docker-compose.dev.yml`
- Create: `apps/web` via `create-next-app` (TypeScript, Tailwind, App Router, `src/`, ESLint), then `shadcn init` (base colour zinc)
- Create: `apps/web/src/components/{logo.tsx,theme-toggle.tsx}`
- Test: `apps/web/src/components/logo.test.tsx`

**Interfaces:**
- Produces: `<Logo size?: number />` (SVG knot monogram); CSS variable `--primary` = accent; root scripts `pnpm dev`, `pnpm test`, `pnpm e2e`, `pnpm db:migrate`.

- [ ] **Step 1:** In the repository root (see handover), create the pnpm workspace with `apps/*` and `packages/*`. Commit the existing `docs/`.
- [ ] **Step 2:** Scaffold `apps/web`, run `shadcn init` with base colour zinc. Add `geist`; load `GeistSans`/`GeistMono` in the root layout.
- [ ] **Step 3:** In `globals.css` set `--primary` to `#2563eb` (as oklch) for light and dark, `--primary-foreground` white. Add `next-themes`; `ThemeToggle` switches light/dark/system.
- [ ] **Step 4: Write the failing test** `logo.test.tsx`: renders `<svg aria-label="Fend">` with two `circle` elements whose `fill` is `var(--primary)`.
- [ ] **Step 5:** Run `pnpm --filter web test` → FAIL.
- [ ] **Step 6:** Implement `Logo` from mockup logo 2 (rounded square, white "f" path, two accent circles), source `https://claude.ai/artifact/AQmhvrTYnqHjczrM7bixHp`.
- [ ] **Step 7:** Run test → PASS. `docker compose -f docker-compose.dev.yml up -d` → Postgres on 5432 (DBs `fend`, `fend_test`), Mailpit UI on 8025, SMTP on 1025.
- [ ] **Step 8:** Commit `chore: scaffold monorepo, design tokens, logo`.

### Task 2: Locale routing and hreflang (next-intl)

**Files:**
- Create: `apps/web/src/i18n/{routing.ts,request.ts}`, `apps/web/middleware.ts`, `apps/web/messages/{de.json,en.json}`
- Move: page routes under `src/app/[locale]/`
- Test: `apps/web/e2e/locale.spec.ts`

**Interfaces:**
- Produces: `routing = defineRouting({ locales: ['de'], defaultLocale: 'de', localePrefix: 'always', localeCookie: false })`; `Link`, `redirect`, `usePathname` from `src/i18n/routing.ts`; `intlMiddleware` exported from `middleware.ts` for Task 9 to wrap. Matcher excludes `/api`, `/admin`, `/_next`, static files.
- Produces: `alternatesFor(pathWithoutLocale: string): Metadata['alternates']` → canonical + `hreflang` entries for every active locale plus `x-default`.

- [ ] **Step 1: Write the failing test** `locale.spec.ts`:
  - `GET /` → final URL `/de`, status 200.
  - `GET /konto` → final URL starts with `/de/`.
  - `GET /en/konto` → final URL starts with `/de/`, status ≠ 500.
  - `/de` has `<html lang="de">` and `<link rel="alternate" hreflang="de" href=".../de">` and `hreflang="x-default"`.
  - No `NEXT_LOCALE` cookie is set.
- [ ] **Step 2:** Run `pnpm --filter web e2e locale` → FAIL.
- [ ] **Step 3:** Implement routing, middleware, `[locale]/layout.tsx` (`lang`, `NextIntlClientProvider`, `generateMetadata` uses `alternatesFor`). Unknown locale → redirect to `/de` + rest of path.
- [ ] **Step 4:** Run e2e → PASS.
- [ ] **Step 5:** Commit `feat(web): locale-prefixed routing and hreflang`.

### Task 3: Database package and schema

**Files:**
- Create: `packages/db/src/{schema.ts,client.ts,email.ts,seed.ts,index.ts}`, `packages/db/drizzle.config.ts`, `packages/db/test/setup.ts`
- Test: `packages/db/src/email.test.ts`, `packages/db/test/schema.test.ts`

**Interfaces:**
- Produces:
  - `createDb(url: string): Db`
  - `normaliseEmail(email: string): string` → trimmed, lowercase.
  - Better Auth tables, written by hand in Drizzle following the Better Auth Drizzle core schema: `user(id text pk, name text, email text unique, emailVerified boolean, image text null, createdAt, updatedAt, role text default 'user', inviteQuota integer default 3)`, `session`, `account`, `verification`. Task 5 verifies with `@better-auth/cli generate` that no column is missing.
  - `workspace(id uuid pk, name text, kind 'personal'|'group', createdAt)`
  - `membership(workspaceId fk cascade, userId fk cascade, role 'owner'|'editor'|'viewer', pk(workspaceId,userId))`
  - `invitation(id uuid pk, codeHash text unique, email text null, invitedById fk user null on delete set null, createdAt, expiresAt, claimedEmail text null, claimedAt null, redeemedById fk user null)`
  - `withTestDb(fn: (db: Db) => Promise<void>)` – fresh schema per test on `DATABASE_URL_TEST`, migrations applied.
  - `seedUser(db, { email: string; role?: 'user'|'admin' }): Promise<{ id: string }>` – inserts user (normalised email, `emailVerified: true`). Task 4 extends it to also create the personal workspace.

- [ ] **Step 1: Write the failing tests:** `normaliseEmail('  Anna@Example.AT ') === 'anna@example.at'`; `seedUser` twice with different case of the same email → second throws (unique); deleting a user cascades its memberships.
- [ ] **Step 2:** Run `pnpm --filter db test` → FAIL.
- [ ] **Step 3:** Implement; `drizzle-kit generate` creates the first migration; root script `db:migrate`.
- [ ] **Step 4:** Run tests → PASS.
- [ ] **Step 5:** Commit `feat(db): schema, client, seed helper`.

### Task 4: Workspaces and roles

**Files:**
- Create: `packages/db/src/workspaces.ts`
- Modify: `packages/db/src/seed.ts` (`seedUser` calls `createPersonalWorkspace`)
- Test: `packages/db/src/workspaces.test.ts`

**Interfaces:**
- Produces:
  - `type Role = 'owner'|'editor'|'viewer'`; `type Action = 'read'|'write'|'manage'`
  - `createPersonalWorkspace(db, userId): Promise<Workspace>` (name „Persönlich“, idempotent: returns existing)
  - `createGroup(db, ownerId, name: string): Promise<Workspace>` (trimmed, 1–60 chars, else `WorkspaceError('INVALID_NAME')`)
  - `addMember(db, actorId, workspaceId, email: string, role: Role)` – actor needs `manage`; target must exist (`WorkspaceError('USER_NOT_FOUND')`); personal → `WorkspaceError('PERSONAL')`.
  - `setRole(db, actorId, workspaceId, userId, role)`, `removeMember(db, actorId, workspaceId, userId)` – `WorkspaceError('LAST_OWNER')` when the result has no owner.
  - `can(db, userId, workspaceId, action: Action): Promise<boolean>` – viewer: read; editor: read+write; owner: all.
  - `listWorkspaces(db, userId): Promise<Array<Workspace & { role: Role }>>`

- [ ] **Step 1: Write the failing tests:** permission matrix 3 roles × 3 actions; non-member → false for all; `LAST_OWNER` on removing or downgrading the only owner; succeeds with a second owner; `addMember` to personal → `PERSONAL`; `addMember` with `Anna@Example.at` finds `anna@example.at`; `seedUser` → exactly one personal workspace with the user as owner.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; owner-count checks inside transactions.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(db): workspaces and roles`.

### Task 5: Magic-link login, minimal account page, admin bootstrap

**Files:**
- Create: `apps/web/src/lib/{env.ts,mail.ts,auth.ts,auth-client.ts,session.ts}`, `apps/web/src/app/api/auth/[...all]/route.ts`, `apps/web/src/app/[locale]/anmelden/page.tsx`, `apps/web/src/app/[locale]/konto/page.tsx` (minimal: shows email), `apps/web/scripts/{admin-bootstrap.ts,e2e-seed.ts}`
- Modify: `packages/db/src/seed.ts` (add `bootstrapAdmin`)
- Test: `apps/web/src/lib/mail.test.ts`, `apps/web/e2e/login.spec.ts`

**Interfaces:**
- Consumes: `createDb`, `normaliseEmail`, `seedUser`, `createPersonalWorkspace`.
- Produces:
  - `env` (zod): `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `ADMIN_EMAIL`.
  - `sendMail(msg: { to: string; subject: string; text: string; html?: string }): Promise<void>` (nodemailer).
  - `auth` – Better Auth, Drizzle adapter, email/password disabled, `magicLink({ expiresIn: 900, sendMagicLink })`. `databaseHooks.user.create.before` normalises email; `databaseHooks.user.create.after` calls `createPersonalWorkspace`. In this task sign-up for unknown emails is rejected in `user.create.before` (throw `APIError('BAD_REQUEST')`); Task 6 replaces this with the invite check.
  - `getSession(): Promise<{ user: { id: string; email: string; role: 'user'|'admin' } } | null>`, `requireUser(locale: string)` (redirects to `/{locale}/anmelden`).
  - `bootstrapAdmin(db, email: string): Promise<{ id: string }>` – upserts user with `role: 'admin'` via `seedUser` (so the personal workspace exists). Script: `pnpm --filter web admin:bootstrap` reads `ADMIN_EMAIL`.
  - Script `pnpm --filter web e2e:seed` resets the e2e DB and seeds `admin@fend.test` (admin) and `anna@fend.test` (user).
  - Mail copy: subject „Dein Login-Link für Fend“, text contains the link and „Der Link ist 15 Minuten gültig.“

- [ ] **Step 1:** Run `npx @better-auth/cli generate` against `auth.ts`; diff with Task 3 schema. Expected: no missing columns (add any via a migration).
- [ ] **Step 2: Write the failing tests:** `mail.test.ts` sends via Mailpit and finds the message via `GET http://localhost:8025/api/v1/messages`. `login.spec.ts`: on `/de/anmelden` enter `Anna@Fend.test` → page shows „Wir haben dir einen Login-Link geschickt.“ → open link from Mailpit → `/de/konto` shows `anna@fend.test`.
- [ ] **Step 3:** Run → FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run → PASS.
- [ ] **Step 6:** Commit `feat(web): magic-link login and admin bootstrap`.

### Task 6: Invite-only sign-up with quotas

**Files:**
- Create: `packages/db/src/invites.ts`, `apps/web/src/app/[locale]/einladung/[code]/{page.tsx,actions.ts}`
- Modify: `apps/web/src/lib/auth.ts`
- Test: `packages/db/src/invites.test.ts`, `apps/web/e2e/invite.spec.ts`, `apps/web/e2e/signup-bypass.spec.ts`

**Interfaces:**
- Consumes: schema, `normaliseEmail`, `auth`, `sendMail`.
- Produces:
  - `createInvite(db, inviterId: string, opts?: { email?: string }): Promise<{ code: string; expiresAt: Date }>` – code = 24 random bytes base64url; only SHA-256 hash stored. Quota check and insert in one transaction that locks the inviter's `user` row (`FOR UPDATE`). Non-admin over quota → `InviteError('QUOTA_EXCEEDED')`.
  - `checkInvite(db, code: string, email?: string): Promise<{ ok: true; email: string | null } | { ok: false; reason: 'NOT_FOUND'|'EXPIRED'|'USED'|'EMAIL_MISMATCH' }>`
  - `claimInvite(db, code: string, email: string): Promise<void>` – one transaction, `SELECT … FOR UPDATE` on the invitation; valid → sets `claimedEmail`, `claimedAt`; else throws `InviteError(reason)`. A claim older than 1 hour without `redeemedById` counts as unclaimed (crash recovery).
  - `completeInvite(db, email: string, userId: string): Promise<void>` – sets `redeemedById` on the claim for that email.
  - `remainingInvites(db, userId: string): Promise<number | 'unlimited'>`

**Gate mechanism (pinned):**
1. `/de/einladung/[code]` validates with `checkInvite`. Valid → sets cookie `fend_invite=<code>` (httpOnly, secure, sameSite lax, max-age 1 h) and shows the email form.
2. `hooks.before` (`createAuthMiddleware`) on path `/sign-in/magic-link`: normalise email; if no user with that email exists and `checkInvite(cookie, email)` is not ok → return the same success response as a real send, **without** sending mail (no account enumeration).
3. `databaseHooks.user.create.before(user, ctx)`: read `fend_invite` from `ctx` request headers; missing ctx or cookie → throw `APIError('BAD_REQUEST')`; else `claimInvite(code, user.email)` (throws → creation aborted).
4. `databaseHooks.user.create.after`: `createPersonalWorkspace`, `completeInvite`, clear the cookie.

- [ ] **Step 1: Write the failing tests** (`invites.test.ts`):
  - quota 3: three invites succeed, fourth → `QUOTA_EXCEEDED`; admin creates 10.
  - an invite expired and never redeemed no longer counts: after it expires, one more can be created.
  - two parallel `createInvite` with 1 remaining → exactly 1 fulfilled.
  - expired (`expiresAt` 1 s in the past) → `EXPIRED`.
  - two parallel `claimInvite` with one code → exactly 1 fulfilled, other `USED`.
  - invite for `Anna@Example.at`: claim as `anna@example.at` ok, as `bob@example.at` → `EMAIL_MISMATCH`.
- [ ] **Step 2:** Run → FAIL. Implement domain functions. Run → PASS.
- [ ] **Step 3: Write the failing e2e tests:**
  - `invite.spec.ts`: seed creates an invite for anyone by `admin@fend.test` (via `createInvite` in `e2e-seed.ts`, code written to a temp file) → new user opens `/de/einladung/<code>` → enters email → link from Mailpit → `/de/konto`. Opening the same invite URL again shows „Diese Einladung wurde schon verwendet.“ Invalid code shows „Diese Einladung existiert nicht.“, expired shows „Diese Einladung ist abgelaufen.“
  - `signup-bypass.spec.ts`: `POST /api/auth/sign-in/magic-link` with `{ email: 'fremd@example.at' }` and no cookie → 200, Mailpit has no message to that address, DB has no user with that email.
- [ ] **Step 4:** Implement the gate as pinned above. Run all → PASS.
- [ ] **Step 5:** Commit `feat: invite-only sign-up with quotas`.

### Task 7: Start page, account and groups UI

**Files:**
- Create: `apps/web/src/components/{site-header.tsx,site-footer.tsx}`, `apps/web/src/app/[locale]/page.tsx`, `apps/web/src/app/[locale]/konto/actions.ts`, `apps/web/src/app/[locale]/konto/gruppen/{page.tsx,actions.ts}`
- Modify: `apps/web/src/app/[locale]/konto/page.tsx`
- Test: `apps/web/e2e/account.spec.ts`

**Interfaces:**
- Consumes: `requireUser`, `createInvite`, `remainingInvites`, workspace functions.
- Produces: server actions `createInviteAction()`, `createGroupAction(name)`, `addMemberAction(workspaceId, email, role)`, `removeMemberAction(workspaceId, userId)`; each re-checks the session and maps domain errors to German messages:
  - `QUOTA_EXCEEDED` → „Du hast keine Einladungen mehr.“
  - `USER_NOT_FOUND` → „Zu dieser E-Mail gibt es noch keinen Account.“
  - `LAST_OWNER` → „Eine Gruppe braucht mindestens eine:n Besitzer:in.“
  - `INVALID_NAME` → „Der Name muss 1 bis 60 Zeichen lang sein.“

- [ ] **Step 1:** Start page from the mockup: badge „Gehostet in Deutschland · DSGVO-konform“, headline „Werkzeuge für deine Arbeit. Daten bleiben in der EU.“, CTA, tool cards Flow (Neu), Shot (Bald), Plan (Geplant).
- [ ] **Step 2: Write the failing e2e** `account.spec.ts`: `anna@fend.test` sees „Noch 3 Einladungen“; creates invite → link shown with copy button, counter shows 2; creates group „Station 3“; adds `admin@fend.test` as `viewer`; removing herself as only owner shows the `LAST_OWNER` message.
- [ ] **Step 3:** Run → FAIL. Implement with shadcn components. Run → PASS.
- [ ] **Step 4:** Commit `feat(web): start page, account, groups`.

### Task 8: Admin area

**Files:**
- Create: `apps/web/src/app/admin/{layout.tsx,page.tsx,actions.ts}`
- Modify: `apps/web/src/lib/session.ts`
- Test: `apps/web/e2e/admin.spec.ts`

**Interfaces:**
- Produces: `requireAdmin()` (anonymous or non-admin → `notFound()`); actions `adminCreateInvite(email?: string)`, `adminSetQuota(userId, quota: integer 0–100)`, `adminListUsers()` (email, createdAt, invites used, quota). Plan 3 adds template management here.

- [ ] **Step 1: Write the failing e2e:** anonymous and `anna@fend.test` get 404 on `/admin`; admin sees the user table, sets Anna's quota to 5; Anna's account page then shows the new remaining count; quota 101 is rejected.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Commit `feat(web): admin area`.

### Task 8b: Admin cockpit – metrics, analytics, performance, system

Added 2026-12-02 on the operator's request („immer ein Admin-Interface mit vielen Infos über System, Metriken, User, Analytics, Performance“). Self-built, no extra services. No cookies, no IP addresses, no user agents stored. Only daily aggregates.

**Files:**
- Create: `packages/db/src/metrics.ts` (+ tables in `schema.ts`, migration)
- Create: `apps/web/src/app/api/v/route.ts` (beacon), `apps/web/src/components/analytics-beacon.tsx`
- Create: `apps/web/src/instrumentation.ts` (`onRequestError`)
- Create: `apps/web/src/lib/system-stats.ts`
- Create: `apps/web/src/app/admin/{nutzer,analytics,performance,system}/page.tsx`; modify `apps/web/src/app/admin/{layout.tsx,page.tsx}` (overview + sidebar)
- Test: `packages/db/src/metrics.test.ts`, `apps/web/src/lib/system-stats.test.ts`, `apps/web/src/app/api/v/route.test.ts`, `apps/web/e2e/admin-cockpit.spec.ts`

**Interfaces:**
- Tables:
  - `page_view_daily(day date, path text, referrer_host text default '', device 'desktop'|'mobile'|'tablet', views integer, pk(day,path,referrer_host,device))`
  - `web_vital_daily(day date, path text, metric 'LCP'|'INP'|'CLS'|'TTFB', samples integer, sum double, p75_bucket jsonb)` – histogram buckets for p75; `pk(day,path,metric)`
  - `error_event(id uuid pk, at timestamptz, path text, kind text, message text, digest text null)` – message truncated to 500 chars
- `recordPageView(db, { path: string; referrerHost: string; device: Device; day?: Date }): Promise<void>` – upsert `views = views + 1`.
- `recordWebVital(db, { path; metric; value: number })`, `recordError(db, { path; kind; message; digest? })`.
- `normalisePath(raw: string): string | null` – strips query/hash, lowercases, replaces invite codes and UUIDs with `:code`/`:id`, max 200 chars, must start with `/de`; else `null` (not recorded).
- `deviceFromUserAgent(ua: string): Device | 'bot'` – bots are not recorded.
- `getOverview(db): Promise<{ users: { total; new7d; new30d }; activeSessions: number; invites: { created30d; redeemed30d; expiredUnused30d }; workspaces: { personal; groups }; }>`
- `getAnalytics(db, days: 7|30|90)`: views per day, top 20 paths, top 10 referrer hosts, device split.
- `getPerformance(db, days)`: p75 per metric per day, top 10 slowest paths (LCP p75), errors per day, last 50 errors.
- `getSystemStats(): Promise<{ loadAvg: [n,n,n]; cpuCount; memory: { total; free }; disk: { total; free } ; uptimeSec; nodeVersion; appVersion; }>` (from `node:os`, `fs.statfs('/')`, env `APP_VERSION`).
- `getDbStats(db)`: database size, row counts per table, open connections, Postgres version.
- Retention job `pruneMetrics(db, now)`: `error_event` older than 30 days deleted; `page_view_daily`/`web_vital_daily` older than 25 months deleted. Called once per day from the beacon route (cheap guard: only if last run > 24 h, stored in a `meta` key-value row).
- Beacon `POST /api/v` body `{ t: 'pv'|'wv'; p: string; r?: string; m?: Metric; v?: number }` (≤ 1 KB) → always `204`, never sets cookies; invalid input silently ignored. Client: `AnalyticsBeacon` in `[locale]/layout.tsx` sends `pv` on route change via `navigator.sendBeacon`, `wv` via Next `useReportWebVitals`. Respects `navigator.doNotTrack === '1'` and `globalPrivacyControl` (sends nothing).
- Admin pages (German, shadcn Cards + charts via shadcn `chart` component):
  - `/admin` Übersicht: KPI cards (Nutzer gesamt, neu 7/30 Tage, aktive Sessions, Einladungen, Gruppen), views last 30 days chart, errors last 7 days, system status badge (RAM/Disk > 85 % → Warnung).
  - `/admin/nutzer`: user table from Task 8 plus last login, workspaces count, quota edit.
  - `/admin/analytics`: range switch 7/30/90, charts and tables as in `getAnalytics`.
  - `/admin/performance`: Web-Vitals p75 vs. thresholds (LCP 2.5 s, INP 200 ms, CLS 0.1, TTFB 0.8 s), slowest pages, error list.
  - `/admin/system`: system and DB stats, app version, link to Coolify, backup note („Backups: Coolify, täglich 03:00“).

- [ ] **Step 1: Write the failing db tests** (`metrics.test.ts`): two `recordPageView` for the same key → `views = 2`; `normalisePath('/de/einladung/AbC123?x=1')` → `/de/einladung/:code`; `normalisePath('https://evil/x')` → `null`; `deviceFromUserAgent` for an iPhone UA → `mobile`, Googlebot → `bot`; `pruneMetrics` deletes a 31-day-old error and keeps a 29-day-old one; `getOverview` counts with seeded users/invites.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3: Write the failing route test**: POST valid `pv` → 204 and one row; 2 KB body → 204 and no row; response has no `Set-Cookie`; bot UA → no row. `system-stats.test.ts`: returns numbers > 0 for memory and disk.
- [ ] **Step 4:** Run → FAIL. Implement beacon, `instrumentation.ts` (`onRequestError` → `recordError`), system stats. Run → PASS.
- [ ] **Step 5: Write the failing e2e** `admin-cockpit.spec.ts`: anna visits `/de` twice → admin opens `/admin/analytics` → `/de` shows ≥ 2 views; `/admin/system` shows „Arbeitsspeicher“ and „Datenbank“; non-admin gets 404 on all `/admin/*` pages; with `doNotTrack` set no beacon request is sent.
- [ ] **Step 6:** Run → FAIL. Build the pages. Run → PASS.
- [ ] **Step 7:** Commit `feat: admin cockpit with metrics, analytics, performance, system`.

### Task 9: Legal pages, security headers, no third-party requests

**Files:**
- Create: `apps/web/src/lib/csp.ts`, `apps/web/src/app/[locale]/{impressum,datenschutz,nutzungsbedingungen}/page.tsx`, `apps/web/content/legal/{impressum,datenschutz,nutzungsbedingungen}.md`
- Modify: `apps/web/middleware.ts`, `apps/web/next.config.ts`, `site-footer.tsx`
- Test: `apps/web/e2e/privacy.spec.ts`

**Interfaces:**
- Produces: `buildCsp(nonce: string): string` – `default-src 'self'; script-src 'self' 'nonce-<n>' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`.
- Composition (pinned): `middleware.ts` matches all routes except `_next/static`, `_next/image`, static files. It creates a nonce, clones request headers with `x-nonce` and `Content-Security-Policy`, then: for `/api` and `/admin` returns `NextResponse.next({ request: { headers } })`; otherwise calls `intlMiddleware(new NextRequest(req, { headers }))`. It sets `Content-Security-Policy` on the returned response. Static headers (`Strict-Transport-Security: max-age=63072000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`) go in `next.config.ts` `headers()`.

- [ ] **Step 1: Write the failing e2e** `privacy.spec.ts`: visiting `/de`, `/de/anmelden`, `/de/konto`, `/admin` records all requests; every host equals the app host. Response headers contain all values above. Cookies after login: only the Better Auth session cookie.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Legal pages render the Markdown files; the operator supplies the text. `nutzungsbedingungen.md` contains the heading „Keine Patientendaten“ and the sentence „Das Eintragen von Patientendaten ist nicht erlaubt.“ until the operator replaces it. Footer links on all pages.
- [ ] **Step 4:** Run → PASS. Run the full suite → PASS (locale and login tests still green with the wrapped middleware).
- [ ] **Step 5:** Commit `feat(web): legal pages and security headers`.

### Task 10: Production build and Hetzner deployment

**Files:**
- Create: `apps/web/Dockerfile` (multi-stage, `output: 'standalone'`, non-root user), `apps/web/src/app/api/health/route.ts`, `docs/ops/deploy.md`
- Test: `apps/web/src/app/api/health/route.test.ts`

**Interfaces:**
- Produces: `GET /api/health` → `200 {"status":"ok","db":"ok"}`; `503 {"status":"error","db":"down"}` when the DB query fails. The container runs `pnpm db:migrate` before start.

- [ ] **Step 1: Write the failing test** for both responses (DB mocked to throw for 503). Run → FAIL. Implement. Run → PASS.
- [ ] **Step 2:** `docker build` locally; run against dev Postgres → `/api/health` returns 200. Record peak build memory (`docker stats`).
- [ ] **Step 3:** Write `docs/ops/deploy.md` as a numbered runbook:
  1. Order a Hetzner Cloud server (CX23 or the next available plan with ≥ 4 GB RAM), location Falkenstein or Nuremberg, Ubuntu LTS, SSH key only. Hetzner firewall: 22 (own IP), 80, 443.
  2. Enable unattended-upgrades. Add 4 GB swap if peak build memory from Step 2 is above 2.5 GB.
  3. Install Coolify. Add a Postgres 17 resource, not publicly exposed.
  4. Create Hetzner Object Storage bucket `fend-backups`. Coolify scheduled Postgres backup daily 03:00 to the bucket, keep 14.
  5. Choose an EU transactional mail provider with SMTP and a free or low tier; record name and price. Set SPF, DKIM and DMARC (`p=quarantine`) DNS records for `fend.software`. Send a test mail and check it is not spam (e.g. mail-tester).
  6. Add the app from the Git repository, set env vars from `.env.example`, domain `fend.software`, health check `/api/health`.
  7. DNS: `A`/`AAAA` for `fend.software` → server.
  8. Run `admin:bootstrap` once.
  9. **Restore test:** restore the latest backup into a temporary DB, point a local build at it, `/api/health` returns 200. Record the date here.
  10. **Cost check:** list monthly net prices of server, IPv4, Object Storage, mail provider. Total ≤ 35 €.
- [ ] **Step 4:** Commit `feat: production build, health check, deploy runbook`.

---

## Done when

- `pnpm test` and `pnpm e2e` pass.
- On fend.software: the admin logs in by magic link, invites a user, that user registers, creates a group, invites one more person, and the quota counts down.
- Login mails arrive in the inbox, not spam.
- Restore test and cost check are recorded in `docs/ops/deploy.md`.
