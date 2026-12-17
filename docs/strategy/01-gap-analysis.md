# 01 — Gap Analysis: Existing Product vs Vision

Method: every source file and document in the repository was read
(backend routes/models/middleware/utils, frontend, README, AUDIT,
SECURITY, FINAL-REPORT, cahier des charges, Jira backlog, seller
research). Current commit: `dcdc9e8`. Tests: 25/25 passing.
Not deployed. No real users yet.

## 1. What exists today (real, tested)

| Area | State |
|---|---|
| Stack | React 18 + Vite 5 web SPA; Express 4 + Mongoose 8; MongoDB |
| Auth | Register/login, bcrypt, JWT HS256, rate limiting, DB-verified user per request |
| Roles | `vendeur` (seller) and `livreur` (his employee) only |
| Products | `PRD-…` Code 128 barcode, stock, reserved stock, low-stock alert, cost price |
| Orders | `WSL-…` parcel ticket (ID only in barcode), 9 statuses, no going backwards, atomic duplicate-scan protection (409) |
| Confirmation | Queue oldest-first, call attempts, relances, Darija script, WhatsApp `wa.me` templates, >24h alert |
| Risk | Private anti-fake-order score (phone, duplicate, vague address, past refusals) |
| Delivery | Scan/manual code, camera when browser allows, USB scanner, delivery attempts + reschedule, refusal reason, return restores stock once |
| Cash | Daily + weekly report: collected − commission = to return; seller confirmation |
| Profit | Real profit per collected order (product, ads, return fee, COD fee) |
| CSV | Idempotent import with dedupe + invalid-row report; safe export |
| Carrier | Manual carrier name + AWB only. No carrier API |
| Security | RBAC + seller scoping on every query, strict validation, CORS allowlist, headers, Law 09-08 notes |
| Tests | 15 unit + 10 API integration on real MongoDB |

## 2. Gap vs the vision, module by module

| Vision module | Today | Gap |
|---|---|---|
| Seller management | ~70% of core | No team members (confirmation agent role), no customer entity, no delivery-company link, no settlement view, list caps (500 orders) |
| Delivery company | 0% | No company tenant, no dispatch, no zones, no pricing, no partnerships, no company livreurs |
| Independent livreur | Partial | Livreur exists only as seller's employee; no independent account, no multi-seller/multi-company work, no offline |
| Platform admin | 0% | No admin role, no tenant management, no subscriptions, no support/disputes, no monitoring UI |
| Financial settlement | Report only | Cash report exists; **no ledger**, no settlement records, no reconciliation with carriers, no dispute trail |
| Mobile app | Web mobile-first | No native app, no offline queue, camera depends on browser |
| Desktop app | 0% | Web printing only; thermal/USB unverified on real hardware |
| SaaS | 0% | No plans, billing, usage limits, onboarding funnel |

## 3. Reusable components (keep, extend)

- **`backend/src/utils/domain.js`** — pure, tested business rules
  (status machine, cash, profit, risk, phone, CSV). This is the seed
  of the shared business-logic package for web/mobile/desktop.
- **Atomic status claim** (`findOneAndUpdate` on expected status) —
  the anti-double-cash pattern. Reuse for dispatch, settlement, stock.
- **Seller scoping everywhere** — every query filters by `sellerId`.
  This is proto-multi-tenancy; it generalizes to organizations.
- **Per-tenant sequences + compound unique indexes** (`PRD-`, `WSL-`
  codes unique per seller) — generalizes per organization.
- **Validation layer + rate limiter + auth middleware** — reusable
  for new roles; needs permission-based extension (see doc 03).
- **CSV fingerprint dedupe** — reusable for company bulk import.
- **Frontend views** (confirmation queue, scan, cash, tickets) —
  reusable screens; `App.jsx` (897 lines, all views in one file)
  must be split before it grows.
- **Test approach** (node:test + supertest + real Mongo) — extend,
  do not replace.

## 4. Architectural limitations

1. **Tenancy is a user, not an organization.** `sellerId` points to a
   `User`. A seller team, a company with dispatchers, or a livreur
   working for two companies cannot be modeled. → Organizations +
   memberships (doc 06). This is the #1 structural change.
2. **Role is one string on the user** (`vendeur`/`livreur`). No
   per-organization role, no permissions, no admin/support.
