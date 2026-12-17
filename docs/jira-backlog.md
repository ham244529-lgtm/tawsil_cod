# Wassel COD — Jira Backlog

Ready to create in a **new** Jira project (suggested key: **WSL**). Do not put these tickets in GEO — GEO is GeoAssist.

**Total: 6 Epics + 14 User Stories + 26 Tasks = 46 tickets.**
**Tasks: 112 h = 16 working days at 7 h/day** (Sprint 1: 35 h, Sprint 2: 35 h, Sprint 3: 35 h, Day 16 finition: 7 h).
Note: +1 day vs the first plan (15 days) — product ticket print/scan and mandatory tests were under-estimated. Story points are relative size; task hours are the reference budget, same method as GeoAssist.

## Epics

- **E1 — Validation et conception**: Talk to real COD users before coding; decide first target: vendeur, livreur or confirmation agent.
- **E2 — Authentification et rôles**: Seller and livreur accounts, JWT, role and ownership protection.
- **E3 — Produits et codes-barres**: Products, stock, PRD barcode tickets, print and scan.
- **E4 — Commandes et tickets**: Orders, WSL order ticket, print, client history.
- **E5 — Livraison et scan**: Scan at every step, livreur delivery list, delivered/refused/return.
- **E6 — Cash, statistiques et finition**: End-of-day cash, statistics, tests, seed, recette, README.

## User Stories

- **US01** [E1] (3 pts, Highest) — As a founder, I interview 5 COD people so I build the right first version
- **US02** [E2] (3 pts, Highest) — As a seller or livreur, I log in with my role so I only see my own data
- **US03** [E3] (3 pts, Highest) — As a seller, I create a product and print its barcode ticket so my stock is organised
- **US04** [E3] (2 pts, High) — As a seller, I scan a product to add stock or check it in 2 seconds
- **US05** [E4] (5 pts, Highest) — As a seller, I create an order by scanning or searching products without typing mistakes
- **US06** [E4] (3 pts, Highest) — As a seller, I print the order ticket and stick it on the parcel
- **US07** [E5] (3 pts, Highest) — As a livreur, I scan the parcels I take so the seller knows exactly what I have
- **US08** [E5] (1 pts, High) — As a livreur, I call or WhatsApp the client in one tap
- **US09** [E5] (5 pts, Highest) — As a livreur, I scan the ticket at the door and confirm the cash received
- **US10** [E5] (2 pts, High) — As a livreur, I mark a refusal with a reason in 2 taps
- **US11** [E5] (2 pts, High) — As a seller, I scan a returned parcel and the stock goes back up
- **US12** [E6] (5 pts, Highest) — As a livreur and seller, we see the same end-of-day cash and confirm it
- **US13** [E6] (2 pts, Medium) — As a seller, I see delivery rate, refusal rate and best products
- **US14** [E4] (2 pts, Medium) — As a seller, I see if this phone number refused before in my shop only

## Tasks by sprint


### Sprint 1 — 35 h

- **T01** [E1 / US01] **Interview guide + find 5 COD people to talk to** — 3 h — Highest — depends: -
  - Done when: Guide with 8 questions ready; 5 people identified (vendeurs/livreurs)
- **T02** [E1 / US01] **Conduct 5 interviews and write notes** — 7 h — Highest — depends: T01
  - Done when: 5 interviews done; #1 daily problem noted for each person
- **T03** [E1 / US01] **Synthesis: choose first target user and adjust MVP scope** — 4 h — Highest — depends: T02
  - Done when: Decision written: first user + any scope change in cahier des charges
- **T04** [E2 / US02] **Project setup: repo, front/back structure, .env.example, docker-compose** — 3.5 h — Highest — depends: T03
  - Done when: Front and back start locally; no secret committed
- **T05** [E2 / US02] **Models User + Product, unique barcode index** — 3.5 h — Highest — depends: T04
  - Done when: Models created; duplicate PRD barcode rejected by database
- **T06** [E2 / US02] **Auth API: register/login, JWT, bcrypt, role + ownership middlewares** — 7 h — Highest — depends: T05
  - Done when: 401 without token, 403 wrong role/owner; seller and livreur login work
- **T07** [E3 / US03] **Product CRUD API + auto barcode PRD-000001 generation** — 3.5 h — Highest — depends: T05
  - Done when: Create/edit/list products; barcode auto, unique, never reused
- **T08** [E3 / US03] **Product UI: list, form, photo, price, variant, stock** — 3.5 h — High — depends: T07
  - Done when: Seller creates a product from phone and desktop

### Sprint 2 — 35 h

- **T09** [E3 / US03] **Print product tickets: Code 128, 40x30mm label + A4 sheet** — 3.5 h — Highest — depends: T08
  - Done when: Printed ticket scans correctly with phone camera
