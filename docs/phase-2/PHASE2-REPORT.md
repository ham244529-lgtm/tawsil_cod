# Phase 2 Report — Delivery Company Operations

Date: 2026-12-23. Owner explicitly approved Phase 2 on 2026-12-23
("doz l phase 2 w ntestiw dik sa3a" — go to Phase 2, we test after),
overriding the Phase 1.5 gate sequencing. Honest state: **not deployed,
no real sellers or companies yet** — deployment (free Render+Atlas test)
and real-world validation are still pending and are not claimed here.
Money rule unchanged: Wassel records and reconciles only. No wallet, no
custody, no transfers, no billing, no mobile/desktop apps, no carrier API.

## What was built (roadmap slices 1–6)

1. **Tenancy foundation** — organizations `seller|company` with shareable
   invite codes (`SLR-…`/`CMP-…`), profile, zones, fees; memberships
   `owner|dispatcher|member|livreur` with active/inactive status; auth
   context resolves memberships on every request; org-scoped authorization
   helpers (`requireOrg`/`resolveOrg`) — scope always comes from the
   authenticated membership, a forged client `orgId` gets 403. Existing
   `sellerId` enforcement untouched. A user can belong to a seller org
   AND a company org (`POST /auth/company-org`). Register as seller
   (existing) or company (`accountType: 'company'`, company name, city,
   zones, phone, fees). `/auth/me`, login and register return memberships.
2. **Company org** — profile/settings (name, phone, city, zones, delivery
   fee default + per city, return fee, COD fee %), staff management
   (owner creates dispatcher/courier accounts, deactivate → token 401),
   dashboard from real data (shipments today, by status, in transit,
   delivered/refused, partners, collected, fees, due to sellers, courier
   outstanding).
3. **Partnership** — seller↔company invite by code or owner email, other
   side accepts/rejects, suspend/reactivate, agreed-fees snapshot.
   No active partnership = no shipment exchange (403, tested).
4. **Shipment entity** separate from Order — seller dispatches a
   confirmed/prepared order (confirmed is auto-prepared via existing stock
   logic) → Shipment with the order's WSL code, fee snapshot, attempts,
   history. Company accept/reject (rejected = order dispatchable again),
   assign/reassign, bulk accept, bulk assign with per-item failures.
   Courier sees only assigned shipments; attempts with failure reasons +
   reschedule; delivered records cash; refused → returned (hub) →
   returned_to_seller (seller confirms receipt, stock restored exactly
   once via the existing order stock logic). One active shipment per
   order (partial unique index). Client phone/address masked for
   company/courier after closure (data minimization).
5. **Company finance on the immutable ledger** — counterparty/company/
   shipment/partnership fields; new types `company_fee`,
   `courier_handover`, `company_settlement`. Courier handover two-sided
   (report does not reduce outstanding, owner confirm does, dispatcher
   and courier can never confirm, mismatch = discrepancy entry).
   Company settlement reported by company, confirmed by seller
   (record-only), mismatch = discrepancy. Balances derived per seller,
   per company, per courier. Disputes: either side flags a
   shipment/settlement with reason, other side sees it, resolution posts
   a compensating correction entry (original never edited).
   **Money test proven through the company flow: 269 + 249 = 518
   collected, fees 2×20 = 40, seller due 478 from ledger entries.**
6. **Audit log + idempotency** — append-only `AuditLog` (actor, org,
   action, entity, from/to status) on partnership, shipment status,
   assignment, finance confirmations, disputes, staff changes.
   `Idempotency-Key` header on dispatch, shipment status/accept,
   handovers, settlements: unique per org+key+route, replay returns the
   original response. `/api/v1` alias mounted beside `/api`.
7. **Frontend** (existing design, FR labels, AR nav keys added) — company
   dashboard, shipments inbox + dispatch board (bulk accept/assign),
   staff, zones/fees settings, company finance (balances, handovers,
   settlements, disputes, ledger); seller partners page, dispatch orders
   to company, shipment tracking, settlement confirmation; company
   livreur assigned shipments, scan/manual WSL code, attempt/delivered/
   refused, cash, handover report. Register screen: seller/company toggle.
8. **Seed** — demo company (`societe@wassel.ma`) + company courier
   (`livreur-societe@wassel.ma`) + active partnership + 1 shipment waiting
   for acceptance, behind the existing demo-seed guards, fake data only.

## DB / API changes

- New collections: `partnerships`, `shipments`, `companysettlements`,
  `disputes`, `auditlogs`, `idempotencyrecords`.
- Extended: `users` (role `company`, `active`), `organizations` (code,
  phone, city, zones, fees), `memberships` (dispatcher, status),
  `orders` (activeShipmentId, companyOrgId), `ledgerentries`
  (counterpartyOrgId, companyOrgId, shipmentId, partnershipId; sellerId
  now optional for company-leg entries), `handovers` (context, companyOrgId).
