# Wassel COD — Phase 1 gap analysis & backlog

Date: 17 December 2026. Written **before** Phase 1 coding, after reading
`docs/strategy/*`, `docs/AUDIT.md`, `docs/SECURITY.md`, `docs/FINAL-REPORT.md`,
the README and all source code. Baseline: strategy commit `40a264be`,
implementation commit `dcdc9e89` (25/25 tests, not deployed, no real users).

Approved decisions applied: seller-first, Morocco nationwide, **both** own
livreurs and external delivery companies (record-only in Phase 1, no carrier
API claimed), desktop-ready architecture without delaying the web MVP, and
Wassel **records/reconciles money only** — no wallet, no custody, no transfers.

## What already works (verified in code + existing tests)

- Auth: register/login, bcrypt, JWT HS256, DB-verified user per request,
  rate limiting, deleted-account token dies immediately.
- Roles `vendeur`/`livreur`, strict `sellerId` scoping on every query,
  cross-seller isolation tested.
- Products `PRD-…`, orders `WSL-…` (barcode = ID only), 9 statuses, no going
  backwards, **atomic status claim** (concurrent duplicate scan → one 200,
  one 409, cash/stock never doubled).
- Confirmation queue, call attempts/relances, Darija script, WhatsApp `wa.me`
  templates, private anti-fake-order risk score.
- Stock counters with reservation at confirmation, deduction at preparation,
  restore-once on return (conditional atomic increments + compensation).
- Cash day report in Africa/Casablanca time (collected − commission =
  to return), 7-day cash, real-profit report, CSV idempotent import +
  formula-safe export, manual carrier/AWB, city delivery fees.
- Security: validation whitelists, NoSQL-injection-shaped input rejected,
  CORS allowlist, security headers, production fail-fast on weak
  `JWT_SECRET`, demo seed refused in production, Law 09-08 notes.

## Gaps vs the Phase 1 brief (priority order)

| # | Gap | Risk if skipped | Phase 1 action |
|---|-----|-----------------|----------------|
| G1 | **No financial ledger** — money is computed from orders, not recorded; no handovers, settlements, corrections, discrepancy trail | Cash disputes with livreurs/carriers; settlement (Phase 2) impossible to trust | Immutable `LedgerEntry` + idempotent posting on delivery + derived balances + handover/settlement/correction API + Finance UI |
| G2 | **Tenancy is a user**, not an organization; no memberships/teams | Company orgs, confirmation agents, independent livreurs become a painful migration later | Minimal `Organization` + `Membership`, auto-created, lazy backfill, `sellerId` enforcement kept |
| G3 | External provider = free-text carrier + AWB only | Seller using Sendit/Amana cannot record service, fee, reported cash, discrepancy | Provider fields on order + settings provider list + reported-cash discrepancy via ledger + integration interface doc (record-only) |
| G4 | Stock is counters, no movement history | "Who changed stock and why?" unanswerable; disputes | `StockMovement` on every reserve/deduct/restore/adjust + product history API/UI |
| G5 | Dashboard lacks ledger metrics (seller due, discrepancies, outstanding per livreur) | Seller cannot see who owes what | Dashboard + stats from real aggregates incl. ledger; livreur daily summary/outstanding |
| G6 | French only, no RTL, city is free text | Arabic-speaking sellers excluded; fee matching by city fragile | FR/AR toggle for nav + dashboard labels with `dir=rtl`, extensible i18n dictionary, Moroccan cities datalist |
| G7 | Not deployable as-is (no Docker/prod config) | MVP cannot be validated without a public HTTPS URL | Dockerfiles, prod Compose + Caddy HTTPS, backup script, deployment guide (actual deploy needs user's hosting account/budget) |
| G8 | No pilot/validation materials | "Build and hope" | Pilot onboarding guide (FR simple) + 4-week validation plan with targets/metrics |
| G9 | Frontend bugs found while reading: `Auth` references undefined `loading/error/reload`; Settings calls `downloadCsv()` without its required args | Login screen can crash; CSV export button broken | Fix both, keep design |

Explicitly **not** Phase 1 (per brief): company dashboard, courier
marketplace, mobile/desktop apps, billing, payment gateway, wallet/custody,
automated transfers, AI features. Architecture preparation only
(`architecture-notes.md`, `provider-integration.md`).

## Prioritized implementation backlog

1. **P1-1 Ledger core** — model (immutable, unique idempotency keys), posting
   service, delivery/refusal hooks, balances aggregation. *Depends on: nothing.*
2. **P1-2 Finance API** — ledger list (filters/pagination), balances,
   handover report/confirm, correction, settlement. RBAC + rate limits.
3. **P1-3 Organizations/memberships** — auto-create on register/seed/livreur
   creation, lazy backfill on login/`/auth/me`, org in `/auth/me`, rename in
   settings. `sellerId` stays the enforcement key (migration-safe).
4. **P1-4 Provider recording** — order fields + validation + UI + reported
   cash discrepancy; settings provider list; interface doc.
5. **P1-5 Stock movements** — record on transitions/manual adjust/create/
   patch; history endpoint + UI.
6. **P1-6 Dashboard/stats** — real aggregates + ledger metrics; livreur
   outstanding + daily summary.
7. **P1-7 Morocco UX** — cities datalist, FR/AR nav+dashboard i18n with RTL.
8. **P1-8 Finance UI** — balances, ledger table, handover flow, correction
   and settlement forms, in existing design language.
9. **P1-9 Tests** — integration: ledger 269+249=518/40/478 from ledger,
   concurrent duplicate posts once, correction, handover/discrepancy,
   settlement, cross-seller isolation, livreur RBAC, stock history,
   provider discrepancy, org auto-create, dashboard metrics.
10. **P1-10 Deployment readiness** — Docker/Caddy prod path, backup, guide.
11. **P1-11 Pilot + validation docs**, Phase 1 report, README/SECURITY updates.

## Dependencies & technical risks

- **Standalone MongoDB has no multi-document transactions.** Mitigation:
  atomic status claim (existing) + unique idempotency keys on ledger/stock
  entries; duplicate/concurrent posting returns the existing entry instead
  of double-posting; a duplicate delivery retry re-attempts idempotent
  posting (self-healing) before answering 409.
- **Money as floating MAD** (existing fields). Ledger amounts rounded to
  2 decimals at posting; integer-centimes migration documented as a trigger
  in `architecture-notes.md`, not done now (risk > benefit pre-validation).
- **Existing production data**: none (not deployed). Lazy org backfill makes
  the change safe for any local/demo database anyway. Old global unique
  indexes from pre-audit versions still need the README migration note.
- **Deployment blocker (external)**: a hosting account + budget + domain are
  the user's to provide. Phase 1 delivers everything up to that step and
  states the exact ask; no fake URL.
- **Camera/thermal printing** remain unverified on real hardware; typed/USB
  fallback always present. HTTPS (deployment) is required for camera.
- **Solo bandwidth**: scope is deliberately record-only for providers and
  minimal for organizations; no new platform apps.
