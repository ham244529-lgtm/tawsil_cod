# 02 — Product Vision

## Vision statement

**Wassel COD is the operating system for cash-on-delivery in Morocco.**
From the moment an order arrives on WhatsApp to the moment the cash is
settled, every actor — seller, confirmation agent, delivery company,
livreur, and the Wassel team — works on the same parcel, the same
status, and the same money record. No lost orders. No lost cash.

Tagline already in the product: *« Aucune commande perdue, aucun cash
perdu. »* Keep it.

## Why Morocco, why COD

From our seller research (17 Dec 2026, sources in
`docs/recherche-vendeurs-maroc.md`):

- COD dominates Moroccan e-commerce: about **84% of online buyers**
  pay cash on delivery (ANRT 2024–2025 survey, as reported by
  Moroccan press).
- The seller carries all the risk until cash is collected.
- Refusals/returns commonly reach **20–40%** (field sources; no single
  official rate). Confirmation before shipping is the #1 lever.
- Orders come from WhatsApp, Instagram, Facebook, TikTok — not only
  from websites. Addresses are often vague; landmark (repère) and a
  second phone number matter as much as the address.
- Small sellers work with their own livreur or a local company;
  big carriers (Sendit, Amana, Speedaf, Cathedis, OzonExpress, Ameex)
  serve larger volumes with their own portals.

Wassel wins by serving the **small and mid-size** actors the big
portals ignore, in French/Darija, on low-end Android phones, with
barcode tickets and cash truth.

## Personas

### 1. Yassine — small seller (primary user, pays)
Sells shoes/clothes via Instagram + WhatsApp from Nador. 10–60 orders/day.
Pain: fake orders, refusals, "where is my parcel?", livreur cash at
night, no idea of real profit. Needs: confirmation queue, risk score,
tickets, cash report, profit. Phone-first, some laptop for printing.

### 2. Sara — confirmation agent (seller's team)
Calls clients all day, in Darija. Pain: who to call first, relances,
no-shows. Needs: queue, attempts, script, WhatsApp templates,
productivity stats. Works on desktop/web, headset.

### 3. Omar — delivery company owner / dispatcher
Local company, 5–30 livreurs, several seller clients. Pain: dispatch
by zone, livreur cash reconciliation, seller complaints, pricing per
city. Needs: company dashboard, assignment, zones/pricing, settlement
per seller, performance reports.

### 4. Mehdi — livreur (company or independent)
Motorbike, low-end Android, connectivity gaps. Pain: finding addresses,
client absent, cash responsibility, end-of-day arguments. Needs:
assigned parcels, scan, call/WhatsApp buttons, offline mode, daily
cash summary that protects him too.

### 5. Wassel admin / support
Onboards tenants, resolves disputes, monitors platform health,
manages subscriptions. Needs: admin console with audited access —
never silent access to client data.

### 6. Khadija — end customer (never pays Wassel)
Ordered on WhatsApp, pays cash at the door. Needs: a tracking link,
a call before arrival, clear price, return information (loi 31-08:
7-day withdrawal). Her data is protected by Law 09-08; the barcode
never contains her name/phone/address.

## Value proposition per side

| Side | Promise |
|---|---|
| Seller | Fewer fake orders, more confirmed orders delivered, cash exact every night, real profit visible |
| Company | Dispatch in minutes, livreur cash reconciled, sellers trust your numbers, more seller clients |
| Livreur | Clear parcel list, scan proof, cash record that protects him, works offline |
| Admin | One platform to onboard, support, and bill everyone |
| Customer | Knows when the parcel comes and what to pay |

Network effect (later): sellers find companies, companies find
livreurs, all already on Wassel. This is Phase 5 value — it cannot
be the starting point. Start with one side's daily pain (seller).

## Positioning

- **Vs big carriers' portals** (Sendit, Amana, …): they manage their
  own parcels. Wassel manages the seller's whole operation —
  confirmation, stock, all carriers, own livreur, profit. Integrate
  with carriers (AWB/status sync) before competing with them.
- **Vs confirmation services** (call centers, AI confirmation):
  they confirm; Wassel confirms *and* continues to delivery and cash.
  Partner or absorb the workflow; do not build AI calling early.
- **Vs spreadsheets/WhatsApp chaos**: the real competitor today.
  Win on speed: order in 20 seconds, ticket printed, cash exact.
- **Vs generic e-commerce tools** (Shopify/YouCan/WooCommerce):
  they take the order; Wassel runs COD operations after the order.
  Integrate order import; do not build a storefront.

## Non-goals (explicitly not Wassel)

- Not a marketplace. Wassel does not sell products to customers.
- Not a payment company (until/unless legal review says otherwise).
  No wallet, no holding client money in early phases.
- Not a public blacklist. Client risk data never leaves the seller.
- Not a fleet/GPS tracking company. Light location features only if
  livreurs ask (privacy + battery + cost).
- Not an accounting ERP. Profit and settlement reports yes; full
  bookkeeping/tax no (export to accountant instead).
- Not multi-country at start. Morocco deeply first (Darija, cities,
  carriers, law). Expansion is a Future decision.

## Principles

1. **Cash truth above all.** Every dirham has a record, an owner,
   and a confirmation. If the number is wrong, nothing else matters.
2. **Scan, don't type.** Barcode at every handover: prepared, picked
   up, delivered, refused, returned.
3. **Darija + French, phone-first.** Low-end Android, bad connectivity,
   bright sun, one hand on a motorbike: big buttons, offline queue.
4. **Privacy by design.** Minimum client data per role; barcode = ID
   only; Law 09-08 respected in product, not only in documents.
5. **Validate before building.** No module without a named pilot user.
6. **One backend, one truth.** Web, mobile, desktop are windows;
   business rules live once, server-side + shared domain package.
