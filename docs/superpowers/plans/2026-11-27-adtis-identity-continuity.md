# ADTIS identity continuity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution delegated by the integrator; verification is centralized.

**Goal:** Renew own registration tracking through fresh mailbox proof and transition legacy login without changing identity/history.

**Architecture:** Migration076 owns separate OTP challenges and tracking grants. Migration078 privately queues sealed messages through the existing worker. The integrator owns HTTP/authorization/UI wiring.

**Tech Stack:** Node.js ES modules, PostgreSQL16/18, existing pg roles and Node crypto.

**Spec:** `docs/superpowers/specs/2026-11-27-adtis-identity-continuity-design.md`

## Global Constraints

- OTP eight digits, 10 minutes, five failures; cooldown60s; three sends15min; renewed tracking48h.
- Password and MFA where required/enrolled must be fresh within five minutes at transition start and commit.
- No widening original token; no sessions/roles granted; original lsnADMIN refused; preserve user_id and history.
- Global authorization lock precedes row locks; wrong-code attempts persist on failure.
- Reserved files only; no shared/catalog/grant/app edits, .env/Docker/local DB/build/test runs. Integrator executes RED/GREEN centrally.

## Review Focus

- A challenge consumed concurrently yields one capability/change only; exercised by simultaneous SQL confirmation.
- Credential/login/session/MFA changes while OTP pending deny commit; exercise each mutable proof after start.
- Original tracking stays expired after renewed grant; both grant and challenge denied at INVITE/RECOVERY handlers.
- Recipient/protocol conflict gives same202 decoy shape and no delivery; test real/decoy public contracts and private linkage.
- Pruning is bounded and preserves active challenges, grants and identity history; test helper with aged disposable fixtures.

### Task1: RED contract tests

Files: create `tests/identity-continuity-secrets.test.mjs`, `tests/v2-identity-continuity.mjs`.

- [x] Write real crypto/domain tests and HTTP/SQL journey covering renewal, complement, decoy, attempts, concurrency, legacy ownership, sessions and lsnADMIN.
- [x] Integrator ran RED: missing secrets module and absent HTTP route (401); logs `.local/adtis-id-audit/identity-continuity-unit-red.log` and `identity-continuity-red.log`.

### Task2: SQL076 authority

Files: create `db/076_identity_continuity.sql`.

- [x] Add RLS owner-only tables and exact façade signatures from spec; start/confirm/helpers fail closed.
- [x] Add historical proof extraction and tracking wrappers; expired original remains invalid.
- [x] Add transition commit, uniqueness, session/access revocation and audit; no identity/history rewrites.
- [x] Add private `identity.prune_identity_continuity(max_rows integer DEFAULT1000) RETURNS jsonb`, at most1000 expired materials older than7days per invocation; preserve transition/security history.
- [ ] Integrator applies076+078 and explicit façade grants only to disposable target and runs SQL/HTTP scenario.

### Task3: ES module service

Files: create `server/identity-continuity-secrets.mjs`, `server/identity-continuity-api.mjs`.

- [x] Implement strict login, digest, HMAC verifier and subject helpers; use078 communication sealing.
- [x] Implement four closed-body service methods with injected query/auth/transaction/key and generic public replies; authenticate current password through existing auth helpers.
- [ ] Integrator wires endpoints and error mapping; RED→GREEN scenario plus relevant suite.

### Task4: Reviewable UI handoff

Files: optional new `frontend/src/access/identity-continuity.js`; integrator edits access.js/live.js.

- [x] Implement isolated renewal/transition state handling if it reduces shared-file work; keep secrets in memory, scrub fragment and pagehide, ignore late responses.
- [ ] Integrator verifies browser flows and regression tests without real mail; independent review checks unsafe negative cases.

The delegated worker does not commit or publish. The integrator follows the explicit mission authorization for commits/pushes on the existing branch; completion requires central verification evidence.

## Implementation ledger

- 076 and own service/UI files written; Node syntax checks passed. No database, build or test execution performed by this worker; GREEN and browser verification remain with the integrator.
- Ruling: transition subject HMAC uses the stable authenticated user ID, while the OTP verifier uses the new recipient. Destination changes must not bypass per-owner throttling; no identity or plaintext code is stored on decoys.
- Ruling: cooldown may persist one bounded decoy; four stored challenges per subject per15minutes is the hard ceiling. Subsequent denied requests return a fresh response-only random continuation and do not revoke the admitted challenge.
- Ruling: transitions require explicit current-password confirmation again at commit in the UI, using the shared reauthentication endpoint and existing MFA dialog. This keeps the10minute mailbox proof usable after the5minute password/MFA freshness period.
- UI inherits the established access-card system and uses one standalone page for renewal and transition. The fragment is removed before network work; pagehide aborts pending requests, clears inputs/state/link DOM and removes MFA dialogs. The integrator owns end-to-end browser evidence.

- Integrator reported GREEN HTTP/SQL for run `run-2026-11-27T21-43-54.787Z-89360753`. Added browser scenarios for1440/390 renewal start→link resume→OTP→status, legacy OTP→fresh real password reauthentication→commit, two independent slots/cookie cleanup, masked screenshots, pagehide/BFCache and delayed successful replies for both flows. Syntax check passed; browser execution remains centralized.