- New API (also under `/api/v1`): `POST /auth/company-org`,
  `GET/PATCH /company/profile`, `GET/POST /company/staff`,
  `PATCH /company/staff/:userId`, `GET /company/dashboard`,
  `GET /partnerships`, `POST /partnerships/invite`,
  `POST /partnerships/:id/respond|suspend`, `POST /shipments/dispatch`,
  `GET /shipments`, `GET /shipments/:id`, `GET /shipments/scan/:code`,
  `POST /shipments/:id/accept|reject|assign|status|attempt`,
  `POST /shipments/bulk-accept|bulk-assign`,
  `GET /company/finance/balances|ledger|handovers`,
  `POST /company/finance/handovers`, `POST /company/finance/handovers/:id/confirm`,
  `POST /company/finance/settlements`, `GET /finance/company-settlements`,
  `POST /finance/company-settlements/:id/confirm`,
  `POST/GET /disputes`, `POST /disputes/:id/resolve`, `GET /audit`.
- Migration note: new indexes build at connect (`init()`), existing data
  untouched; seller orgs get codes lazily. No breaking change to Phase 1
  routes or responses (memberships are additive).

## Test evidence (actually run, 2026-12-23)

- `npm run check`: 25 backend files OK.
- `npm test`: **48/48 pass, 0 skipped** — all 35 Phase 1 tests still green
  + 13 new Phase 2 integration tests on real MongoDB
  (`backend/tests/phase2.integration.test.js`): company register/zero
  seller data, staff + dispatcher-cannot-confirm, partnership
  invite/accept/no-partnership-blocked, dispatch + idempotent replay,
  bulk accept/assign, cross-tenant invisibility (seller B, company Y,
  other courier), attempts, no-backwards, concurrent duplicate delivery
  (one 200/one 409, ledger once), money journey 518/40/478, handover
  report/confirm/discrepancy/no-self-confirm, settlement confirm,
  reject + re-dispatch, refused→returned→receipt stock-once, dispute +
  correction, deactivated courier 401, audit actions present,
  unauthorized/forged-orgId, `/api/v1`, dual seller+company membership.
- Frontend `npm run build`: OK.
- Production boot check: seed refused in production (exit 1), dev seed OK
  (company code printed), production server health OK, static `/` 200,
  company login + dashboard returned the seeded dispatched shipment,
  clean SIGTERM shutdown.

## Limitations (honest)

- Not deployed; no real company/sellers; camera scan + thermal printing
  still unverified on real devices.
- Authorization for seller data still uses `sellerId` (preserved by
  design); memberships enforce company/partnership/shipment scope.
  Seller "member" role exists in the model but seller staff UI is Phase 1
  livreurs only.
- Deactivating a staff user deactivates the whole account (a person who
  is staff in two orgs loses both) — acceptable for pilot, revisit later.
- Lists capped (shipments 500, audit/ledger paged by limit); in-memory
  rate limiter is single-instance; JWT in localStorage; Arabic UI is
  navigation-level, company screens are French.
- Client-data masking after closure is implemented; Law 09-08/CNDP
  declaration and partnership terms still need legal review before
  commercial launch.
- No carrier API, no public tracking page, no route optimization,
  no offline queue (idempotency keys prepare it).

## How the owner tests (fake accounts, ~10 minutes)

Local: `cd backend && npm run seed -- --force && npm run dev`, frontend
`npm run dev`. Password = `SEED_PASSWORD` (default `demo1234` local).

1. Login **societe@wassel.ma** → Société dashboard: 1 expédition à
   accepter, 1 vendeur partenaire. Note the company code in Réglages.
2. **Expéditions**: accept the seeded shipment, create a courier in
   **Équipe** (or use livreur-societe@wassel.ma), assign it.
3. Login **livreur-societe@wassel.ma** → Mes colis: take the parcel,
   mark delivered with the cash amount.
4. Declare the cash handover (Mes colis, bottom). Login société →
   **Finance**: confirm the handover, declare a settlement to the seller.
5. Login **demo@wassel.ma** (seller) → **Expéditions**: confirm the
   settlement received; check Finance balances (due settled).
6. Full money test: seller creates two orders 269 + 249, confirms,
   dispatches both to the company; company accepts/assigns; courier
   delivers both; Finance must show collecté 518, frais 40, dû 478.
7. Try the refusals: dispatch without partnership, double-scan a
   delivered shipment (409), courier confirming his own handover (403).

## Interview explanation

"Phase 2 adds delivery companies without rewriting the tested seller core:
Order stays seller-owned (stock/cash rules), a new Shipment entity carries
company operations, and a Partnership is the only door for cross-tenant
access, enforced from authenticated memberships — never client input.
Money stays on the same immutable, idempotent ledger with counterparty
orgs, so the 518/40/478 reconciliation is derived from entries, handovers
and settlements are two-sided records, and disputes resolve as
compensating entries. Every cross-org action is audit-logged, mutations
accept Idempotency-Key for safe retries, and client PII is masked after
shipment closure."
