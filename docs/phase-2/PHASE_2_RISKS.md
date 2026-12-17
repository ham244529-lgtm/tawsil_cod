# Phase 2 Risks and Decisions

## Risks (likelihood / impact / mitigation)
| Risk | L | I | Mitigation |
|---|---|---|---|
| Building company module with no pilot company | High | High | Phase 1.5 gate + signed pilot company before Slice 2 |
| Cash disputes seller↔company destroy trust | Med | High | Immutable ledger, two-sided confirmation, discrepancy entries, physical count procedure |
| Crossing into money custody (legal) | Low | High | Record/reconcile only; no wallet/transfers; legal review before any change |
| Law 09-08/CNDP: client data shared across orgs | Med | High | Minimization, active-shipment-only access, masking, audit log, lawyer review |
| Big carriers refuse integration / compete | High | Med | Partner positioning; serve small local companies; record-only stays valid |
| Solo developer bandwidth (web+company+mobile later) | High | Med | Slices, no mobile/desktop build in Phase 2, reuse domain/services |
| Tenancy migration breaks Phase 1 isolation | Med | High | Dual-write, membership middleware beside old checks, 35-test regression gate |
| Offline courier conflicts (future mobile) | Med | Med | Idempotency keys + atomic claim designed now |
| Scope creep (marketplace, billing, AI) | High | Med | Explicit out-of-scope list; PO approval per addition |
| Company/seller adoption: fees transparency conflict | Med | Med | Fee snapshot per shipment; agreement recorded at partnership |
| Volume: list caps, single-instance rate limit | Med | Low | Pagination in Slice 6; Redis only when multi-instance proven |

## Decisions requiring product-owner approval
1. Approve Phase 1.5 gate as mandatory before Phase 2 code (recommended).
2. Hosting/domain budget to deploy Phase 1 (blocks everything).
3. First pilot company target: small local company in Nador/Oriental? (recommended)
4. Partnership model: seller invites company, company invites seller, or both (recommended both).
5. Fee model recorded: per-city fee + COD commission % or fixed (decide with pilot company).
6. Client data visibility window for company/courier after closure (recommend mask after 7 days).
7. Pricing: who pays in Phase 2 — seller, company, or both (recommend company subscription, couriers free; validate in pilot).
8. Confirm out-of-scope list, especially no wallet/custody and no carrier API in Phase 2.
9. Jira WSL project vs docs backlog for Phase 2 slices.
10. Legal review budget for Law 09-08/CNDP + partnership terms before commercial launch.

## Honest status reminder
Phase 1 is built and tested (35/35, verified 2026-12-17) but **not deployed
and has no real users**. Phase 2 is a plan. No provider API is connected.
Nothing here is validation evidence.
