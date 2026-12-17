# Phase 2 Architecture

## Is current Org/Membership sufficient? No — but it is the right seed
Evidence: `Organization` (type seller|company, ownerId, status) and
`Membership` (userId, orgId, role owner|member|livreur) exist with unique
indexes and lazy backfill (`services/org.js`). But authorization never reads
memberships; every query scopes by `sellerId`, and a livreur is tied to one
seller via `User.sellerId`. Phase 2 keeps the tables and makes them the
enforcement key.

## Tenancy design
- **Organizations:** seller org, company org. A user may belong to several
  orgs (e.g. courier for two companies) via memberships.
- **Membership roles:** seller: `owner|member(confirmation)|livreur`;
  company: `owner|dispatcher|courier|accountant(read-only finance)`.
- **Partnership:** `Partnership {sellerOrgId, companyOrgId, status:
  invited|active|suspended, feeAgreement, invitedBy}` — the only door for
  cross-org access. No partnership = no visibility, enforced in queries.
- **Shipment ownership decision:** keep `Order` seller-owned; add `Shipment`
  (orderId, sellerOrgId, companyOrgId, courierId, status, feeSnapshot,
  codAmount) created at dispatch. One order → many shipments over time
  (re-dispatch after rejection), one active shipment at a time (unique partial
  index). Order status derives from active shipment; seller stock/cash rules
  stay on Order, company operations on Shipment. This avoids rewriting the
  tested Phase 1 order machine.

## Data isolation enforcement
- Every query carries org scope from the authenticated membership, never from
  client input. Cross-org reads join through Shipment + active Partnership.
- Client personal data (name/phone/address) exposed to company/courier only
  for active shipments; masked in lists; full only on shipment detail.
- **Audit trail:** append-only `AuditLog {orgId, actorId, action, entity,
  entityId, at, meta}` for cross-org reads of client data, status changes,
  finance confirmations, membership changes. No PII values in meta.

## Ledger extension
Add `counterpartyOrgId`, `shipmentId`, keep immutability + unique
idempotency keys (key includes org + shipment + event). New types:
`company_fee`, `courier_handover`, `company_settlement`. Balances derived
per (sellerOrg, companyOrg) pair and per courier. Corrections compensating.
CashConfirmation legacy model: freeze, ledger is the single source.

## Provider integrations — honest status
- **Manual record-only:** exists today (provider fields on Order). Stays.
- **Integration-ready:** `Shipment` + provider interface spec
  (`docs/phase1/provider-integration.md`): create shipment, status webhook,
  cash report — designed, not built.
- **Real integrations: NONE.** No Sendit/Amana/Speedaf API is connected.
  Phase 2 target companies work inside Wassel; carrier APIs are Phase 5.

## Multi-platform preparation (build nothing yet)
- Client-supplied `Idempotency-Key` header required on all mutations;
  server stores key+response for safe retry (mobile offline queue replays).
- Offline sync protocol (design): courier app queues scan/status/cash events
  with client UUID + timestamp; server applies in order, atomic claim decides
  conflicts, response lists accepted/rejected with reasons.
- Auth: refresh tokens + device sessions before mobile; keep JWT access short.
- API versioning: `/api/v1` prefix introduced with Phase 2 routes; Phase 1
  routes aliased, not broken.
- Windows/Tauri: web UI stays framework-light; printing via browser print
  CSS (exists); bulk operations are API-first so a desktop shell can reuse.
- Centralized logic: all rules in backend domain/services; clients render only.

## Migration from sellerId (no Phase 1 breakage)
1. Add orgId to Order/Product/Ledger writes (dual-write), backfill from
   existing orgs; reads keep sellerId until verified equal.
2. Introduce membership-checked middleware beside existing role checks.
3. Switch reads to org scope behind tests; keep sellerId column as owner ref.
4. Each step ships with the full Phase 1 suite green (35 tests minimum).

## Law 09-08 / CNDP
Sharing client data seller→company→courier needs a stated purpose (delivery),
minimization (active shipment only), retention limit (mask after closure +
N days), and seller/company responsibility notes in partnership terms.
Practical measures, not legal advice; CNDP declaration to review with a lawyer
before commercial launch.
