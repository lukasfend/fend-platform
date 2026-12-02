# Final review – phase1-foundation (2219312..874955f)

Reviewer: fresh-context subagent, 2026-12-02. Verdict: **ready after fixes** (C1, I1–I4).

Checks run: db 47 passed, web unit 30 passed, e2e 39 passed, tsc/eslint clean, production image built from a clean `git archive` (fails, C1), production CSP in Chromium (no violations on anonymous pages).

## Review Focus
1. Email normalisation – pass. 2. Sign-up bypass – pass. 3. Concurrent redemption – pass (caveat M1). 4. Quota race – pass. 5. Last owner – **fail (I1)**. 6. Unknown locale – pass (caveat M2).

## Critical
- **C1** Docker image does not build from a clean checkout: `apps/web/Dockerfile` copies `apps/web/public`, which is an empty untracked directory. Coolify builds from git → first deploy fails. Fix: commit a file in `public/` (e.g. `robots.txt`); add a clean-checkout build check.

## Important
- **I1** Last-owner protection bypassed via `addMember` upsert (`packages/db/src/workspaces.ts`): the sole owner adds their own email as viewer → group without owner. Fix: owner-count check when target is already a member.
- **I2** `session` rows store IP address and full user agent (Better Auth default); `datenschutz.md` says IP/UA are not stored (in the statistics section) and has no session-data section. Fix: null both in a session create hook, or disclose. Do not use `disableIpTracking` (rate limiter needs it).
- **I3** No sign-out anywhere; privacy page says the cookie is deleted „beim Abmelden“. Fix: sign-out button on `/de/konto` and in the admin sidebar.
- **I4** Analytics beacon `/api/v` can be flooded/poisoned: no rate limit, no Origin/Sec-Fetch-Site check, DNT/GPC only client-side; attacker-chosen path/referrer create rows kept 25 months. Fix: same-origin only, honour `Sec-GPC`/`DNT` server-side, cap new rows per day and/or per-IP in-memory limit.

## Minor
- M1 Two open claims for one email + parallel `redeemClaim` → both invites burned (still one user). Fix: advisory lock per email.
- M2 Malformed percent-encoding (`/de/%ZZ`) → 500 in production image (dev 400). Root cause unknown.
- M3 404 pages have an empty body without JavaScript; `/admin/*` and `/api/*` unknown routes show Next's English default.
- M4 Task 9 "nonce missing on /_not-found" not reproduced on `/admin/xyz`, `/api/xyz`.
- M5 Paths with a dot skip the proxy (`/de/x.y`) → 404 without CSP header. Narrow the matcher to real file extensions.
- M6 Anonymous `/admin` 404 has title „Fend Admin“ (enumerable).
- M7 Metrics retention only runs after a recorded beacon; without traffic, deletion periods are not enforced.
- M8 Error redaction misses URL credentials (`postgres://user:pw@…`).
- M9 Runbook: step 1 refers to „Schritt 11“ instead of 9; no instructions how to reach the Coolify UI before a domain exists.
- M10 Start-page main button „Flowchart erstellen“ → `/de/flow` is 404 until Plan 2.
- M11 `adminCreateInvite` does not validate the email.
- M12 Owner authority checked before the membership lock (race, not reproduced).
- M13 Comment in `instrumentation.ts` says bad config stops the server; it answers 500 instead.
- M14 `addMember` reveals whether an email has an account (by plan).
- M15 E2E runs only against `next dev`; no production-build test.

## Ledger rulings the reviewer disagreed with
- Beacon rate limit as minor → Important (I4).
- Task 10 "verified locally" → not valid for a clean checkout (C1).
- Task 9 "/_not-found without nonce" → not reproduced (M4).

## Declined to judge
Authenticated pages under production CSP over https; Traefik X-Real-Ip behaviour; Coolify UI access path; legal adequacy of placeholder texts; real SMTP provider; Better Auth double-click on the same link; PostgreSQL 17 vs 16; peak build memory on CX23; root cause of M2; visual design/accessibility; admin query cost at scale.
