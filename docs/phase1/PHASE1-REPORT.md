# Wassel COD — Phase 1 implementation report

Date: 17 December 2026. Scope: Seller-First MVP (Morocco nationwide, own
livreurs **and** external providers record-only, desktop-ready architecture,
Wassel records/reconciles money only). Baseline verified in code:
strategy `40a264be`, implementation `dcdc9e89`, 25/25 tests, not deployed.
Gap analysis written before coding: `01-gap-analysis-backlog.md`.
**Nothing in this report claims a deployment, a carrier API connection, or
real-user validation — none of those exist yet.**

## 1. Updated audit (what was missing)

Money was computed from orders, not recorded (no ledger, handovers,
settlements, corrections, discrepancy trail). Tenancy was a user, not an
organization. External providers were free-text carrier/AWB. Stock had no
movement history. Dashboard had no ledger metrics. French only, no RTL,
city free-text. No deployment artifacts. Two frontend bugs: `Auth`
referenced undefined variables; Settings called `downloadCsv()` without its
required arguments. All addressed below; existing behavior and all 25
pre-existing tests preserved.

## 2. Feature checklist

| Area | Status |
|---|---|
| Seller auth/dashboard/profile/settings/isolation/orders/products/inventory/reports | Done (existing + dashboard ledger metrics) |
| Orders CRUD/status/history/search/filter/CSV/dedupe/validation | Done (existing; provider columns added to CSV) |
| Inventory reserve/deduct/return-once | Done + **movement history** API/UI |
| Own livreurs: accounts, assignment, scan, status, cash, history, outstanding, daily summary | Done (outstanding + summary from ledger) |
| External providers: name/service/shipment/tracking/fee/status/reported cash | Done, **record-only**; interface spec in `provider-integration.md`; no API claimed |
| Financial ledger: immutable entries, idempotent posting, corrections, derived balances, handover two-sided, settlement recorded, discrepancies | **Done** (core of Phase 1) |
| Dashboard from real data incl. fees/commissions/due/discrepancies/stock | Done |
| Organizations/memberships minimal + lazy backfill | Done; `sellerId` enforcement unchanged |
| Morocco: MAD, Africa/Casablanca, 06/07 phones, cities list, FR + AR nav/dashboard RTL | Done (AR scope honest: nav + dashboard labels, extensible dictionary) |
| Security review of new code | Done (below) |
| Tests unit + integration + build + prod boot | Done, outputs in §6 |
| Deployment | **Ready, blocked** on owner's hosting/domain/budget (§7) |
| Pilot + 4-week validation | Materials ready (`pilot-guide.md`, `validation-plan.md`); no users yet |
| Out of scope respected | No company dashboard, marketplace, mobile/desktop app, billing, gateway, wallet, transfers, AI |

## 3. Database changes

New collections: `organizations` (unique owner+type), `memberships`
(unique user+org), `ledgerentries` (unique `idempotencyKey`; seller/type/
order/livreur indexes; model-level immutability guard), `handovers`
(partial-unique seller+idempotencyKey), `stockmovements` (unique
idempotencyKey). Orders gain provider fields (`providerName`,
`providerService`, `shipmentRef`, `trackingRef`, `providerFee`,
`providerReportedCash`, `providerStatus`; `carrier`/`awb` kept as mirrors).
Settings gain `providers[]`. Unique indexes are now built at DB connect,
before serving traffic — idempotency only protects money once they exist
(this was a real race found by the new tests).

## 4. API changes

```text
GET  /api/finance/ledger?type=&livreurId=&orderId=&page=&limit=
GET  /api/finance/balances            derived balances + outstanding/livreur
GET/POST /api/finance/handovers       report (livreur own / vendeur for his)
POST /api/finance/handovers/:id/confirm   vendeur only; mismatch = discrepancy
POST /api/finance/corrections         vendeur only; signed amount + reason
POST /api/finance/settlements         vendeur only; external settlement record
GET  /api/products/:id/history        stock movements (vendeur, own only)
GET  /api/stats/summary               + dashboard, finance, livreurSummary
GET  /api/auth/me, login, register    + organization {id,type,name,membershipRole}
PATCH /api/orders/:id                 + provider fields; provider-only after delivery
GET  /api/health                      + db state, 503 when disconnected
```

## 5. Financial ledger documentation

Entry types: `cod_expected`, `cash_collected`, `delivery_fee`,
`commission`, `seller_due`, `cash_handover`, `settlement_recorded`,
`correction`, `discrepancy`. Amounts in MAD, rounded to 2 decimals.
Posting points: parcel goes out → `cod_expected`; delivered →
`cash_collected` + `delivery_fee` + `commission` + `seller_due`
(= cash − commission; for external providers the provider fee is the
commission recorded); refused → compensating `correction` reversing the
expectation; provider reported cash → `settlement_recorded` +
`discrepancy` when ≠ seller-due; handover report → `cash_handover`;
seller confirmation → `settlement_recorded` (kind `handover_confirm`) +
`discrepancy` on mismatch.

Rules enforced in code: entries are immutable (no update/delete route;
model hooks refuse mutation); corrections are new signed entries with a
mandatory reason; every posting carries a unique idempotency key
(`order:<id>:<event>` etc.), so duplicate/concurrent scans and retries can
never double-post — a duplicate delivery retry even re-posts idempotently
(self-healing) before answering 409. Balances are always derived:
expected, collected, fees, commissions, seller-due (+ corrections),
reported, confirmed handovers, settlements, discrepancies,
outstanding = seller-due − confirmed − settlements. Wassel holds no funds
and moves no money; settlements document money received outside Wassel.

