# Wassel COD — Deployment Runbook (Phase 1.5)

Status: **prepared, NOT deployed.** No production URL exists. Nothing in
this runbook was executed against a real server yet. Prices checked
2026-12-17; verify at checkout (VAT, card fees, exchange rate).

## Options

| Option | Cost | Use |
|---|---|---|
| A. Free test (Render free + MongoDB Atlas Free) | 0 MAD | Demo/fake data only. Backend sleeps after 15 min idle, no regular backups. HTTPS included → camera test OK. **Never real client data.** |
| B. Real pilot (recommended) | ~226 MAD first payment, then ~59 MAD/month | OVHcloud VPS-1 monthly, no commitment: 5.39 EUR/mo incl. VAT ≈ 59 MAD/mo. `.ma` domain (Genious): 139 MAD excl. VAT/yr ≈ 167 MAD incl. VAT/yr. |

Avoid long prepayments before validation (e.g. 24-month hosting deals).

## What the owner must provide / approve (blockers)

1. OVHcloud account (in owner's name) + payment method accepted from
   Morocco; check account country + final VAT total at checkout.
2. Domain name choice (e.g. `wassel.ma` / `app.wassel.ma`); `.ma` holder
   needs official ID (CNIE for a person), registered in owner's name.
3. Budget approval: ~226 MAD first payment, ~59 MAD/month recurring.
4. Irreversible-ish actions: domain registration (1 year, non-refundable
   typically), VPS monthly billing until cancelled. No other lock-in:
   Docker Compose stack is portable.

Credentials needed during deploy (owner types them, never in chat/git):
OVH login, domain registrar login, SSH key for the VPS. App secrets are
generated on the server (`openssl rand -hex 32`) into `.env.prod`
(git-ignored, never committed).

## First deploy (Option B, ~1 hour together)

```bash
# 1. DNS at registrar: A record  app  -> VPS_IP   (wait for propagation)
# 2. On the VPS (Ubuntu), install Docker + compose plugin, then:
git clone https://github.com/ham244529-lgtm/tawsil_cod.git /opt/wassel
cd /opt/wassel
cp .env.prod.example .env.prod
# Edit .env.prod: DOMAIN=app.<domain>, JWT_SECRET and MONGO_ROOT_PASSWORD
# from: openssl rand -hex 32   (two different values)
chmod 600 .env.prod
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod ps
curl -fsS https://app.<domain>/api/health   # {"ok":true,"db":"connected"}
```

Caddy obtains/renews the HTTPS certificate automatically (camera
scanning requires HTTPS). Mongo and backend publish no ports; Caddy is
the only public entry point. No demo seed: it refuses production.

## Verify before inviting sellers

- [ ] HTTPS valid, HTTP redirects to HTTPS
- [ ] Register seller, create product + order, deliver, Finance shows
      collected − commission = seller due
- [ ] Camera scan on a real Android phone; print a parcel ticket
- [ ] `./scripts/backup.sh` produces a non-empty archive; one restore
      test on a scratch copy (see FINANCIAL_VALIDATION.md — real
      mongodump/mongorestore restore is NOT yet tested)
- [ ] No demo accounts; `ALLOW_DEMO_SEED` unset
- [ ] `npm audit` run on a normal network (blocked in build sandbox)

## Update / rollback

```bash
cd /opt/wassel && ./scripts/backup.sh
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
curl -fsS https://app.<domain>/api/health
# Rollback: git checkout <previous-commit> and repeat build; restore the
# pre-update backup only if data was corrupted (scripts/restore.sh).
```

## Backups + monitoring

```bash
crontab -e
# 15 3 * * * cd /opt/wassel && ./scripts/backup.sh >> backups/backup.log 2>&1
```
Backups keep 14 days locally; copy them off the VPS weekly (another
machine/cloud) — a backup only on the same disk is not a backup.
Monitor: free uptime check on `https://app.<domain>/api/health` (5 min),
`docker compose logs --tail=100` after each deploy, disk usage monthly.
Container logs rotate automatically (10 MB × 3 per service).
