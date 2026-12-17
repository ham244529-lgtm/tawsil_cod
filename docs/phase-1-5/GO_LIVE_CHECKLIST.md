# Wassel COD — Go-Live Checklist (Phase 1.5)

Verdict today: **partially ready** — code, tests, deployment artifacts
and pilot materials are ready; deployment itself and real-world
validation have not happened. Phase 2 remains blocked until the pilot
gate passes.

## Done (verified)

- [x] Repository baseline verified (HEAD 4a827191 docs, Phase 1 b2bb57f2)
- [x] Backend tests re-run: 35/35 pass, ledger 518/40/478 from entries
- [x] Dockerfiles (backend non-root), prod compose (Mongo auth, no
      public DB/backend ports, authenticated healthchecks, log
      rotation, restart policies), Caddy auto-HTTPS + security headers
- [x] Frontend uses relative `/api` (works behind Caddy, no rebuild
      per domain); prod secrets fail-fast; `.env.prod` git-ignored
- [x] Backup script hardened (container-env credentials, integrity
      check, atomic rename, 14-day retention) + restore script with
      confirmation guard
- [x] Logical ledger export/import tested (518/40/478 restored)
- [x] Seller onboarding guide (FR + Darija), pilot plan, runbook

## Owner actions (blockers — nobody else can do these)

- [ ] Approve budget: ~226 MAD first payment, ~59 MAD/month
      (OVH VPS-1 monthly + `.ma` domain; prices checked 2026-12-17,
      verify VAT/payment-from-Morocco at checkout)
      — or choose the 0 MAD free test (fake data only)
- [ ] Create OVH account; register domain in owner's name (CNIE)
- [ ] Recruit 5–10 pilot sellers; agree WhatsApp support channel
- [ ] Decide pilot start date; be present for deploy session (~1 h)

## Deploy session (owner + Muse together)

- [ ] DNS A record → VPS; Docker installed; `.env.prod` created on
      server with generated secrets, chmod 600, never committed
- [ ] `docker compose … up -d --build`; `/api/health` OK over HTTPS
- [ ] Real seller flow test; camera scan on real phone; ticket print
- [ ] Backup run + **real restore test** into scratch stack
- [ ] `npm audit` on normal network; no demo accounts in production
- [ ] Uptime monitor on `/api/health`; backup cron + off-VPS copy
- [ ] Law 09-08 seller privacy notice published (readiness, not a
      legal-compliance claim; legal review still recommended)

## Pilot gate (4 weeks, then decide)

- [ ] ≥5 active sellers, real orders daily
- [ ] ≥1 own-courier workflow end-to-end; external company only with
      a real partner
- [ ] Weekly physical cash count matches ledger or discrepancies
      explained by entries
- [ ] ≥3 sellers say they would pay (recorded verbatim)
- [ ] No open critical bug in orders/cash/stock

Only then: Phase 2 implementation discussion.
