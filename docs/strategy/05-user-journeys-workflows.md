# 05 — User Journeys & Workflows

Diagrams are Mermaid (rendered by GitHub). Statuses keep the current
French domain names: `nouvelle → confirmee → preparee → en_livraison
→ livree / refusee → retour_recue`, plus `annulee`, `injoignable`.

## Journey 1 — Seller's day (MVP, exists today)

1. Morning: open dashboard — new orders, >24h unconfirmed, stuck parcels.
2. Confirmation agent calls from the queue (Darija script), marks
   confirmed / relance / injoignable. Risk badge warns before shipping.
3. Warehouse prepares confirmed orders, prints `WSL-…` tickets, scans
   `preparee`. Stock leaves.
4. Livreur scans pickup (`en_livraison`), delivers, collects cash,
   scans `livree` with amount; or `refusee` with reason.
5. Evening: cash report — collected − commission = to return.
   Seller confirms. Refused parcels scanned back (`retour_recue`),
   stock restored once.

## Journey 2 — Livreur's round (mobile, Phase 3)

Login → today's parcels grouped by quartier → scan each at pickup →
navigate/call/WhatsApp → deliver (cash + OTP/photo proof) or absent
(reschedule) or refused (reason) → offline actions queue and sync →
evening summary: parcels, cash to hand over, commission earned.

## Journey 3 — Company dispatcher (Phase 2)

Seller sends delivery request → company accepts parcels at hub by scan
→ dispatcher assigns by zone to livreurs → livreurs deliver → company
collects cash → settlement generated per seller → both confirm →
disputes opened from the settlement line if numbers disagree.

## Journey 4 — Platform admin

Onboard tenant → verify company/seller identity basics → monitor
health/usage → support with audited read-only access → decide disputes
from ledger + event evidence → manage plans (Phase 5).

## Workflow: order lifecycle

```mermaid
stateDiagram-v2
  [*] --> nouvelle: order created / CSV import
  nouvelle --> confirmee: client confirms (call/WhatsApp)
  nouvelle --> injoignable: no answer x4
  nouvelle --> annulee
  injoignable --> confirmee: client reached later
  injoignable --> annulee
  confirmee --> preparee: packed + ticket printed (stock out)
  confirmee --> annulee: stock released
  preparee --> en_livraison: livreur/company scan pickup
  en_livraison --> livree: cash collected (ledger entry)
  en_livraison --> refusee: reason required
  refusee --> retour_recue: parcel back (stock restored once)
  livree --> [*]
  retour_recue --> [*]
  annulee --> [*]
```

Rule: no going backwards. Same status again = 409 (duplicate scan).
Every transition is an atomic claim + audit event.

## Workflow: confirmation

```mermaid
flowchart TD
  A[New order] --> B{Risk score}
  B -->|high| C[Call first, verify address + amount]
  B -->|normal| D[Queue oldest first]
  C --> E{Client answers?}
  D --> E
  E -->|yes, confirms| F[confirmee - stock reserved]
  E -->|yes, refuses| G[annulee with reason]
  E -->|no answer| H[attempt +1, relance scheduled]
  H --> I{4 attempts?}
  I -->|no| D
  I -->|yes| J[injoignable - WhatsApp template sent]
  J -->|client replies| F
```

## Workflow: seller ↔ company partnership (Phase 2)

```mermaid
sequenceDiagram
  participant S as Seller
  participant W as Wassel
  participant C as Company
  S->>W: partnership request (cities, volume)
  W->>C: notify
  C->>W: accept + pricing table (zone fees, return fee, COD %)
  W->>S: terms shown
  S->>W: accept terms
  Note over S,C: Partnership active. Seller can send delivery requests.
  S->>W: delivery request (prepared parcels)
  W->>C: parcels appear in company intake
  C->>W: scan intake (handover proof)
```

## Workflow: dispatch & delivery attempt

```mermaid
flowchart TD
  A[Parcels at hub / prepared] --> B[Dispatcher assigns by zone]
  B --> C[Livreur scans pickup]
  C --> D{Client reached?}
  D -->|delivered + cash| E[livree + ledger: livreur owes amount]
  D -->|absent| F[attempt +1, reschedule date]
  F --> G{attempts < max?}
  G -->|yes| C
  G -->|no| H[return to seller/company]
  D -->|refused| I[refusee + reason]
  I --> H
  H --> J[retour_recue scan - stock restored once]
```

## Workflow: cash settlement with ledger (Phase 2)

```mermaid
sequenceDiagram
  participant L as Livreur
  participant W as Wassel Ledger
  participant C as Company
  participant S as Seller
  L->>W: scan livree, cash 269 MAD
  W->>W: entry: livreur owes company 269 (immutable)
  L->>C: hands cash at hub
  C->>W: confirm receipt 269
  W->>W: entry: livreur settled; company owes seller 269 - fees
  W->>S: settlement period ready (list of parcels + fees)
  S->>W: confirm or dispute a line
  C->>S: bank transfer / cash (outside Wassel)
  S->>W: confirm received
  W->>W: settlement closed, audit complete
```

Key: Wassel **records** money movement; money itself moves outside
(cash, bank transfer) until legal review allows more.

## Workflow: dispute

```mermaid
flowchart TD
  A[Dispute opened: cash mismatch / lost / damaged] --> B[Evidence pack auto-built: events, scans, ledger, photos]
  B --> C{Other side accepts?}
  C -->|yes| D[Correction entry in ledger - never edit history]
  C -->|no| E[Platform admin decides from evidence]
  E --> D
  D --> F[Settlement adjusted, both notified]
```

## Journey notes (Moroccan realities)

- Call before arrival is normal; WhatsApp voice notes are normal.
  Templates must support Darija text, not only formal French.
- Address = city + quartier + landmark + phone. Maps pins optional.
- Cash amounts are round dirhams; change (monnaie) is a real friction —
  show exact amount to collect big on the livreur screen.
- Friday midday and Ramadan hours change delivery windows;
  reschedule must be one tap.
- Thermal printer 100×150 and USB scanner in warehouses; A4 fallback
  at home. Print must work from web today, desktop only if proven.
