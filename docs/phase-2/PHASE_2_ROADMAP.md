# Phase 2 Roadmap

Estimates are dev-day ranges for one developer, labelled estimates, including
tests. Gate: Phase 1.5 exit criteria (PHASE_1_5_VALIDATION.md) + one pilot
delivery company committed before Slice 2 code starts.

| Slice | Content | Depends on | Complexity | Acceptance |
|---|---|---|---|---|
| 0 | Phase 1.5 validation gate | Owner VPS/domain | — | Gate checklist passed |
| 1 | Tenancy foundation: membership-checked authz, orgId dual-write/backfill, audit log, `/api/v1`, idempotency keys | 0 | L (6–10d) | Phase 1 suite green; cross-org access denied by default in tests |
| 2 | Company org: registration, profile, staff invites, zones/fees, dashboard shell | 1 | M (4–6d) | Company owner + dispatcher + courier accounts; RBAC tests pass |
| 3 | Partnership + dispatch: invite/accept, Shipment entity, seller dispatch, company accept/reject, shared tracking | 2 | L (6–9d) | Seller→company shipment visible to both, invisible to others |
| 4 | Company operations: assign/bulk/reassign, courier workload, attempts/failure reasons, returns to seller | 3 | L (6–9d) | Bulk assign 50; refused→returned→stock restored once |
| 5 | Company finance: ledger counterparty, fees, courier handover, seller/company reconciliation, disputes | 3 | L (6–9d) | Money test 269+249=518, fees 40, seller due 478 from ledger |
| 6 | Hardening: pagination, App.jsx split, company UI polish, AR labels, load sanity | 4,5 | M (4–6d) | No list caps hit in pilot volume; audit log reviewed |

Total estimate: **32–49 dev-days** after the gate. Each slice ships usable
value and keeps the full test suite green; no big-bang merge.

## Priorities if time is short
Slices 1→3→5 are the spine (tenancy, exchange, money). Slice 4 bulk features
can start manual (single assign) and grow. Slice 6 polish never blocks pilot.

## Explicitly out of scope
Wallet/custody/transfers, payment gateway, SaaS billing/subscriptions,
mobile app, Windows desktop app, carrier API integrations, independent
courier marketplace, AI routing, public tracking page, platform admin console
(beyond manual DB/support process).

## Pilot-company requirement
One real Moroccan delivery company (small/local first) using Slices 2–5 with
at least 2 partner sellers for 4 weeks before Phase 3 (mobile) starts.
Success: shipments/day through Wassel, reconciliation matches physical cash,
company would pay. Recorded evidence only.
