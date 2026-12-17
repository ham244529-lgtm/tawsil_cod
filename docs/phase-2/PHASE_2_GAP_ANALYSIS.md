# Phase 2 Gap Analysis — Delivery Company Operations

Date: 17 December 2026. Evidence: code inspection + tests run (35/35 pass).
Severity: 🔴 blocks Phase 2 · 🟠 needed in Phase 2 · 🟡 later.

## Reusable assets (already real)
- Pure domain rules `backend/src/utils/domain.js`: status machine (9 statuses,
  no going backwards), duplicate-scan 409, cash formula, risk score, CSV.
- Atomic status claim + idempotent ledger posting (`services/ledger.js`):
  concurrent duplicate delivery posts money once — proven by tests.
- Immutable ledger with corrections/discrepancies/handovers/settlements.
- Organizations/memberships tables + lazy backfill (`services/org.js`).
- Stock movements history; barcode tickets; confirmation queue; RBAC +
  seller isolation; validation/rate-limit/security headers; test harness
  (real MongoDB integration) ready to extend.

## Gaps by area

### Company management 🔴
No company registration, profile, staff, or dashboard. `Organization.type`
already allows `'company'` (models/index.js) but nothing creates or uses it.
User roles are only `vendeur|livreur`; membership roles `owner|member|livreur`
exist but are never checked for authorization — enforcement is `sellerId`.

### Shipment operations 🔴
An order belongs to one seller (`sellerId` required) with optional own
`livreurId` or record-only provider fields. There is no shipment entity, no
company acceptance, no assignment to a company courier, no bulk operations,
no dispatch queue. Delivery attempts exist (reschedule) but failure-reason
taxonomy is thin (refusal reasons only).

### Courier management 🟠
Own-livreur accounts, assigned parcels, outstanding cash, daily summary exist.
Missing: company courier pool, reassignment between couriers, workload view,
courier belonging to a company org (today `User.sellerId` ties livreur to one
seller — an independent/company courier cannot be modeled).

### Finance 🟠
Ledger is seller-scoped (`sellerId` required, `orgId` optional, no
counterparty). Phase 2 needs: company fee entries, seller↔company balances,
courier→company handover, company→seller settlement recording, per-partnership
reconciliation. The immutability/idempotency design carries over unchanged.

### Seller–company collaboration 🔴
No partnership/invitation, no dispatch request, no shared tracking view, no
status synchronization, no dispute flow. Provider fields are free text the
seller types; the company never sees or confirms anything.

### Multi-tenancy 🔴
Tenant = seller user today. Cross-organization access (company reading a
seller's shipment client name/phone/address) has no model, no grant, no audit.
This is the central Phase 2 design problem (see ARCHITECTURE).

### External providers 🟡
Record-only fields + interface spec (`docs/phase1/provider-integration.md`).
**No provider API is connected** (Sendit/Amana/etc. — none). Integration-ready
only in the sense that fields exist.

### Multi-platform 🟠
API is shared and status changes are idempotent by design (atomic claim), but
there are no client-supplied idempotency keys on general mutations, no offline
sync protocol, no API versioning, JWT in localStorage (web), no refresh-token/
device-session model for mobile.

### Security / compliance 🟠
Good Phase 1 baseline (bcrypt, JWT HS256, RBAC, validation, rate limits,
CORS allowlist). Gaps for Phase 2: membership-based authorization, audit log
of cross-org data access, Law 09-08/CNDP basis for sharing client personal
data seller→company→courier, data-retention/erasure process, password reset.

### Tech debt noted
- `App.jsx` single file (~1,150 lines) — split before adding company UI.
- Orders list cap 500, export cap 2,000 — pagination needed at company volume.
- In-memory rate limiter (single instance). Float MAD rounded at posting.
- CashConfirmation legacy model overlaps ledger handover — decide one source.
- Arabic = nav/dashboard only. `npm audit` never run (sandbox-blocked).