3. **Money is computed, not recorded.** Cash/profit are calculated
   from orders on the fly. There is no ledger: no immutable record of
   "livreur owes seller X", no partial payments, no corrections trail.
   Settlement on top of computed numbers will create disputes.
4. **Stock is counters** (`stock`, `reserved`), not movements. No
   audit trail of who changed stock and why; multi-warehouse impossible.
5. **Order events are embedded** in the order document. Fine now;
   unbounded growth and weak cross-order audit later. Needs an
   append-only audit/event collection for admin/disputes.
6. **No idempotency keys on API writes.** Duplicate-scan is protected
   by the status machine, but offline mobile sync needs client-generated
   operation IDs (doc 06).
7. **No pagination** (caps: 500 orders, 2000 export rows), no API
   versioning (`/api` unversioned), JWT 7 days in `localStorage`,
   no refresh tokens / device sessions (needed for mobile).
8. **In-memory rate limiting** = single instance only.
9. **No background jobs** (relance reminders, stuck-parcel alerts,
   settlement generation, webhooks) — everything is request-driven.
10. **Frontend monolith**: one `App.jsx`, no router, no shared
    component library, no i18n framework (French/Darija hard-coded).
    Arabic (RTL) will need real i18n work.

## 5. Missing business logic (for the vision)

- Seller ↔ company partnership: request, accept, pricing per zone,
  service terms, suspension.
- Dispatch: assign parcels to livreurs by zone, capacity, route order.
- Zones & pricing tables (city/quartier fees, return fees, COD %).
- Settlement: who owes whom, per period, with proof and confirmation
  by both sides; delivered-but-unpaid detection vs carriers.
- Disputes: lost/damaged parcel, cash mismatch, refusal contested.
- Customer entity: repeat-customer view across orders (today: phone
  history inside one seller only — correct for privacy, keep scoped).
- Independent livreur: own account, availability, earnings across
  sellers/companies, reputation (private, factual — never public blacklist).
- Subscriptions: plans, limits (orders/month, seats), billing, dunning.
- Notifications: SMS/WhatsApp Business/push (today: `wa.me` links only).
- Public tracking page for the end customer (tokenized link).

## 6. Multi-tenant readiness: 6/10

Good: strict seller scoping, per-tenant codes, cross-seller isolation
tested. Missing: organization entity, memberships, per-org roles,
admin cross-tenant access with audit, tenant suspension, usage metering.
The migration is mechanical (sellerId → organizationId) if done
**before** many real tenants exist. Do it in Phase 1/2 boundary,
not after growth.

## 7. Can the backend serve Web + Mobile + Desktop? Yes, with additions

REST + JWT already platform-neutral. Needed before mobile/desktop:
API versioning (`/api/v1`), refresh tokens + device sessions,
idempotency keys, offline sync protocol, pagination, push notification
tokens, file upload (proof-of-delivery photo/signature), and a shared
TypeScript domain package so status/cash rules exist once.
Express is not the bottleneck; do not migrate frameworks.

## 8. Security & financial risks (forward-looking)

| Risk | Why it grows | Mitigation (phase) |
|---|---|---|
| Cash disputes | More actors (company, independent livreur) touch cash | Ledger + two-sided confirmation before settlement (Ph. 2) |
| Holding client money | Tempting "wallet" feature | Legal review first; records-only until then (Ph. 2+) |
| Cross-tenant data leak | Company sees many sellers' clients | Tenant scoping tests per role; admin access audited (Ph. 1–2) |
| Personal data (Law 09-08/CNDP) | Client phone/address shared seller→company→livreur | Purpose limitation, minimum fields per role, retention, CNDP declaration advice (Ph. 1) |
| Fake livreur / account takeover | Mobile + cash | Device sessions, refresh rotation, OTP option, cash limits per livreur (Ph. 3) |
| Offline double-delivery | Sync conflicts | Idempotency keys + atomic claim already proven (Ph. 3) |
| Public risk/blacklist | Sharing refusal data across sellers | **Never.** Risk stays private per seller (legal + trust) |
| Single-instance limits | Rate limit, no jobs | Redis + job queue when scaling (Ph. 5) |

## 9. Verdict

The foundation is right and unusually well-tested for its stage.
The vision needs **one structural upgrade** (organizations +
memberships + ledger) and **validation with real users** — not a
rewrite, not a framework migration. Sequence matters more than speed:
deploy and validate the seller product first; every later phase
depends on that proof.
