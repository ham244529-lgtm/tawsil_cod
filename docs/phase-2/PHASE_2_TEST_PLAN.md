# Phase 2 Test Plan

Levels: unit (domain rules), API integration (real MongoDB, existing harness),
critical journey (seller→company→courier→cash). Every test states its
expected outcome; money tests assert ledger entries, not just responses.

## Fixtures
Seller A/B orgs, Company X/Y orgs, partnership A–X active, B–X none;
couriers C1/C2 in X; orders 269 and 249 MAD prepared by A.

## Concrete tests
| # | Test | Expected |
|---|---|---|
| 1 | Company registration + owner login | Company dashboard; sees zero seller data |
| 2 | Dispatcher invited; tries confirm handover | 403; owner/accountant rules enforced |
| 3 | Deactivated courier uses old token | 401 |
| 4 | Seller A dispatches to X; X accepts | Shipment active; both see same status history |
| 5 | X rejects shipment with reason | Order dispatchable again; event + audit logged |
| 6 | Seller B (no partnership) reads A's shipment / dispatches to X | 404/403, no data leak in body |
| 7 | Company Y reads X's shipment | 404; client phone never in response |
| 8 | Assign C1, reassign C2 before pickup | Only C2 can scan/deliver; C1 gets 403 |
| 9 | Bulk assign 50 shipments, 3 already delivered | 47 assigned, 3 failures listed with reasons |
| 10 | Status transitions: illegal jump, backwards, duplicate scan | 400 / 400 / 409; ledger unchanged on duplicates |
| 11 | Concurrent duplicate delivery (2 parallel) | One 200, one 409; cash_collected posted once |
| 12 | Money journey: deliver 269+249, fees 2×20 | Ledger: collected 518, fees 40, seller due 478 |
| 13 | Courier outstanding before/after handover report | Report alone does not reduce; company confirm does |
| 14 | Handover mismatch (report 500, confirm 518 expected) | Discrepancy entry −18; balances explain difference |
| 15 | Courier confirms own handover | 403 always |
| 16 | Company settlement recorded; seller confirms; mismatch case | Settlement entries both sides; discrepancy if amounts differ |
| 17 | Correction on company fee | Compensating entry; original untouched; reason required |
| 18 | Refused → return to hub → return to seller → receipt | Stock restored exactly once; duplicate receipt 409 |
| 19 | Cross-tenant: seller/seller, company/company, unassigned shipment, expired partnership | All denied; audit log records attempts |
| 20 | Unauthorized: no token, wrong role, forged orgId in body | 401/403; server ignores client org scope |
| 21 | Idempotency-Key replay of dispatch/delivery/handover | Same response, no duplicate shipment/entry |
| 22 | Client data minimization: closed shipment detail for courier | Phone/address masked after closure window |
| 23 | Phase 1 regression | All 35 existing tests still pass |

## Entry criteria per slice
Slice merges only with its tests above green + full suite green + build OK.
Pilot-company journey test (4) run manually with real devices before launch.
