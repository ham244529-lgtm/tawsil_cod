# Phase 1.5 — Validation and Stabilization

Date: 17 December 2026. Status: planning only. No pilot user, feedback, or
business result exists yet — nothing in this document invents one.

## What Phase 1 really delivers (verified 2026-12-17)

Verified by reading the code and **running the tests**: `cd backend && npm ci
&& npm test` → **35/35 pass, 0 skipped** (unit + API integration on real
MongoDB), including ledger 269+249=518, commission 40, seller due 478 read
from entries; concurrent duplicate scan posts once; handover discrepancy;
cross-seller isolation; CSV double-import adds 0.

Delivered: seller auth/roles, orders + confirmation queue + risk score,
products/stock + stock-movement history, PRD/WSL barcode tickets + scan,
own-livreur workflow, immutable ledger (9 entry types, idempotency keys,
compensating corrections, two-sided handover, settlement recording),
organizations/memberships (auto-created; enforcement still `sellerId`-based),
external providers **record-only**, dashboard from real data, FR UI + AR/RTL
for nav/dashboard, Docker/Caddy production files, pilot + validation docs.

Not delivered: deployment (no URL), real users, company module, platform
admin, carrier/WhatsApp APIs, offline queue, native/desktop apps, billing.

## Is Phase 1.5 mandatory before Phase 2? — Yes, with one parallel track

**Mandatory gate before Phase 2 implementation:** deployed app + at least
3–5 real sellers using it for real orders + one physical cash reconciliation
that matches the ledger. Reason: Phase 2 multiplies every money and trust
rule across two organizations. If the seller workflow or ledger is wrong in
real life, Phase 2 builds the error bigger.

**Parallel track allowed during 1.5:** Phase 2 discovery (this pack),
recruiting one pilot delivery company, and non-code preparation (partnership
terms, pricing interviews). No Phase 2 code until the gate passes.

## Mandatory (must happen)

### 1. Deployment
- [ ] Owner decision: VPS account + budget (estimate 50–120 MAD/month, to verify)
- [ ] Owner decision: domain (`.ma` estimate 100–150 MAD/year, to verify)
- [ ] Deploy per `docs/phase1/deployment.md`: Docker Compose prod, Mongo auth,
      Caddy HTTPS, strong `JWT_SECRET`, CORS allowlist, no demo seed
- [ ] Verify: HTTPS URL, `/api/health`, register/login, camera scan on a real
      Android phone (HTTPS required), backup script run + one restore test
- [ ] `npm audit` on a normal network (blocked in the build sandbox)

### 2. Seller onboarding (pilot)
- [ ] Recruit 5–10 Moroccan COD sellers (script in `docs/phase1/pilot-guide.md`)
- [ ] Onboard each personally: account, products, city fees, livreur accounts,
      first real orders imported/created, ticket printing tested on their printer
- [ ] Support channel agreed (WhatsApp), response expectation set

### 3. Real-world workflow validation (4 weeks, per validation-plan.md)
- [ ] Daily active use, orders managed, confirmation rate, refusal rate
- [ ] Scan reliability on real phones; typed-code fallback frequency
- [ ] Ticket printing on real thermal/A4 printers
- [ ] Time saved vs seller's previous method (ask, record answers verbatim)

### 4. Financial reconciliation verification
- [ ] Weekly physical cash count procedure: livreur cash in hand counted in
      front of seller → compared to ledger outstanding → handover recorded →
      seller confirms → any difference becomes a discrepancy entry with reason
- [ ] At least one full week where ledger due = physical cash − commissions,
      or every difference explained by a discrepancy/correction entry
- [ ] External-company orders: provider reported cash vs expected, recorded

### 5. Critical fixes only
- Bugs found by pilot sellers that block orders, cash, or stock. Nothing else.

## Optional (only if time, never blocking the gate)
- Full Arabic translation beyond nav/dashboard
- Pagination beyond the 500-order list cap
- Email password reset (today: manual/admin process — document it for pilot)
- Export formats beyond CSV; nicer reports

## Exit gate to Phase 2 implementation
1. Production URL live ≥ 4 weeks, backups verified.
2. ≥ 5 active pilot sellers, ≥ 3 say they would pay (recorded, not assumed).
3. Cash reconciliation matches physical counts or discrepancies are explained.
4. No open critical bug in orders/cash/stock.
5. One delivery company agrees in writing (even WhatsApp) to pilot Phase 2.

If the gate fails: fix the seller product first. Phase 2 waits.
