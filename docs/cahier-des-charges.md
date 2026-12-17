# Wassel COD — Cahier des charges / Full Plan

**App to help people who work in COD (Cash on Delivery / paiement à la livraison) in Morocco**
Version 1.0 — 17 December 2026 — MVP plan for one developer

---

## 1. Vision

Small COD sellers and livreurs in Morocco work with WhatsApp, paper, and memory.
Orders get mixed up, clients refuse at the door, returns are lost, and at the end
of the day nobody is sure how much cash was collected.

**Wassel COD** gives them one simple tool:

> Create the order → print its barcode ticket → scan it at every step →
> collect the cash → close the day with a clear report.

One sentence for users: **"No lost order, no lost cash."**

## 2. Who is it for?

| User | Their daily problem | What the app gives them |
|---|---|---|
| **Vendeur / Seller** (Instagram, Facebook, WhatsApp shop) | Fake orders, refusals, no stock control, cash arrives late or wrong | Orders, product barcodes, stock, cash report per livreur |
| **Livreur / Delivery person** | Unclear addresses, clients don't answer, end-of-day cash confusion | Today's deliveries, call/WhatsApp in 1 tap, scan to deliver, my commission |
| **Agent de confirmation** (V2) | Calling clients one by one from a notebook | Call list, script, confirmed / refused / no-answer buttons |
| **Client final** | "Where is my order?" | WhatsApp message with status (no account needed in V1) |

**First target for the MVP: the small seller + his livreur(s).** One account
type with two roles is enough to start.

## 3. The barcode decision: BOTH products AND commandes

Yes — both, but they are two different tickets with two different jobs.
This is the heart of the app.

### 3.1 Product ticket (étiquette produit)

One barcode per product (per variant: size, colour).

```text
┌──────────────────────────────┐
│  Chaussures Running — 42     │
│  Noir                        │
│  ||||| || ||||| | |||| ||    │  ← Code 128 barcode
│  PRD-000128                  │
│  Prix: 249 MAD   Stock: 14   │
└──────────────────────────────┘
```

Used to:
- add stock when products arrive (scan = +1, or type quantity)
- prepare an order fast (scan the product instead of searching by name)
- check stock in 2 seconds (scan → stock, price, photo)
- avoid sending the wrong size/colour

Format: internal code `PRD-000128`, **Code 128**. If the product already has
an official EAN-13 barcode from the factory, the app can also save and scan
that code — no need to reprint.

### 3.2 Order ticket (ticket de commande / bordereau)

One barcode per order. This is the ticket stuck on the parcel.

```text
┌────────────────────────────────────┐
│ WASSEL COD            17/12/2026   │
│ Commande: WSL-2026-000123          │
│ Client: Yassine B.                 │
│ Tél: 06 XX XX XX XX                │
│ Ville: Nador — Quartier ...        │
│ Produit: Chaussures Running 42 x1  │
│                                    │
│   ||||| || ||||| | |||| || |||     │  ← Code 128 barcode
│        WSL-2026-000123             │
│                                    │
│   À PAYER À LA LIVRAISON: 249 MAD  │
│   Livraison: 20 MAD   Total: 269   │
└────────────────────────────────────┘
```

Used to follow the parcel at every step by scanning:

| Scan moment | Who scans | New status |
|---|---|---|
| Parcel prepared | Seller | `Préparée` |
| Livreur takes the parcel | Livreur | `En livraison` |
| Client pays and takes it | Livreur | `Livrée` + cash recorded |
| Client refuses at the door | Livreur | `Refusée` |
| Parcel comes back to seller | Seller | `Retour reçue` → stock +1 |

**Golden rule: the barcode contains ONLY the order number** (`WSL-2026-000123`),
never the client's name, phone, or address. The app finds the details after
login. A lost ticket leaks nothing.

### 3.3 Print formats (V1)

- **Order ticket:** thermal label 100 × 150 mm (standard parcel label),
  also printable on A4 (4 tickets per page) for sellers without a thermal printer
- **Product ticket:** small label 40 × 30 mm, also A4 sheet of labels
- **No printer?** The ticket can be shown on the phone screen and scanned
  from the screen, or the code typed by hand. Manual entry is always possible.

### 3.4 Scanning (V1)

- Scan with the **phone camera** in the browser (no special scanner to buy)
- A USB/Bluetooth barcode scanner also works: it types the code like a keyboard
- **Duplicate protection:** scanning the same ticket twice for the same step
  shows "Déjà scannée à 14:32" — it never creates a double cash entry
