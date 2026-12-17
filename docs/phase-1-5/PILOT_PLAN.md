# Wassel COD — Pilot Plan (Phase 1.5)

Status: **not started.** No seller, partner, interview, metric or
willingness-to-pay result exists yet. Nothing here invents one.
Prerequisite: deployment done (DEPLOYMENT_RUNBOOK.md) or, for a
show-and-tell only, the free test option with fake data.

## Target

- **5 active Moroccan COD sellers** (recruit 5–10, expect dropouts),
  4 weeks of real usage.
- At least one seller using **own couriers** end-to-end (assign → scan →
  deliver → cash handover → seller confirmation).
- External delivery company workflow **only if a real partner** agrees;
  otherwise record-only fields are tested by the seller manually. No
  partner is claimed until one actually agrees.
- Exit gate (from Phase 2 discovery): ≥5 active sellers, ≥3 say they
  would pay (recorded verbatim), one physical cash reconciliation
  matching the ledger, no open critical bug. Phase 2 stays blocked
  until then.

## Week by week

| Week | Focus | Evidence to collect |
|---|---|---|
| 0 | Deploy, verify health/camera/print, backup + restore test, recruit sellers (WhatsApp script in docs/phase1/pilot-guide.md) | URL, checklist signed |
| 1 | Onboard each seller personally: account, products, city fees, courier accounts, first real orders | Onboarding notes, blockers |
| 2 | Daily use; support on WhatsApp; fix only critical bugs (orders/cash/stock) | Orders/day, scan failures, typed-code fallback count |
| 3 | Weekly physical cash count vs ledger for every seller; discrepancy review | Reconciliation sheets, discrepancy entries with reasons |
| 4 | Interviews: time saved, biggest problem, price reaction (49–99 MAD/mo hypothesis) | Verbatim answers, pay/no-pay per seller |

## Metrics (measured, never estimated as results)

Daily active sellers; orders managed; confirmation rate; refusal rate;
delivery success rate; cash collected vs ledger due; discrepancies
count/amount; time saved (seller's own words); problems reported;
willingness to pay. Record in the journal below, one row per seller
per week.

## Feedback journal (empty — fill during pilot)

| Week | Seller (code, no client data) | Active days | Orders | Cash reconciled? | Problems | Would pay? |
|---|---|---|---|---|---|---|
| | | | | | | |

## Rules

- Real client data only on the paid pilot server, never on the free
  test option. Data minimization + Law 09-08 notice to sellers (what is
  stored, why, retention, deletion request path). This is readiness,
  not a claim of legal compliance.
- Critical fixes only during pilot; feature requests go to a list,
  not into code, until the gate decision.
- If the gate fails: fix the seller product first. Phase 2 waits.
