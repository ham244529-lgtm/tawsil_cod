# Wassel COD — Master Product Strategy & Roadmap

Date: 17 December 2026. Status: strategy only. No expansion feature is
implemented by these documents.

## What Wassel COD is today

A working web application for one seller and his own livreurs:
React/Vite frontend, Express + MongoDB backend, JWT auth, roles
`vendeur` / `livreur`, product barcodes (`PRD-…`), parcel tickets
(`WSL-…`), confirmation queue, anti-fake-order risk score, manual
carrier/AWB, cash report, real-profit stats, CSV import/export.
25/25 tests pass (unit + API integration on a real MongoDB).
It is **not deployed** yet, and no real seller has used it yet.

## What it must become (vision)

An all-in-one COD platform for Morocco connecting four sides:

1. **E-commerce sellers** (vendeurs)
2. **Delivery companies** (sociétés de livraison)
3. **Independent delivery workers** (livreurs)
4. **Platform administrators** (Wassel team)

One backend, one database, one auth system, one set of business rules,
serving Web + Android/iOS + Windows.

## Executive summary — the strategy in 10 lines

1. The current code is a good foundation. **Do not rewrite it.**
2. The biggest gap is not technology. It is **validation**: no real
   seller, company, or livreur has used the product yet.
3. **MVP = seller + own livreur, on the web, deployed**, used daily by
   5–10 real sellers. Nothing else is MVP.
4. Build the **financial ledger before any settlement feature**. Money
   records must be exact before money moves.
5. **Never hold client money** without legal review. First, Wassel
   records and reconciles money. It does not touch it.
6. Delivery-company module (Phase 2) starts only after at least one
   real company says "yes, we will pilot this".
7. Mobile app (Phase 3) is **livreur-first, Android-first, offline-first**
   with Expo. Sellers stay on the web longer.
8. Windows desktop (Phase 4) is **conditional**: build it only if
   warehouse printing / USB scanners / offline work prove painful on web.
   If built: Tauri, not Electron.
9. Keep React/Vite (no Next.js), keep Express/MongoDB until clear
   migration triggers appear (see `06-architecture.md`).
10. SaaS billing (Phase 5) comes after people depend on the product,
    not before. Charge sellers first; livreurs stay free.

## Documents in this folder

| File | Content |
|---|---|
| `01-gap-analysis.md` | Existing product vs vision: reusable parts, limits, risks |
| `02-product-vision.md` | Vision, personas, positioning, non-goals |
| `03-roles-permissions.md` | Roles and permissions matrix, tenant rules |
| `04-functional-requirements.md` | Every feature classified: MVP / V2 / Future / Not yet |
| `05-user-journeys-workflows.md` | Journeys + Mermaid workflow diagrams |
| `06-architecture.md` | Database, API, multi-platform, infrastructure |
| `07-roadmap-backlog.md` | Phases 0–5, backlog, effort, risks, testing, MVP |
| `08-business-model.md` | Pricing hypotheses, go-to-market, KPIs |

Classification used everywhere:

- **Essential MVP** — needed for the first real users to work daily.
- **Important V2** — needed to grow after MVP proof.
- **Future** — good idea, later phase.
- **Not recommended yet** — do not build now; reason given.

## Key decisions that need YOUR input

These are product decisions only the owner can make. Recommendations
are given, but the choice is yours.

1. **First target user**: small seller, livreur, or confirmation agent?
   Recommendation: **small seller** (he pays, he feels the pain).
2. **First city/region**: start in **Nador / Oriental** (your network)
   or Casablanca (biggest market, hardest competition)?
   Recommendation: Nador/Oriental first, expand after proof.
3. **Delivery companies**: partner with existing carriers
   (Sendit, Amana, Speedaf, Cathedis, OzonExpress, Ameex) or compete
   with them later? Recommendation: **partner/integrate first**;
   the company module is for small local companies first, not giants.
4. **Money**: will Wassel ever hold/transfer cash between livreur,
   company, and seller? Recommendation: **no** until legal review
   (payment services are regulated; see `08-business-model.md`).
5. **Pricing**: subscription, per-parcel fee, or both?
   Recommendation: seller subscription, free for livreurs,
   per-parcel only for company module later.
6. **Desktop app**: is Windows really needed, or is web + mobile enough?
   Recommendation: decide after Phase 3, with real warehouse feedback.
7. **Jira**: create the WSL project for this backlog, or keep backlog
   in documents? (Never put Wassel tickets in GEO — that is GeoAssist.)
8. **Deployment**: are you ready to pay for hosting + domain + HTTPS
   now? MVP cannot be validated without a public URL.

## The one-sentence roadmap

Deploy → validate with real sellers → add ledger + company module with
a pilot company → livreur mobile app offline → desktop only if proven
→ subscriptions and integrations.
