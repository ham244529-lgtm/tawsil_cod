# Phase 2 Product Spec — Delivery Company Operations

Classification: **[E]** Essential Phase 2 · **[L]** Later · **[X]** Out of scope.
Money rule everywhere: Wassel records and reconciles only. No wallet, no
custody, no transfers.

## Journeys
1. **Company onboarding:** owner registers company → profile (name, city/zones,
   phone) → invites dispatchers/couriers → sets fees per city + COD commission.
2. **Partnership:** seller invites company (or company invites seller) →
   other side accepts → fee agreement recorded → dispatch enabled.
3. **Dispatch:** seller selects prepared orders → sends to partner company →
   company accepts/rejects each shipment → assigns courier (single or bulk).
4. **Delivery:** courier scans WSL ticket → out for delivery → delivered (cash
   recorded) / refused (reason) / absent (attempt + reschedule).
5. **Cash:** courier reports handover to company → company confirms (mismatch =
   discrepancy) → company reports settlement to seller → seller confirms.
6. **Dispute:** either side flags a shipment/amount → discrepancy entry +
   comment thread → resolution recorded as compensating entry, never an edit.

## Features and acceptance criteria

### Company management
- [E] Register company org + owner account. *Accept:* owner logs in, sees
  company dashboard, zero access to any seller data before partnership.
- [E] Staff: invite dispatcher/courier, deactivate. *Accept:* deactivated user
  token stops working; dispatcher cannot confirm cash handovers.
- [E] Zones + fee table per city, COD commission rule. *Accept:* fee shown to
  seller before dispatch; changing fees never rewrites past shipments.
- [E] Dashboard: shipments today, in transit, delivered/refused, cash
  outstanding per courier, amounts due to sellers. Real DB data only.

### Shipment operations
- [E] Receive shipments from partner sellers (accept/reject with reason).
  *Accept:* rejected shipment returns to seller dispatchable state, event logged.
- [E] Lifecycle mirrors order statuses + `accepted`, `assigned`, `picked_up`.
  No going backwards; duplicate scan = 409, money posts once.
- [E] Assign/reassign courier, bulk assign by city/courier. *Accept:* bulk of
  50 assigns atomically per shipment; failures listed, not silent.
- [E] Delivery attempts with failure reasons (absent, wrong address, refused,
  unreachable) + reschedule date. [L] route ordering/map.
- [E] Returns: refused parcel tracked back to company hub → returned to seller
  → seller confirms receipt → stock restored once (existing rule).

### Courier management
- [E] Company courier accounts; workload (assigned/delivered today);
  outstanding cash per courier; handover report; **courier can never confirm
  own handover** (existing rule extended). [L] independent courier marketplace.

### Finance (on existing immutable ledger)
- [E] Entries gain counterparty org: company fee, commission, courier
  collection, courier→company handover, company→seller settlement recorded,
  discrepancy, correction. Balances derived per partnership.
- [E] Reconciliation views: expected vs collected vs handed over vs settled,
  per seller, per courier, per day (Africa/Casablanca).
- *Accept (money test):* seller dispatches 269 + 249; company delivers both;
  fees 2×20; seller due from ledger = 478; courier outstanding 518 until
  handover confirmed; duplicate delivery scan changes nothing.

### Seller–company collaboration
- [E] Seller dispatch, company acceptance, shared tracking (both see same
  status history), cash reporting, dispute flag + resolution.
- [E] Seller sees only own shipments; company sees only shipments dispatched
  to it. Client phone/address visible to company/courier only while shipment
  is active (data minimization).
- [L] Public client tracking page. [L] Carrier API integrations (Sendit etc.)
  — Phase 2 companies use Wassel directly; external carriers stay record-only.

### Out of scope [X]
Wallet/custody/transfers, payment gateway, SaaS billing, mobile/desktop apps
(prepared, not built), AI routing, marketplace matching.