Mission example, proven from ledger entries in integration tests:
orders 269 + 249 MAD → collected **518**, commission **40**,
seller-due **478**, outstanding 478 until handover confirmation.

## 6. Test results (real outputs)

```text
$ cd backend && npm run check
check: 22 fichiers OK

$ npm test        # node --test --test-concurrency=1 "tests/*.test.js"
✔ auth / rbac / products / cash mission 518-40-478 / returns once /
  confirmation queue / csv double-import / validation & privacy /
  deleted livreur token / seed on real Mongo          (10 pre-existing API)
✔ domain unit incl. ledger balances 518/40/478        (13 unit)
✔ org auto-create + membership + /auth/me
✔ ledger: 269 + 249 = 518 collected, 40 commission, 478 due FROM LEDGER
✔ ledger isolation: other seller sees nothing
✔ handover: report ≠ outstanding, confirm settles, mismatch = discrepancy
✔ correction: compensating entry, original untouched, reason required
✔ provider: record-only, reported-cash discrepancy, settlement recorded
✔ stock history: reserve/deduct/restore, return restores once
✔ dashboard metrics match data; livreur summary scoped
✔ settings providers + org rename sync                (9 Phase 1 API)
✔ validate unit                                        (3)
ℹ tests 35 · pass 35 · fail 0 · skipped 0

$ cd frontend && npm run build
✓ 196 modules transformed · dist JS 270.37 kB (gzip 75.66 kB) · built

Production boot (NODE_ENV=production, real Mongo):
health 200 {"ok":true,"app":"wassel-cod","db":"connected"}
register 201, organization "Prod Shop" role owner; balances 200 all zero;
SIGTERM clean exit. Demo seed in production: refused, exit 1.
```

Notes: test files run sequentially (in-memory MongoDB needs >500 MB free on
its dbPath filesystem; test dbPath now lives under `~/.cache`). `npm audit`
still could not run in the build sandbox — run it on a normal machine/CI.

## 7. Deployment status

**Ready, not deployed. No production URL exists.** Deliverables:
`backend/Dockerfile`, `frontend/Dockerfile` + `Caddyfile` (automatic
HTTPS), `docker-compose.prod.yml` (Mongo with auth, no public port;
backend private; Caddy only public entry), `.env.prod.example`,
`scripts/backup.sh` (nightly, 14-day retention), step-by-step
`deployment.md`. **Exact ask:** owner's (1) VPS hosting account or
approval+budget, (2) domain name, (3) monthly budget confirmation
(estimates to verify: ~50–120 MAD/month VPS, ~100–150 MAD/year `.ma`).
Then deployment + verification is one session.

## 8. Remaining limitations (honest)

- Not deployed; no real sellers yet; pilot/validation not started.
- Camera scan + thermal printing unverified on real hardware (HTTPS after
  deployment; typed/USB fallback always present).
- Arabic covers navigation + dashboard labels with RTL; other screens
  remain French (dictionary structure ready to extend).
- No carrier API, WhatsApp Business API, offline queue, native/desktop
  app, billing, or payment gateway (all explicitly out of Phase 1).
- Orders list still caps at 500 (ledger paginates); cursor pagination
  before scale. In-memory rate limiting = single instance. JWT in
  `localStorage` (documented trade-off). Money is floating MAD rounded at
  posting; centimes migration documented, not done.
- Standalone MongoDB: atomic claim + idempotency keys instead of
  multi-document transactions (equivalent guarantee for these flows).

## 9. Phase 2 recommendations

1. Deploy, run the 4-week pilot, hit ≥5 active / ≥3 willing to pay before
   building more (decision criteria in `validation-plan.md`).
2. Company organizations + partnerships + dispatch, only with a signed
   pilot company; settlement statements over the existing ledger.
3. Confirmation-agent membership role with limited permissions.
4. API `/v1`, refresh-token device sessions, cursor pagination — the
   mobile-readiness list in `architecture-notes.md`.
5. First provider adapter only with a commercial agreement + sandbox
   (interface in `provider-integration.md`).

## 10. Explain it in an interview (simple)

"Wassel COD helps Moroccan sellers who sell cash-on-delivery. Each product
and each parcel has a barcode ticket containing only an ID. Scanning moves
the parcel through a status machine that cannot go backwards, and the
status change is an atomic claim: if two scans arrive at the same time,
only one wins, so cash and stock can never double. In Phase 1 I added a
financial ledger: every money fact — expected, collected, commission,
amount due to the seller, cash handover, provider settlement, correction,
discrepancy — is an immutable entry with a unique idempotency key, and
balances are computed from the entries. Wassel never holds money; it
records and reconciles it, which is also the legally safe position. A
livreur reports his cash handover and the seller confirms what he
received; any difference becomes a visible discrepancy entry instead of an
argument. Sellers also work with external delivery companies in
record-only mode: the app stores what the company reports and flags
mismatches, without pretending an API exists. Organizations and
memberships prepare multi-tenancy while seller isolation stays enforced
exactly as before. Everything is proven by 35 tests on a real MongoDB,
including 269 + 249 = 518 collected, 40 commission, 478 due — read back
from the ledger itself."
