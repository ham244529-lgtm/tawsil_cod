# Architecture notes — Phase 1 decisions & future readiness

## Multi-tenancy: organizations + memberships (minimal, migration-safe)

Phase 1 adds `organizations` (type `seller` now, `company` in Phase 2) and
`memberships` (user ↔ org, role `owner`/`member`/`livreur`). Every vendeur
gets a seller organization automatically (register, seed, or lazy backfill
on login/`/auth/me` for older accounts); his livreurs become members.

**Enforcement is unchanged**: every query still scopes by `sellerId`, so
isolation guarantees and tests did not move. The organization is the future
tenant key. Phase 2 path: add company organizations, `partnerships`
(sellerOrg ↔ companyOrg with pricing/terms), then migrate scoping from
`sellerId` to `orgId` collection by collection with dual-read. Doing the
entity now, while tenants are few, makes that mechanical instead of risky.
Independent livreurs (Phase 2/3) = a user with memberships in several orgs,
or his own `company`-type org of one; the model already allows both.

Roles today: `vendeur`/`livreur` on the user + membership role in the org.
Future permission-based checks (confirmation agent = `member` with limited
permissions, dispatcher, platform admin) attach to membership, not to the
user record. Platform admin must be a separate, audited access path — never
a flag that silently bypasses tenant scoping.

## Shared backend & API contract (mobile/desktop readiness)

One Express API serves web now, Expo mobile (Phase 3) and Tauri desktop
(Phase 4). Business logic lives server-side (`domain.js` rules + services);
clients render and collect input, they never decide money.

Already true: REST + JWT, platform-neutral, strict validation, RBAC.
Before mobile ships (Phase 3 entry criteria):

- **API versioning** `/api/v1` (keep `/api` as alias during transition).
  Mobile apps in the wild cannot be force-updated.
- **Auth**: short-lived access JWT + rotating refresh token per device,
  revocable (lost phone). Web may move to httpOnly cookie later.
- **Idempotency**: writes accept a client `Idempotency-Key`. Ledger,
  handover and stock entries already enforce unique keys server-side;
  status transitions are protected by the atomic claim. Extend the header
  convention to order creation before offline sync.
- **Offline sync (livreur)**: client queues operations (scan status,
  attempt, cash, handover report) with client UUID + device timestamp;
  server applies in order, the atomic claim decides conflicts, and returns
  per-operation results (applied / duplicate / conflict + current state).
  Server time wins for money timestamps. The ledger's unique keys make
  retried cash operations safe by construction.
- **Pagination**: cursor-based on orders/ledger (ledger already paginates;
  orders still cap at 500 — remove before scale).
- **Push tokens, proof-of-delivery upload** (object storage, signed URLs;
  never images in Mongo).

## Desktop: Tauri evaluated, Electron rejected (for now)

Decision: **Tauri, only if Phase 4 need is proven** (warehouse printing /
USB scanners / offline work painful on web). Tauri reuses this React
frontend in a small binary with good printer/USB access; Electron costs
~150 MB and more RAM for no user benefit here. Phase 1 preparation is only
this: keep business logic and API calls free of browser-only assumptions
(they are: `api.js` is a thin fetch client; printing is HTML/CSS that a
Tauri shell can render), and do not let desktop delay the web MVP.

## Database: stay on MongoDB

Stay. It works, the document model fits orders/events, atomic conditional
updates give the anti-double-cash guarantee, and Atlas/replica sets offer
transactions when needed. **Migration triggers** (revisit then, ledger
module first, never everything at once): complex cross-tenant financial
reporting joins, an accountant/auditor requiring relational integrity, or
analytics SQL needs. Money is floating MAD rounded to 2 decimals at ledger
posting; integer centimes is a documented future migration, deliberately
not done pre-validation.

Index discipline learned in Phase 1: unique indexes are built at connect
time before serving (`config/db.js`), because idempotency keys only protect
money once the index exists.

## Security & privacy notes (Phase 1 additions)

- Finance writes are rate-limited per account; every finance route checks
  role + seller scope; a livreur sees only his own entries/balances and can
  never confirm his own handover or post corrections/settlements.
- Logs carry method/path/error message only — no client names, phones,
  amounts or secrets.
- Law 09-08 / CNDP: client data stays inside one seller organization;
  provider recording stores only what the seller enters about his own
  shipments. Retention: orders/ledger are business records (keep for
  accounting/disputes); delete or anonymize client contact data on request
  where accounting law allows — get CNDP advice before public launch.
  The risk score remains private per seller, never shared (no blacklist).