- Wrong ticket (product instead of order, or another seller's order):
  clear error message, nothing changes

## 4. Order life cycle (statuts)

```text
Nouvelle → Confirmée → Préparée → En livraison → Livrée
    │           │                                  │
    └→ Annulée  └→ Injoignable        Refusée ─────┴→ Retour reçue
```

Rules:
- No going backwards (a `Livrée` order cannot become `En livraison` again)
- `Livrée` requires the cash amount received (default = total, editable
  if the client paid less — the difference is recorded, never hidden)
- `Refusée` requires a reason: *prix / pas intéressé / fausse commande /
  client absent / autre*
- Every status change records **who + when** (the scan history of the ticket)

## 5. Cash — the end-of-day report

This is why livreurs will love the app. At any moment:

```text
Aujourd'hui — Livreur Karim
Livrées:        12 commandes
Cash collecté:  3 480 MAD
Ma commission:    240 MAD   (20 MAD × 12, configurable)
À remettre au vendeur: 3 240 MAD
Refusées: 2   Retours à rapporter: 2
```

Formula, always visible, never magic:

```text
À remettre = Cash collecté − Commission du livreur
```

The seller sees the same numbers per livreur and confirms "Cash reçu"
with one tap. Disagreement = both see the same list of scanned tickets.

## 6. MVP features (Version 1 — build only this)

### Must have
1. **Account + roles:** seller, livreur (JWT login, like GeoAssist)
2. **Products:** name, photo, price, variants, stock, auto barcode `PRD-…`,
   print product tickets, scan to find / add stock
3. **Orders:** client name, phone, city, address, products (by scan or search),
   delivery fee, total to collect; auto order number `WSL-AAAA-000000`
4. **Order ticket:** print (thermal + A4), reprint, show on screen
5. **Scan screen:** one big scan button; the app understands product vs
   order ticket and proposes the right action
6. **Delivery list for the livreur:** today's orders by city/zone,
   1-tap call, 1-tap WhatsApp with ready message (Darija/French)
7. **Cash dashboard + end-of-day report** (Section 5), shareable on WhatsApp
8. **Client history (private):** for this seller only — this phone number
   delivered X times, refused Y times. **No public blacklist.**
9. **Statistics:** orders per day, delivery rate %, refusal rate %,
   best products, cash per week

### Not in V1 (write it down, build later)
- Confirmation-agent call centre module → V2
- Online payment, card payment → later (COD first, that's the point)
- Integration with delivery companies (Amana, etc.) → V2, after validation
- Public tracking page for clients → V2 (WhatsApp message is enough)
- Multi-warehouse, accounting, invoices → later
- Native mobile app → V1 is a mobile-friendly web app (PWA if possible)

## 7. Screens

**Seller:** Dashboard · Commandes (list + filters by status) · Nouvelle
commande · Produits + stock · Scanner · Imprimer tickets · Cash / rapports ·
Livreurs · Statistiques

**Livreur (phone first, big buttons):** Mes livraisons du jour · Scanner ·
Détail commande (Appeler / WhatsApp / Livrée / Refusée) · Mon cash du jour

Design rule: the livreur uses the phone **outside, in the sun, with one
hand**. Big buttons, high contrast, French + Darija words he already uses.

## 8. Data model (MongoDB, same stack as GeoAssist)

```text
User      { name, phone, email, passwordHash, role: seller|livreur,
            sellerId (for livreur), commissionPerDelivery }
Product   { sellerId, name, variant, price, stock, barcode: "PRD-000128",
            ean (optional), photoUrl }
Order     { sellerId, livreurId, number: "WSL-2026-000123",
            client: { name, phone, city, address },
            items: [{ productId, qty, price }],
            deliveryFee, totalToCollect, status, refusalReason,
            cashReceived, createdAt, deliveredAt }
ScanEvent { orderId, userId, action, at }        // ticket history
CashDay   { livreurId, date, collected, commission, toReturn,
            confirmedBySeller: boolean }
```

Indexes: unique `Product.barcode`, unique `Order.number`,
`Order.client.phone` (for client history), `Order.status + livreurId`.

## 9. API (Express, REST, JWT)

```text
POST /auth/register            POST /auth/login
GET/POST /products             PATCH /products/:id
POST /products/scan            { code } → product + actions
GET/POST /orders               GET /orders?status=&livreurId=&date=
POST /orders/scan              { code, action } → status change + history
POST /orders/:id/print-ticket  → ticket data (front prints)
PATCH /orders/:id/status       { status, cashReceived?, refusalReason? }
GET  /cash/today?livreurId=    POST /cash/confirm
GET  /stats/summary
```

Errors, same discipline as GeoAssist: `400` impossible status change,
`403` not your order / wrong role, `404` code not found,
`409` ticket already scanned for this step.

## 10. Tech choices

| Need | Choice | Why |
|---|---|---|
| Front | React + Vite (mobile-first) | Already known from GeoAssist |
| Back | Express + MongoDB | Already known, fast to build |
| Auth | JWT + bcrypt, roles | Same as GeoAssist US01 |
| Generate barcodes | JsBarcode (Code 128) in the browser | Free, prints clean |
| Scan barcodes | Phone camera library (ZXing / html5-qrcode) | No hardware to buy |
| Print tickets | Browser print CSS (`@media print`, exact mm sizes) | Works with thermal + A4 |
| WhatsApp | `wa.me` links with pre-written message | Free, no API approval needed |
| Tests | Mocha + Sinon (backend) | Same as GeoAssist |

## 11. Security & privacy

- Barcode = only an ID number, no personal data inside
- A livreur sees only orders assigned to him; a seller only his own data
- Client phone history stays private inside one seller's account
- Passwords hashed (bcrypt), secrets in `.env`, never committed
- Cash amounts: every change is in the scan history — who, when, how much

## 12. User stories (MVP)

1. As a seller, I create a product and print its barcode tickets,
   so my stock is organised.
2. As a seller, I scan a product to add stock when a delivery arrives.
3. As a seller, I create an order by scanning products, so I make no
   typing mistakes.
4. As a seller, I print the order ticket and stick it on the parcel.
5. As a livreur, I scan the tickets I take, so the seller knows
   exactly what I have.
6. As a livreur, I call or WhatsApp the client in one tap.
7. As a livreur, I scan the ticket at the door and confirm the cash,
   so my day total is always right.
8. As a livreur, I mark a refusal with a reason in 2 taps.
9. As a seller, I scan returned parcels and the stock goes back up.
10. As a seller, I see cash to receive from each livreur and confirm it.
11. As a seller, I see my delivery rate and refusal rate this week.
12. As a seller, before confirming an order, I see if this phone number
    refused before (in my shop only).

## 13. Acceptance test (recette) — the demo scenario

Seed data: 1 seller, 1 livreur, 5 products, 3 orders.

1. Create product "Chaussures Running 42" → barcode `PRD-000001` → print ticket
2. Scan it → stock +10
3. Create 3 orders by scanning products → tickets `WSL-…-000001/2/3` → print
4. Livreur scans the 3 tickets → all `En livraison`
5. Order 1 delivered, cash 269 MAD · Order 2 delivered, cash 149 MAD ·
   Order 3 refused, reason "fausse commande"
6. Scan order 1 again → app says "Déjà livrée", cash does **not** double
7. End of day: collected **418 MAD**, commission 2 × 20 = **40 MAD**,
   to return **378 MAD**, 1 return to bring back
8. Seller scans the returned parcel → stock +1, seller confirms cash received

If this scenario works on a real phone with a real printed ticket,
the MVP is done.

## 14. Plan & estimate (one developer, 7 h/day)

| Phase | Work | Days |
|---|---|---|
| 0. Validation | Talk to 5 COD people, show this plan, note their #1 problem | 2 |
| 1. Base | Project, auth, roles, products + product barcode + print | 3 |
| 2. Orders | Create order, order ticket print (thermal + A4) | 3 |
| 3. Scan & delivery | Camera scan, status flow, livreur screens, call/WhatsApp | 4 |
| 4. Cash & stats | End-of-day report, seller confirmation, statistics | 2 |
| 5. Tests & demo | Recette scenario, seed, README, demo with printed tickets | 1 |
| **Total MVP** | | **15 working days ≈ 105 h** |

A **5-day mini-prototype** is also possible: products + orders + ticket
print + scan-to-deliver + cash total, one role only. Good for showing
people and getting feedback before the full MVP.

## 15. Money hypothesis (to test, not a promise)

- Free for livreurs (they bring the sellers)
- Seller: free up to 30 orders/month, then ~49–99 MAD/month
- The real test: will 5 sellers pay after 1 month of real use?

## 16. Risks & open questions

- **Printers:** do small sellers have thermal printers, or only A4 / phone?
  → V1 supports all three; ask during validation.
- **Internet on the road:** livreur may lose connection.
  → V1: clear error + retry; offline queue is V2.
- **Camera scan quality** on cheap phones, in sunlight.
  → Big barcode on ticket + manual code entry always available.
- **Trust:** cash numbers must be perfect, or nobody uses it twice.
  → Duplicate-scan protection + full history from day one.
- Who exactly is the first user: seller, livreur, or confirmation agent?
  → Decide after the 5 validation conversations.

## 17. Next step

1. Validate with 5 people (Phase 0) — or build the 5-day mini-prototype
   to show them something real.
2. Then turn this plan into a Jira backlog (Epics: Produits & codes-barres,
   Commandes & tickets, Livraison & scan, Cash, Statistiques),
   the same way as GeoAssist.