- **T10** [E3 / US04] **Scan product: camera + manual code, find product, add stock** — 3.5 h — High — depends: T09
  - Done when: Scan = product found; stock +N saved; unknown code = clear error
- **T11** [E4 / US05] **Order model: number WSL-AAAA-000000, items, totals, status, indexes** — 3.5 h — Highest — depends: T05
  - Done when: Order number unique and sequential; total = items + delivery fee
- **T12** [E4 / US05] **Order create API: validation client/phone/city, stock check** — 3.5 h — Highest — depends: T11
  - Done when: Invalid phone or empty items = 400; stock decreases on preparation
- **T13** [E4 / US05] **Order create UI: client form + add products by scan or search** — 7 h — Highest — depends: T10,T12
  - Done when: Full order created by scanning products, no name typing
- **T14** [E4 / US05] **Order list UI: filters by status, search by phone/number** — 3.5 h — High — depends: T12
  - Done when: Seller finds any order in under 10 seconds
- **T15** [E4 / US06] **Print order ticket: thermal 100x150mm + A4, reprint, show on screen** — 7 h — Highest — depends: T13
  - Done when: Ticket shows client, city, product, amount to pay, big Code 128; barcode contains only order number
- **T16** [E4 / US14] **Client history by phone: delivered/refused count, private to seller** — 3.5 h — Medium — depends: T12
  - Done when: Warning shown before confirming; other sellers see nothing

### Sprint 3 — 35 h

- **T17** [E5 / US07] **ScanEvent model + order scan API: transitions, 400/403/404/409 duplicate** — 7 h — Highest — depends: T15
  - Done when: Each scan records who/when; same step twice = 409, no double cash
- **T18** [E5 / US07] **Scan screen: phone camera, manual fallback, product vs order routing** — 7 h — Highest — depends: T10,T17
  - Done when: One scan button; app proposes the right action for PRD and WSL codes
- **T19** [E5 / US08] **Livreur delivery list: today, by city/zone, 1-tap call + WhatsApp message** — 3.5 h — High — depends: T14
  - Done when: Livreur sees only his orders; WhatsApp message pre-written in Darija/French
- **T20** [E5 / US09] **Delivered + refused actions: cash received, refusal reason (US09+US10)** — 3.5 h — Highest — depends: T17,T19
  - Done when: Delivered requires cash amount; refused requires reason; no going backwards
- **T21** [E5 / US11] **Return scan: stock +1, ticket history timeline UI** — 3.5 h — High — depends: T20
  - Done when: Returned parcel scanned = stock restored; full scan history visible
- **T22** [E6 / US12] **Cash API: collected, commission, to return, seller confirmation** — 3.5 h — Highest — depends: T20
  - Done when: Formula visible: to return = collected - commission; example 418-40=378 MAD
- **T23** [E6 / US12] **Cash dashboard UI + end-of-day report shareable on WhatsApp** — 3.5 h — Highest — depends: T22
  - Done when: Livreur and seller see identical numbers; report sends in 1 tap
- **T24** [E6 / US13] **Statistics: delivery/refusal rates, best products, cash per week** — 3.5 h — Medium — depends: T22
  - Done when: Rates computed on finished orders only; empty data shows 0, not error

### Day 16 — 7 h

- **T25** [E6 / US12] **Backend tests: auth roles, duplicate scan 409, cash formula, status rules** — 3.5 h — Highest — depends: T17,T22
  - Done when: Mandatory tests pass: duplicate scan never doubles cash
- **T26** [E6 / US12] **Seed demo + recette with printed tickets + README + final demo** — 3.5 h — High — depends: T25
  - Done when: Recette scenario from cahier des charges passes on real phone with printed ticket

## Dependencies that block everything

- T03 (choose first user) blocks coding. T06 (auth) blocks all private screens.
- T09/T10 (product ticket print + scan) block T13 (create order by scan).
- T15 (order ticket) blocks T17 (scan API). T17 blocks T20 (delivered/refused) and T22 (cash).
- T25 tests must cover: duplicate scan = 409 and cash never doubles; cash 418 - 40 = 378 MAD.

## At-risk tickets

- **T15** print sizes on real thermal printers (test early with a real printer if possible).
- **T18** camera scan on cheap phones in sunlight (manual code entry is the fallback).
- **T17/T22** cash correctness — one wrong total and users stop trusting the app.

## Jira creation notes (lessons from GEO)

- If Priority / time estimate fields are not editable in the new project, write `Priorité : …` and `Estimation : X h` at the top of each description, like GEO.
- If a Task's Parent only accepts an Epic, parent tasks to the Epic and name the Story (USxx) in the description, like GEO.
- CSV file `wassel-cod-jira-import.csv` is provided for Jira CSV import; check field mapping (Issue Type, Summary, Description, Priority, Story Points) on a test import first.
