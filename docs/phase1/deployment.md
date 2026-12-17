# Deployment — Phase 1 production path

**Status: ready to deploy, NOT deployed.** There is no production URL yet.
Deployment needs the owner's hosting account, a domain, and a small budget
(exact ask at the bottom). Nothing here fakes a deployment.

## Chosen path: one VPS + Docker Compose + Caddy (HTTPS)

Why: cheapest reliable option for one developer, full control, Caddy gets
and renews HTTPS certificates automatically (camera scanning requires
HTTPS), MongoDB stays private inside the compose network with auth, and
the same compose file runs anywhere. PaaS (Render/Railway + Atlas) is the
fallback if server administration is unwanted — same Dockerfiles work.

Files: `backend/Dockerfile`, `frontend/Dockerfile` (build SPA → Caddy),
`frontend/Caddyfile`, `docker-compose.prod.yml`, `.env.prod.example`,
`scripts/backup.sh`.

## Step by step (owner + Muse together, ~1 hour)

1. **Buy/rent**: a small VPS (2 GB RAM is enough to start) with Ubuntu and
   Docker, plus a domain or subdomain, e.g. `app.wassel.ma`.
   *Estimate to verify at purchase time: roughly 50–120 MAD/month for the
   VPS and ~100–150 MAD/year for a `.ma` domain. Prices change; check the
   provider's current page before paying.*
2. **DNS**: create an `A` record for the domain pointing to the VPS IP.
3. **Server**: install Docker + compose plugin, clone the repo, create
   `.env.prod` from `.env.prod.example` with real random secrets
   (`openssl rand -hex 32` for `JWT_SECRET` and the Mongo password).
   Never commit `.env.prod` (already git-ignored).
4. **Launch**:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```
5. **Verify** (all must pass before inviting sellers):
   - `https://DOMAIN/api/health` → `{"ok":true,"db":"connected"}`
   - Register a real seller account; create product + order; deliver it;
     check Finance balances (collected − commission = seller due).
   - Camera scan on a real phone over HTTPS; print a parcel ticket.
   - Confirm no demo accounts exist (seed refuses production by default;
     do not set `ALLOW_DEMO_SEED`).
6. **Backups**: cron `scripts/backup.sh` nightly (keeps 14 days), copy
   backups off the VPS, and test one restore before the pilot starts.
7. **Monitoring basics**: uptime check on `/api/health`, watch
   `docker compose logs` after each deploy, run `npm audit` in CI/on the
   dev machine (it could not run in the build sandbox).

## Production checklist

- [ ] HTTPS valid (Caddy), HTTP redirects to HTTPS
- [ ] `JWT_SECRET` 32+ random chars, unique to production
- [ ] Mongo auth on, no public port, backups running + restore tested
- [ ] `CORS_ORIGIN` = the real domain only (compose sets it)
- [ ] No demo seed / demo credentials in production
- [ ] Error logs reviewed; no PII/secrets in logs
- [ ] Privacy notice for sellers (Law 09-08): what client data is stored,
      why, retention, how to request deletion
- [ ] Camera scan + thermal printing verified on real hardware

## Exact ask to unblock deployment

The owner provides: (1) VPS hosting account (or approval + budget to buy),
(2) domain name, (3) confirmation of the monthly budget. With those three,
deployment + verification is one working session. Until then the app runs
locally exactly as the README describes.
