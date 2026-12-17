# Wassel COD — Technical Audit (before completion work)

Date: 17 December 2026. Scope: the whole repository as pushed in commit
`4036446` (33 files). Method: every source file read line by line, compared
against `docs/cahier-des-charges.md`, `docs/jira-backlog.md` (46 tickets) and
`docs/recherche-vendeurs-maroc.md`; existing tests executed (8/8 unit tests
pass); no UI claim trusted without tracing it to an API route and a model.

## 1. Architecture as found

```text
frontend/  React 18 + Vite 5, single-page app, mobile-first, French/Darija
  src/App.jsx (853 lines, all views) · Tickets.jsx · Barcode.jsx (JsBarcode
  Code 128) · api.js (fetch + localStorage JWT) · utils.js · styles.css
backend/   Express 4 + Mongoose 8, CommonJS, Node >= 18
  src/app.js        routes mounted under /api, JSON error handler
  src/server.js     dotenv, JWT_SECRET presence check, connect, listen
  src/models/       User, Product, Order (embedded items/events/callAttempts),
                    Settings, CashConfirmation, Counter (atomic sequences)
  src/routes/       auth.js, products.js, orders.js (325 lines), misc.js
                    (scan, cash, settings, stats)
  src/middleware/   JWT verify + role guard + seller scope
  src/utils/        domain.js (pure rules: status machine, cash, profit,
                    risk score, phone, CSV) + http.js (wrap/error handler)
  src/seed.js       demo vendeur/livreur, 5 products, 5 orders
  tests/            node:test unit tests for domain.js only (8 tests)
docker-compose.yml  MongoDB 7 only. No CI, no lint config.
```

Stack verdict: appropriate and coherent for the MVP. No rewrite justified.
The pure `domain.js` layer is the strongest part: money/trust rules are
isolated and unit-tested. The weak part is everything around it: route-level
validation, atomicity, and the fact that **no API/DB integration test had
ever run** (Mongo was unavailable in the build sandbox), so route behaviour
was code-reviewed, not executed.

## 2. What genuinely works (traced end to end)

- Register vendeur → Settings created → JWT issued; login; `/auth/me`.
- Vendeur creates livreur accounts; livreur list scoped to the vendeur.
- Products: auto `PRD-000001` barcode, CRUD, stock ±, low-stock flag,
  reserved/available decoration, delete blocked when used in orders.
- Orders: creation by productId or PRD code, city delivery-fee preset,
  total computed server-side, risk score with reasons, client history.
- Status machine with 400 illegal / 409 duplicate at the *domain* level;
  cash required for `livree`, reason required for `refusee`; event history.
- Stock: reserve at `confirmee` (with availability check), out at
  `preparee`, back at `retour_recue`, release on cancel-from-confirmed.
- Confirmation queue (oldest first, age, >24h alert), call attempts +
  relance scheduling, Darija script + WhatsApp templates in the UI.
- Scan lookup PRD/WSL/EAN, camera via BarcodeDetector with manual fallback.
- Cash report per day/livreur + seller confirmation (unique per day/livreur),
  profit report, stats by status/source, best products, alerts.
- CSV import with active-duplicate skip + report; CSV export download.
- Printable product/parcel tickets; barcode contains only the ID.
- Seed is idempotent, `--force` recreates; demo data is fake.

## 3. Critical defects found

### C1. Multi-seller code collisions (breaks the 2nd seller)
`Product.barcode` and `Order.number` are **globally unique**, but sequences
are **per seller** (`nextSeq(sellerId, …)`). The second seller's first
product (`PRD-000001`) and first order (`WSL-2026-000001`) collide with the
first seller's and fail with 409. Fix: compound unique indexes
`(sellerId, barcode)` and `(sellerId, number)`; scan lookups are already
seller-scoped.

### C2. Status/stock changes are not atomic (duplicate cash/stock race)
`POST /orders/:id/status` does read → check → `applyStock` (saves each
product) → save order. Two concurrent identical requests (double-tap,
double scan, retry) can both pass the check: stock restored/reserved twice,
cash overwritten, events duplicated. A failure mid-`applyStock` leaves
products saved but the order unchanged (partial update). Fix: claim the
transition with a conditional atomic update (`findOneAndUpdate` filtered on
the expected current status), then apply stock with conditional atomic
increments and roll the claim back if a stock guard fails. Standalone
MongoDB has no multi-document transactions without a replica set, so this
claim-then-compensate pattern is the honest equivalent here.

### C3. CSV dedupe is wrong in both directions
Import skips a row if the phone has *any* active order (blocks legitimate
second orders), yet re-importing the same file after those orders are
delivered/cancelled creates duplicates. Invalid rows (bad phone, NaN qty/fee)
are silently coerced. Fix: content fingerprint per imported row with a
unique sparse index `(sellerId, importKey)`, strict per-row validation,
row cap, and formula-injection escaping on export (`=`, `+`, `-`, `@`).

