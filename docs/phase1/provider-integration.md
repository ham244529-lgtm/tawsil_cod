# External delivery providers — Phase 1 record-only + future interface

## Phase 1 reality (no fake claims)

**No carrier API is connected.** Sendit, Amana, Speedaf, Cathedis,
OzonExpress, Ameex etc. are not integrated. What Phase 1 does: the seller
records, per order, what the external company gives him —

| Field | Meaning |
|---|---|
| `providerName` | Company name (from settings provider list or free text) |
| `providerService` | Service level (Standard, Express…) |
| `shipmentRef` | Seller-side shipment reference |
| `trackingRef` | Company tracking / AWB number |
| `providerFee` | Fee charged by the company (MAD) |
| `providerStatus` | Last status the company reported (free text) |
| `providerReportedCash` | Cash the company says it collected/will remit |

`carrier`/`awb` remain as legacy mirrors of `providerName`/`trackingRef`.
Settings hold the seller's provider list (name, service, default fee).
CSV import/export carry the provider columns.

Money flow: when such an order is delivered, the ledger records the
provider fee as the commission, so seller-due = cash − provider fee. When
the seller enters `providerReportedCash`, Wassel records a
`settlement_recorded` entry and, if it differs from seller-due, a signed
`discrepancy` entry. Wassel never receives or moves this money.

## Future integration interface (Phase 2+, per provider)

One adapter per provider behind a common interface; the rest of the system
never talks to a carrier directly.

```text
ProviderAdapter {
  name: string
  createShipment(order, credentials) -> { shipmentRef, trackingRef, fee, labelUrl? }
  getStatus(trackingRef, credentials) -> { status, rawStatus, at }
  getReportedCash(trackingRef | period, credentials) -> { amount, currency }
  cancelShipment(trackingRef, credentials) -> { ok }
  parseWebhook(payload, headers, secret) -> normalized event | null
}
```

Requirements before connecting any real provider:

1. **Commercial agreement + API credentials** from the provider, owned by
   the seller or by Wassel (decide per provider; store secrets encrypted,
   never in the repo, per-organization).
2. **Status mapping table** provider status → Wassel status, reviewed with
   real examples; unknown statuses stored raw, never guessed into money
   events.
3. **Idempotent webhooks/polling**: every provider event carries a unique
   key into the same ledger/stock posting path used today, so a duplicated
   webhook cannot double-post cash. Signature verification on webhooks.
4. **Reconciliation first**: provider-reported cash lands as
   `settlement_recorded` + discrepancy exactly like the manual Phase 1
   flow — automation changes the data source, not the money rules.
5. **Sandbox + contract tests** per adapter; a provider outage must degrade
   to the manual record-only flow, never block deliveries.
6. **Data minimization (Law 09-08)**: send the provider only the fields
   needed to deliver (name, phone, city, address, amount); document the
   sharing in the seller's privacy notice.

Until a provider passes all six, the UI must keep saying "enregistrement
seulement" — recording only.
