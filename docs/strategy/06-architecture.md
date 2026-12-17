# 06 — Architecture Recommendations

Principle: **evolve, do not rewrite.** Current stack (React/Vite,
Express, MongoDB, JWT) can carry Phases 1–3. Changes below are
additive and sequenced.

## 1. Database architecture

### Target collections (MongoDB)

| Collection | Purpose | Key fields / indexes |
|---|---|---|
| `users` | Person, login | email unique, phone, passwordHash |
| `organizations` | Tenant: seller or company | type, name, status (active/suspended), plan |
| `memberships` | User ↔ org + role | unique (userId, organizationId), role |
| `products` | Seller catalog | (organizationId, barcode) unique — exists as sellerId today |
| `orders` | Parcel/order | (organizationId, number) unique; companyId, livreurId, status, importKey |
| `partnerships` | Seller ↔ company terms | sellerOrgId, companyOrgId, pricing, status |
| `zones` / `pricingRules` | Company fees per city/quartier | companyOrgId, city, fee, returnFee, codPercent |
| `ledgerEntries` | Immutable money records | org pair, orderId, type, amount, direction, createdBy; **never updated/deleted** |
| `settlements` | Period statement seller↔company/livreur | period, totals, status, confirmedBy both sides |
| `stockMovements` | Stock audit | productId, delta, reason, orderId, by |
| `auditEvents` | Who did what | actor, org, entity, action, at; append-only |
| `devices` / `refreshTokens` | Mobile sessions | userId, device, token hash, revokedAt |
| `notifications` | Push/SMS/WhatsApp queue | userId, channel, status |

Migration path: create organization per existing seller, membership
for owner + livreurs, rename `sellerId` → `organizationId` with a
compatibility alias, backfill, then drop old field. Cheap now
(few tenants), painful later — schedule at Phase 1/2 boundary.

### Financial ledger design (build before settlement)

- Every money fact = one immutable entry: `cash_collected`,
  `commission_earned`, `delivery_fee`, `return_fee`, `cod_fee`,
  `cash_handed_over`, `settlement_paid`, `correction`.
- Entries reference order, from-party, to-party, amount (integer
  centimes internally to avoid float errors — migrate money fields
  gradually), actor, timestamp, idempotency key.
- Balances are **derived** (sum of entries), cached for display,
  always recomputable. Corrections are new entries, never edits.
- Double-entry-lite: each entry has debit party and credit party;
  system-wide sum must be zero — a testable invariant.
- Settlement = a statement over entries in a period, confirmed by
  both sides. Dispute = correction entry linked to the original.

### MongoDB vs PostgreSQL — honest evaluation

Stay on MongoDB now: it works, team knows it, document model fits
orders/events, Atlas gives replica-set transactions when needed.
Consider PostgreSQL **only if** triggers appear: complex financial
reporting joins across many tenants, strict relational integrity
demands from an accountant/auditor, or analytics SQL needs.
Even then, migrate the **ledger/finance module first**, not everything.
A full DB migration before product validation is Not Recommended.

## 2. API architecture

- **Versioning**: move to `/api/v1/...` before mobile ships; keep
  `/api` as alias during transition. Mobile apps in the wild cannot
  be force-updated quickly — versioning is mandatory then.
- **Idempotency**: client sends `Idempotency-Key` (UUID) on writes;
  server stores key + result. Offline queue retries become safe.
  Status machine already blocks duplicate transitions; keys protect
  creation/payment-like writes.
- **Pagination**: cursor-based (`?cursor=&limit=`) on orders/products/
  ledger; remove 500/2000 caps.
- **Auth**: short-lived access JWT (15–60 min) + rotating refresh
  token per device; revoke on logout/password change/lost phone.
  Web can move to httpOnly cookie later; mobile uses secure storage.
- **Offline sync protocol** (livreur): client queues operations
  (scan status, attempt, cash) with client UUID + device timestamp;
  server applies in order, atomic claim decides conflicts, returns
  per-operation result (applied / duplicate / conflict + current
  state). Server time wins for money timestamps.
- **Webhooks** (Phase 5): order status changed → seller systems;
  signed payloads, retry with backoff, delivery log.
- **File upload**: proof-of-delivery photo/signature to object
  storage (S3-compatible), signed URLs, size/type limits, virus scan
  later. Never store images in Mongo.
- **Background jobs**: relance reminders, stuck-parcel alerts,
  settlement generation, notification sending. Start with a simple
  in-process scheduler; move to a queue (e.g. BullMQ + Redis) when
  multi-instance.
- **Rate limiting**: Redis-backed when >1 instance.

## 3. Multi-platform architecture

| Platform | Recommendation | Why |
|---|---|---|
| Web | **Keep React + Vite SPA** | App behind login; no SEO/SSR need. Next.js adds server complexity for zero user benefit now. A separate marketing site can be static/Next later |
| Mobile | **Expo (React Native), Android first** | One codebase, OTA updates, camera/barcode, offline storage; iOS later from same code. Native Kotlin/Swift = two teams we don't have |
| Desktop | **Tauri, only if proven** | Small binary, uses web frontend, good printing/USB access. Electron = heavy (~150 MB), more RAM; avoid unless Tauri blocks |
| Backend | **Keep Express** (modularize routes by domain) | Bottleneck is product validation, not framework. NestJS migration = rewrite risk, no user value |

### Shared code (monorepo proposal, Phase 3)

```text
wassel/
  apps/web        React/Vite (current frontend)
  apps/mobile     Expo livreur app
  apps/desktop    Tauri shell (Phase 4, conditional)
  packages/domain statuses, cash, risk, phone, money (TypeScript)
  packages/api-client  typed client for /api/v1
  backend/        Express API (current)
```

Convert `domain.js` to TypeScript in `packages/domain` when mobile
starts — rules written once, tested once, used everywhere.
Server remains source of truth; client copies are for UX only
(e.g. showing allowed next statuses), never for money decisions.
UI components do **not** share well web↔mobile; share logic, not screens.

## 4. Infrastructure evolution

| Stage | Setup |
|---|---|
| Phase 1 deploy | One VPS or PaaS, HTTPS (camera needs it), Mongo Atlas (auth + backups), domain, error logging, uptime check |
| Phase 2–3 | Separate API + static web, object storage, Redis (rate limit/jobs), staging environment, CI running tests on every push |
| Phase 5 | Multi-instance API behind load balancer, queue workers, metrics/alerts, backup restore drills, status page |

Non-negotiables from day one of deployment: HTTPS, strong secrets,
automated DB backups, `npm audit` in CI, no demo seed in production,
Law 09-08 basics (privacy notice, retention, access control).

## 5. What NOT to do

- No microservices, no Kubernetes, no GraphQL rewrite, no Next.js
  migration, no database migration — until a measured problem exists.
- No holding client money / wallet without legal review.
- No public tracking without unguessable token + minimal data.
