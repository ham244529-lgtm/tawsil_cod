# 04 — Functional Requirements (classified)

Classes: **MVP** Essential for MVP · **V2** Important for V2 ·
**FUT** Future enhancement · **NO** Not recommended yet.
"MVP" here = the sellable seller product (Phase 1 exit), not the
whole vision. ✅ = already built and tested today.

## A. Seller module

| Feature | Class | Rationale |
|---|---|---|
| Dashboard (today: orders, cash, alerts) ✅ | MVP | Daily starting screen |
| Order management + statuses ✅ | MVP | Core |
| Products, stock, reserved, low-stock ✅ | MVP | Core |
| Barcode tickets PRD/WSL, thermal + A4 print ✅ | MVP | Core differentiator; verify on real printer |
| Confirmation queue, attempts, relances, Darija script ✅ | MVP | #1 pain (research) |
| Risk score (private) ✅ | MVP | Fake orders |
| Cash report + confirmation ✅ | MVP | Cash truth |
| Real profit ✅ | MVP | Sellers don't know if they earn |
| CSV import/export ✅ | MVP | Orders live in Sheets/Shopify exports |
| WhatsApp `wa.me` templates ✅ | MVP | Where clients are |
| Manual carrier + AWB ✅ | MVP | Until carrier APIs |
| Client list (repeat customers, per seller) | V2 | History exists; entity view later |
| Team: confirmation agent + warehouse roles | V2 | Needed when seller hires; org model first |
| Delivery request to partner company | V2 | Phase 2 core |
| Settlement view (company owes me) | V2 | Needs ledger first |
| Order import: Shopify/YouCan/WooCommerce API | V2 | After CSV proves demand per platform |
| WhatsApp Business API (auto messages) | V2 | Cost + Meta approval; templates first |
| Public tracking link for customer | V2 | Reduces "where is my parcel" calls |
| Multi-warehouse stock | FUT | Only for bigger sellers |
| Storefront / checkout | NO | Shopify/YouCan exist; not our fight |
| AI confirmation calls | NO | Cost, trust, Darija quality; revisit Phase 5 |
| Public client blacklist | NO | Law 09-08 + trust; never |

## B. Delivery company module (Phase 2)

| Feature | Class | Rationale |
|---|---|---|
| Company organization + owner/dispatcher roles | V2 | Phase 2 foundation |
| Seller partnership (request/accept/terms) | V2 | The relationship object |
| Zones (cities/quartiers) + pricing tables | V2 | Fees differ by city; return/COD fees |
| Parcel intake (scan seller parcels at hub) | V2 | Handover proof |
| Dispatch: assign to livreurs by zone | V2 | Core company operation |
| Livreur management (company livreurs) | V2 | Core |
| Cash collection + settlement per seller | V2 | Needs ledger (build ledger first) |
| Performance reports (delivery rate, refusal, per livreur/zone) | V2 | Companies sell reliability |
| Route optimization / map sequencing | FUT | Nice; manual zone order first |
| GPS live tracking | FUT | Battery/privacy/cost; status scans first |
| Company public page / marketplace listing | FUT | Phase 5 network effect |
| Competing with national carriers on price | NO | Partner/integrate; serve local companies |

## C. Livreur module

| Feature | Class | Rationale |
|---|---|---|
| Assigned parcels, big buttons, call/WhatsApp ✅ (web) | MVP | Core |
| Barcode scan + manual code ✅ | MVP | Core |
| Cash collected + daily summary ✅ | MVP | Protects livreur too |
| Delivery attempts / reschedule ✅ | MVP | Client absent is daily life |
| Mobile app (Android first, Expo) | V2 | Phase 3; low-end Android reality |
| Offline queue + sync | V2 | Connectivity gaps; needs idempotency design |
| Proof of delivery (photo/signature/OTP code) | V2 | Dispute reduction; OTP cheapest |
| Independent livreur account + earnings | V2 | With company module |
| iOS app | FUT | Android dominates target segment; Expo makes it cheap later |
| Earnings wallet / instant payout | NO | Holding money = regulation; records only |

## D. Platform administration

| Feature | Class | Rationale |
|---|---|---|
| Admin tenant list, suspend/reactivate | V2 | Needed once strangers sign up |
| Audited support access (reason required) | V2 | Trust + Law 09-08 |
| Dispute management (cash/parcel) | V2 | With settlement; evidence from ledger/events |
| Subscription plans + billing | FUT | Phase 5; manual billing first |
| Usage metering / limits | FUT | With plans |
| Platform monitoring (health, errors, jobs) | V2 | Basic from Phase 1 deploy; UI later |
| Marketplace matching (seller↔company↔livreur) | FUT | Phase 5 network effect |

## E. Cross-cutting

| Feature | Class | Rationale |
|---|---|---|
| Organizations + memberships + permissions | V2* | *Start in Phase 1; blocks Phase 2 |
| Financial ledger (immutable entries) | V2* | *Design Phase 1, build before settlement |
| Audit log (who did what) | V2 | Disputes + admin accountability |
| Stock movements (instead of counters) | V2 | Audit + multi-location later |
| API versioning, pagination, idempotency keys | V2 | Before mobile clients exist |
| Refresh tokens + device sessions | V2 | Mobile security |
| Arabic UI (RTL) + i18n framework | V2 | French/Darija first; Arabic widens market |
| Notifications (push/SMS) | V2 | Push with mobile; SMS costed carefully |
| Carrier API integrations (Sendit/Amana/…) | V2 | One by one, by seller demand |
| Online payment (CMI/card) as COD complement | FUT | COD first; card is small share |
| Windows desktop (Tauri) | FUT | Only if warehouse need proven |
| Next.js migration | NO | No SEO/SSR need for the app; keep Vite |
| Microservices | NO | One backend until scale forces it |

## MVP definition (summary; full in doc 07)

Deployed web app for **small Moroccan COD sellers + their own
livreurs**: orders, confirmation, tickets/scan, stock, cash, profit,
CSV — used daily by 5–10 real sellers who would complain if it
disappeared. Everything else is V2 or later.