### C4. Cash day boundaries use UTC, not Morocco time
`dayRange` builds UTC midnights; Morocco is UTC+1, so a delivery at 00:30
local counts into the previous day. Also "refused today" actually counts
**all** refused orders ever. Fix: Africa/Casablanca day range, store
`refusedAt`, filter refusals by it.

## 4. Security findings (OWASP-oriented)

| # | Finding | Severity |
|---|---|---|
| S1 | CORS reflects any origin when `CORS_ORIGIN` unset (`origin: true`) | High |
| S2 | No login/register rate limiting (credential stuffing) | High |
| S3 | JWT: secret only checked for presence (weak secret accepted in prod), 7-day expiry, algorithm not pinned, token stays valid after user deletion/role change (payload trusted, no DB check) | High |
| S4 | Search `q` interpolated into `new RegExp(q)` — invalid regex = 500, ReDoS possible | Medium |
| S5 | Weak input validation: object-shaped fields (NoSQL-injection-shaped), negative delivery fee/commission, fractional/huge qty, unvalidated `livreurId` (can assign another seller's livreur), `Object.assign(order.client, …)` mass assignment, settings values unvalidated | Medium |
| S6 | No security headers, `X-Powered-By` on, API responses cacheable | Medium |
| S7 | Error handler leaks Mongoose `ValidationError` messages; `CastError` (bad ObjectId) becomes 500 | Low |
| S8 | Seed prints the demo password and runs in production with default `demo1234` | High if deployed |
| S9 | Livreur can query client history for any phone in the shop and sees full profit stats (product costs, ad spend) | Medium (privacy) |
| S10 | Password minimum 6, no max (bcrypt 72-byte truncation), login timing differs for unknown email | Low |
| S11 | Token in `localStorage` (XSS-exfiltratable) — accepted SPA trade-off, must be documented; no `dangerouslySetInnerHTML` anywhere (good) | Info |
| S12 | docker-compose publishes Mongo on all interfaces without auth | Medium (local dev) |

Good already: bcrypt hashing, seller scoping on every query, role guards,
barcode = ID only, `.env` git-ignored, no secrets in repo, no `init` scripts.

Moroccan Law 09-08 / CNDP: the app stores client name/phone/address
(personal data) with no documented purpose, retention, or access policy;
client history/risk must stay private to the seller (it does), and ticket
printing exposes phone/address on parcels (operationally necessary, should
be documented). → `docs/SECURITY.md`.

## 5. Functional gaps vs requirements/backlog

- Product photo (T08): `photoUrl` in API, no UI field/display.
- Product edit/delete: API exists, no UI.
- Cash per week (T24): not implemented.
- A4 sheet of several tickets (cahier §3.3): single-ticket print only.
- Confirmation queue: "Injoignable" button still shown on already-
  injoignable orders (clicking yields a 409 error to the user).
- No loading state on first load (dashboard flashes zeros); auth submit has
  no busy state; `AssignPanel` state can go stale between orders.
- Orders list hard-capped at 500, export at 2000, no pagination (document).
- Carrier API / WhatsApp Business API / offline queue: out of scope V1,
  correctly absent; manual AWB + `wa.me` links instead.
- Camera scan + thermal printing: code present, physically unverified.

## 6. Testing state as found

- 8 unit tests, all passing, domain layer only.
- **Zero** API, auth, authorization, or DB integration tests executed.
- No lint. Frontend build verified once by the original builder.
- Cash recette tested only as pure function (418/40/378), never via API;
  the user's 269+249=518/40/478 scenario not covered anywhere.

## 7. Prioritized fix list (execution order)

1. C1 compound unique indexes (+ counter upsert race retry).
2. C2 atomic status claim + conditional stock updates + compensation.
3. C3 CSV fingerprint dedupe, strict rows, export formula escaping,
   BOM/semicolon tolerance (French Excel).
4. C4 Casablanca day range + `refusedAt`.
5. S1–S10 hardening: CORS allowlist, rate limit, JWT secret strength +
   algorithm pin + DB-verified auth, regex escape, validation layer,
   headers, error mapping, seed production guard, livreur privacy trims.
6. Integration tests on real Mongo (mongodb-memory-server + supertest):
   auth, cross-seller/livreur authorization, cash 518/40/478 via API,
   concurrent duplicate delivery, return stock exactly once, CSV
   double-import + invalid rows, status machine, second-seller codes.
7. UI completions: loading/busy states, product edit/delete/photo,
   print copies, queue button fix, cash-per-week in stats.
8. Docs: README (env, deployment, HTTPS, checklist), SECURITY.md,
   FINAL-REPORT.md; lightweight `npm run check` syntax gate.
