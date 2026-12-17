# 07 — Roadmap, Backlog, MVP, Risks, Testing

Effort = rough dev-days for one developer (7 h/day), including tests.
Ranges are honest uncertainty, not promises.

## MVP definition

**MVP = the deployed seller web app used daily by 5–10 real Moroccan
COD sellers with their own livreurs.** It includes what exists today
(orders, confirmation queue, risk score, PRD/WSL tickets + scan,
stock, cash report, profit, CSV, WhatsApp templates) plus deployment
(HTTPS, backups), real-printer/camera verification, onboarding help,
and fixes from real use. Success = sellers confirm orders and close
cash in Wassel every day for 4+ weeks, and at least 3 say they would
pay. Company module, mobile app, desktop, and billing are **not MVP**.

## Phases

### Phase 0 — Audit & strategy ✅ (this document set)
Exit: gap analysis + roadmap accepted by owner; decisions in
`00-README.md` answered or explicitly postponed.

### Phase 1 — Stabilize core web + validate (MVP)
Entry: hosting/domain budget approved.
Work: deploy (HTTPS, Atlas, backups, monitoring), verify thermal
print + camera on real devices, split `App.jsx`, pagination,
organizations+memberships migration (seller side), audit log basics,
onboarding (sample data, Darija/French help), recruit 5–10 sellers
(Nador/Oriental first), weekly feedback fixes.
Exit: MVP success criteria above. **If sellers don't stay, stop and
fix the product — do not build Phase 2.**

### Phase 2 — Delivery company operations
Entry: ≥1 real company pilot signed (letter of intent is enough),
ledger designed.
Work: ledger, company org + dispatcher, partnerships + pricing/zones,
intake scan, dispatch, company livreurs + independent livreur accounts,
settlement + disputes, admin console v1 (tenants, audited support).
Exit: pilot company runs daily operations + one full settlement cycle
with ≥3 sellers, disputes resolved from evidence.

### Phase 3 — Mobile livreur app
Entry: livreurs (own + company) ask for it / offline pain measured.
Work: Expo Android app, offline queue + sync, idempotency keys,
refresh tokens/devices, proof of delivery (OTP/photo), push.
Exit: livreurs complete rounds offline; sync conflicts <1% and never
double cash; iOS build submitted if demand exists.

### Phase 4 — Windows desktop (conditional)
Entry: proven warehouse pain (printing/USB/offline) that web cannot fix.
Work: Tauri shell reusing web app + native print/scan helpers.
Exit: warehouse stations run on desktop; else phase skipped forever.

### Phase 5 — SaaS & growth
Entry: retention + willingness to pay proven.
Work: plans/billing (CMI/bank transfer/manual), usage limits,
carrier API integrations by demand, WhatsApp Business API,
webhooks, advanced analytics, marketplace matching, Arabic UI.
Exit: recurring revenue covers infrastructure + support.

## Prioritized backlog (epics)

| # | Epic | Class | Effort (days) | Depends on |
|---|---|---|---|---|
| E1 | Deploy + backups + monitoring + HTTPS | MVP | 2–4 | hosting decision |
| E2 | Real device verification (printer/camera/USB) + fixes | MVP | 2–5 | hardware access |
| E3 | Pagination + App.jsx split + onboarding | MVP | 4–7 | — |
| E4 | Organizations + memberships + permissions | V2 | 6–10 | Phase 1 feedback |
| E5 | Financial ledger + balances | V2 | 6–10 | E4 |
| E6 | Company org, zones, pricing, partnerships | V2 | 8–12 | E4, pilot company |
| E7 | Dispatch + intake + company/independent livreurs | V2 | 8–12 | E6 |
| E8 | Settlement + disputes + admin console | V2 | 8–12 | E5, E7 |
| E9 | API v1 + idempotency + refresh/device sessions | V2 | 4–6 | before mobile |
| E10 | Expo livreur app + offline sync | V2 | 15–25 | E9 |
| E11 | Proof of delivery + push notifications | V2 | 4–7 | E10 |
| E12 | Tauri desktop | FUT | 6–10 | proven need |
| E13 | Billing/plans/limits | FUT | 8–12 | willingness to pay |
| E14 | Carrier APIs (one by one) | FUT | 3–6 each | carrier access |
| E15 | WhatsApp Business API | FUT | 4–8 | Meta approval, budget |
| E16 | Arabic i18n (RTL) | FUT | 5–9 | i18n framework |
| E17 | Marketplace matching | FUT | 10–15 | both sides active |

## Dependencies & technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| No real users validate | Build wrong product | Phase 1 gate; interviews before Phase 2 |
| Companies refuse / big carriers block | Phase 2 stalls | Local small companies first; integrate carriers |
| Cash disputes destroy trust | Churn, reputation | Ledger + two-sided confirmation + evidence |
| Holding money illegally | Legal shutdown | Records-only; legal review before wallet |
| Law 09-08 / CNDP non-compliance | Fines, trust | Privacy by design; professional advice; declaration |
| Offline sync conflicts | Double cash fear | Idempotency + atomic claim (proven pattern) |
| Low-end Android performance | Livreur rejection | Expo, small bundle, test on cheap device |
| Solo developer bandwidth | Slow phases | Sequence strictly; no parallel platforms |
| Mongo scaling/reporting | Slow analytics | Indexes, derived balances cache; Postgres trigger list |
| WhatsApp/Meta policy + cost | Message failures | Templates + `wa.me` fallback always |

## Testing strategy per phase

- **Always**: unit tests for domain rules (money/status), API
  integration on real Mongo, cross-tenant authorization tests for
  every new role, CI on every push (add in Phase 1).
- **Phase 1**: recette scenario (cash 518/40/478) stays green;
  print/camera manual test protocol on real hardware; backup restore drill.
- **Phase 2**: ledger invariants (sum zero, balances recomputable),
  settlement end-to-end, dispute correction flow, company-sees-only-
  assigned-fields tests.
- **Phase 3**: offline queue tests (airplane-mode round), sync
  conflict tests, duplicate-operation tests, low-end device test.
- **Phase 4**: print/scan hardware matrix.
- **Phase 5**: billing webhook tests, plan-limit tests, load test
  before marketing pushes.

Rule kept from current project: **never claim it works without an
executed test or a real-device check.**
