<!-- Committed copy of the execution ledger (.superpowers/ is git-ignored). Source of truth for decisions made during Plan 1. -->
# SDD ledger — plan: docs/superpowers/plans/2026-12-02-phase1-platform-foundation.md
Spec: docs/specs/2026-12-02-fend-platform-design.md
Execution: hybrid (user choice) — Tasks 5, 6, 9 via implementer subagent + reviewer; rest inline.
Pre-flight:
- T3→T4: seedUser produced in T3, extended in T4 to create personal workspace — consistent.
- T3/T4→T5: auth uses createDb, normaliseEmail, createPersonalWorkspace, seedUser — consistent.
- T5→T6: T6 replaces T5 user.create.before rejection with invite claim — consistent (planned).
- T2→T9: T9 wraps intlMiddleware exported by T2 — consistent.
- T6→T7/T8: createInvite/remainingInvites used by UI — consistent.
Ruling: dev/test DB is local PostgreSQL 16 (Docker Hub rate-limited postgres:17 pull) — prod stays 17 per plan; schema uses no 17-only features — cost if wrong: a 17-only behaviour missed in tests.
Task 2/9: Ruling: Next.js 16.5 renamed middleware.ts → src/proxy.ts (middleware deprecated) — use proxy.ts with export 'proxy' — cost if wrong: none, documented convention.
Task 1: complete (commits 2219312..54fc8ce, tests: pnpm --filter web test →    Duration  519ms (environment 73%, setup 14%, import 7%, tests 4%, transform 2%, worker 1%))
Task 1: Ruling: shadcn 'nova' preset (only non-interactive option) with zinc colour values written by hand, components.json baseColor=zinc — cost if wrong: later 'shadcn add' may emit neutral-specific classes (low). Removed generated AGENTS.md (next dev may re-add).
Task 2: Ruling: dropped create-next-app defaults cacheComponents/partialPrefetching — session/cookie-heavy pages would need Suspense boundaries everywhere; plain dynamic rendering is simpler for Phase 1 — cost if wrong: can be enabled later per Plan 3 perf work. Ruling: unknown 2-letter locale prefix redirected in proxy.ts before next-intl.
Task 2: complete (commits 54fc8ce..b959d95, tests: pnpm --filter web e2e locale →   5 passed (4.6s))
Task 3: Ruling: withTestDb clones a migrated template DB (CREATE DATABASE … TEMPLATE) instead of a fresh schema — drizzle-kit migrations qualify "public" so schema isolation fails — cost if wrong: none functionally, slightly slower per test.
Task 3: complete (commits b959d95..ec8bc6a, tests: pnpm --filter @fend/db test →    Duration  922ms (import 48%, tests 47%, transform 4%, worker 1%))
Task 4: Ruling: added error codes FORBIDDEN (actor lacks manage) and NOT_MEMBER (setRole on non-member) beyond the plan's list — plan required manage rights but named no code — cost if wrong: UI must map 2 more codes. Members cannot leave a group themselves yet (owner-only removal).
Task 4: complete (commits ec8bc6a..27557ae, tests: pnpm --filter @fend/db test →    Duration  1.37s (tests 70%, import 27%, transform 2%))
Task 5: Ruling: added 3 Better Auth indexes (migration 0001) found by CLI diff — beyond "missing columns" — cost if wrong: none.
Task 5: Ruling: scripts/with-env.mjs loads root .env for dev/e2e/bootstrap (Next does not read root .env; --env-file breaks NODE_OPTIONS) — cost if wrong: prod must set real env vars (it does via Coolify).
Task 5: Ruling: env and auth built lazily so next build works without secrets — cost if wrong: misconfig surfaces at first request, not at build.
Task 5: Ruling: @fend/db exports ./email and ./migrate subpaths; transpilePackages ["@fend/db"] — cost if wrong: none.
Task 5: Note: unknown emails still receive a magic-link mail until Task 6 gate (Review Focus 2).
Task 5 review: no Critical/Important as graded. Re-graded by effect: Important → (a) http BETTER_AUTH_URL accepted in prod (drops Secure cookie), (b) magic tokens stored plaintext (live in backups), (c) rate-limit bucket shared behind Traefik (one client blocks all logins), (d) opportunistic STARTTLS (login links readable). Ruling: fold a–d plus seed-guard (current_database check), server-only guards and optional ADMIN_EMAIL into Task 6 as hardening with tests — cheaper than a separate pass — cost if wrong: Task 6 diff larger.
Task 5: complete (commits 27557ae..101b67c, tests: pnpm --filter @fend/db test →    Duration  1.36s (tests 59%, import 37%, transform 3%, worker 1%))
Task 6: Ruling: invite cookie set in server action acceptInvite (Next 16.5 forbids cookies during RSC render) — cost if wrong: none.
Task 6: Ruling: stale claim (>1h) freed only if no user exists for claimed email — prevents double account — cost if wrong: invite stays USED in rare case.
Task 6: Ruling: all drizzle queries stay in @fend/db (two drizzle-orm copies clash in web); added findUserIdByEmail — cost if wrong: none.
Task 6: Ruling: SMTP send is fire-and-forget (timing equalisation) — cost if wrong: send failures only logged, user sees "sent".
Task 6: Open (Important, UX): magic link opened in another browser (phone mail app) has no fend_invite cookie → sign-up fails. To fix after review.
Plan change: Task 8b admin cockpit added on operator request (self-built, in Plan 1). Executed inline after Task 8.
Task 6 review: Important I1 (account enumeration via hooks.before short-circuit), I2 (cross-browser sign-up). Re-graded M7 (mail scanners e.g. MS Safe Links consume/redeem token — common in hospitals) → Important. M1 (redeemedAt non-FK), M3 (env parsed at startup), M6 (workspace repair on demand) cheap → include. M2 → Task 10 runbook check. M4/M5 vanish with fixes.
Task 6 fix: Ruling: drop fend_invite cookie; claim at acceptInvite with CLAIM_TTL 30 min per reviewer rule; send gate decided inside sendMagicLink; confirm page before verify — changes brief steps 1–4 and Global Constraint cookie line — cost if wrong: claim squatting DoS ≤30 min among code holders.
Task 6 fix: Ruling: redeemClaim sets redeemed_at under the lock (only way to get "exactly one" under parallel verify) — cost if wrong: if the user insert fails after the hook the invite stays used with no redeemer (rare).
Task 6 fix: Ruling: new users get createdAt = claim time (Better Auth sets createdAt before the hook) — cost if wrong: none observed.
Task 6 fix: Ruling: invalid prod env → app answers 500 incl. /api/health but does not exit; accepted — Coolify health check fails, deploy is marked failed and the old container keeps serving — cost if wrong: a manual start without health check would stay up broken.
Task 6 fix: Ruling: plan Global Constraints cookie line updated (no fend_invite cookie).
Task 6: complete (commits 101b67c..d923c6d, tests: pnpm --filter @fend/db test →    Duration  2.37s (tests 75%, import 24%, transform 1%))
Task 7: Ruling: added listMembers to @fend/db (needed for groups page, plan named none); error mapping centralised in lib/action-result.ts + messages errors.*; native <select> for role (accessible, testable) — cost if wrong: none.
Task 7: complete (commits d923c6d..56188fc, tests: pnpm --filter web e2e account →   2 passed (9.9s))
Task 8: Ruling: admin UI German-only with plain strings (outside [locale]); listUsersForAdmin/setInviteQuota/UserError in @fend/db; quota form shows 'Erlaubt sind 0 bis 100.'; users page already includes last login + workspace count (8b) — cost if wrong: none.
Task 8: complete (commits 56188fc..6bed85d, tests: pnpm --filter web e2e admin →   4 passed (12.3s))
Task 8b: Ruling: delegated to implementer subagent (large, controller context budget) while controller does Task 10 on non-overlapping files — cost if wrong: none.
Task 10: Ruling: migrate + admin-bootstrap bundled with esbuild into the image (no tsx/dev deps at runtime); Dockerfile ARG NODE_IMAGE (local build used public.ecr.aws mirror, Docker Hub 429) and optional build secret "ca" for TLS-inspecting proxies — cost if wrong: none in prod.
Task 10: Ruling: peak build memory not measured (docker stats not captured); runbook makes 4 GB swap unconditional instead of conditional — cost if wrong: 4 GB disk.
Task 10: Ruling: runbook adds reviewer M2 check (X-Real-Ip must be overwritten by Traefik) and CDN note. Verified locally: image 323 MB, fresh DB migrated at start, /api/health 200, /de 200, bootstrap creates admin, re-running migrate is idempotent.
Task 10: complete (commits 6bed85d..f956f2e, tests: pnpm --filter web exec vitest run src/app/api/health →    Duration  217ms (setup 60%, tests 22%, import 9%, transform 7%, worker 2%))
Task 8b: Ruling: meta table for prune guard, Vienna calendar days, BUCKET_EDGES histograms, normalisePath allowlist (reject >200), own requireAdmin per page — accepted as reported.
Task 8b: Ruling: web unit suite now needs Postgres (beacon route test makes its own DB) — cost if wrong: CI must provide Postgres.
Task 8b: Note: non-admin 404 e2e had no RED (missing page also 404) — covered by Task 8 RED history of requireAdmin.
Task 8b: open → Task 9 brief: scrub emails from error messages; [locale] not-found + catch-all (html tags); privacy page mentions cookieless counting. Beacon has no rate limit → minor (deferred). APP_VERSION/COOLIFY_URL wiring done by controller.
Task 8b: complete (commits 6bed85d..5e881ca, tests: pnpm --filter @fend/db test →    Duration  3.39s (tests 80%, import 19%, transform 1%))
Task 9: Ruling: buildCsp(nonce,{dev}) adds 'unsafe-eval' only outside production (next dev needs it) — cost if wrong: none in prod (verified curl -I).
Task 9: Ruling: proxy passes /_next/* through (dev HMR) besides /api,/admin; removed generateStaticParams from [locale] layout (nonce forces dynamic) — cost if wrong: no static pages (Plan 3 perf note).
Task 9: Ruling: react-markdown with skipHtml for legal pages; theme-toggle hydration fix (pre-existing bug) separate commit.
Task 9: Open: prod 404 HTML is empty until JS; /admin/<unknown> + /api/<unknown> served by static /_not-found whose scripts lack nonce. Dev log noise 'aborted' on /api.
Task 9: complete (commits 45c14de..874955f, tests: pnpm --filter web test →              at least ~466ms faster with isolate: false — reuses workers across files instead of one per file)
Final review: ready after fixes. Re-graded by effect: C1, I1–I4 → fix pass. Also re-graded to Important: M9 (runbook: operator cannot reach Coolify UI with ports 22/80/443 only → deploy blocked; wrong step ref), M10 (main CTA on public start page → 404). Others → minor (deferred).
Final: Ruling: fix pass delegated to one implementer subagent with TDD per finding (controller context budget) — cost if wrong: none; controller verifies suites.
Final: Ruling: M4 reviewer could not reproduce the nonce gap — Task 9 open note withdrawn.
Final: minor (deferred): M1 two claims one email burn both invites
Final: minor (deferred): M2 malformed percent-encoding 500 in prod
Final: minor (deferred): M3 404 body empty without JS; /admin,/api English default
Final: minor (deferred): M5 dotted paths skip proxy/CSP
Final: minor (deferred): M6 admin 404 title enumerable
Final: minor (deferred): M7 retention needs beacon traffic
Final: minor (deferred): M8 redaction misses URL credentials
Final: minor (deferred): M11 adminCreateInvite email unvalidated
Final: minor (deferred): M12 authority before membership lock
Final: minor (deferred): M13 instrumentation comment wrong
Final: minor (deferred): M14 addMember reveals account existence (by plan)
Final: minor (deferred): M15 e2e only against next dev
Final: fixed C1 — docker:check clean-export build RED→GREEN, suite green.
Final: fixed I1 — "protects the last owner" (self-downgrade via addMember) RED→GREEN.
Final: fixed I2 — login.spec "session row stores neither IP nor UA" RED→GREEN; datenschutz „Login und Sitzung“.
Final: fixed I3 — account.spec sign-out tests RED→GREEN.
Final: fixed I4 — route tests (a)–(d), rate-limit unit, metrics cap db tests RED→GREEN.
Final: fixed M9 (docs) and M10 — start-page test RED→GREEN.
Final suites: db 49/49, web unit 37/37, e2e 42/42, lint+tsc clean, docker:check exit 0.
Final: Ruling: sign-out via server action (client signOut flaky before hydration) — cost if wrong: none.
Final: Ruling: daily new-key cap also on web_vital_daily — cost if wrong: none.
Final: minor (deferred): session tokens stored plaintext (Better Auth default) — DB backup yields sessions ≤7 days; check Better Auth option for hashed session tokens next.
Final: minor (deferred): beacon limit 60/min per IP may undercount behind hospital NAT; attacker can exhaust 500 new keys/day in ~9 min.
Post-review: Ruling (owner): session tokens in plaintext accepted. Correction of "DB backup yields sessions": the session cookie is HMAC-signed with BETTER_AUTH_SECRET, so a DB backup alone gives no usable cookie; Better Auth 1.7.29 has no hashed-session option. Guarded by e2e "a session token taken from the DB … is no valid cookie without the signature"; runbook §4 says how to rotate the secret — cost if wrong: a leak of backup AND secret yields sessions ≤7 days.
Post-review: Ruling (owner): beacon limit 300/min per IP (~60 page views, hospital NAT); beyond the daily 500-key cap views/samples go to OVERFLOW_KEY "(andere)" instead of being dropped — cost if wrong: an attacker can still hide the attribution of new pages for a day, not their count.
Post-review: Ruling: [locale]/[...rest] catch-all removed; unknown /de paths render the root app/not-found.tsx (full SSR, no header/footer) because notFound() from a dynamic page left the no-JS body empty — cost if wrong: 404 page looks plainer than the site.
Post-review: Ruling: M1 in-flight window 10 min (a failed user insert blocks a retry of the same email ≤10 min); M12 locks workspace row FOR UPDATE then actor membership FOR UPDATE — cost if wrong: slightly more lock waits on busy groups (none at Phase-1 scale).
Post-review: Ruling (owner): M14 kept by plan — a uniform answer would still leak via the member list; group invitations with consent ("pending" for every email) move to Plan 2 together with sharing — cost if wrong: group owners can test whether an email has an account.
Post-review suites: db 53/53, web unit 46/46, e2e 52/52, e2e:prod 17/17, lint+tsc clean, docker:check exit 0. Fixed: M1, M2, M3, M5, M6, M7, M8, M11, M12, M13, M15; M14 kept (ruling above); a) accepted; b) overflow + 300/min.
Post-review: Ruling (owner): anonymous /admin* → next.config beforeFiles rewrite (missing session cookie) to an unknown /api route = identical root 404, also without JS. Rewrites from proxy.ts are unsafe behind TLS proxies (forwarded https origin → treated as external, 500) — use config rewrites. Logged-in non-admins still get the requireAdmin notFound() shell (empty without JS).
Plan 2 notes: (1) notFound() inside [locale] pages leaves the no-JS body empty (Next 16.5) — render 404 content directly or route-miss instead; (2) root 404 has no ThemeProvider (always light); (3) group invitations with consent replace M14; (4) workspace lock is FOR NO KEY UPDATE so document FK inserts are not blocked; (5) standalone image smoke-tested manually (docker run + curl) — consider automating.
Final suites: db 53/53, web unit 46/46, e2e 52/52, e2e:prod 18/18, lint+tsc clean, docker:check exit 0, image smoke OK.
