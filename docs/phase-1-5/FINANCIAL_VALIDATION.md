# Wassel COD — Financial Validation (Phase 1.5)

Wassel records and reconciles money. It never holds funds, has no
wallet, and executes no transfers. Historical ledger entries are never
edited or deleted; corrections are new compensating entries with a
mandatory reason.

## Mandatory example — evidence from executed tests (2026-12-17)

Delivery 1 = 269 MAD, Delivery 2 = 249 MAD, total collected **518**,
commission **40**, seller due **478** — read back from immutable ledger
entries, not from order fields.

Executed in this Phase 1.5 session: `cd backend && npm ci && npm test`
→ **35/35 pass, 0 skipped**, including:

- `ledger: 269 + 249 = 518 collected, 40 commission, 478 seller due
  FROM LEDGER` (API integration, real MongoDB)
- `cash mission: … (concurrent duplicate blocked)` — duplicate and
  concurrent scans post cash exactly once
- `handover: report does not reduce outstanding, confirm does,
  mismatch = discrepancy`
- `correction: compensating entry adjusts due, original untouched,
  reason required`
- `provider: … reported cash discrepancy, settlement recorded`
- `ledger isolation: other seller sees nothing, cannot correct or read`
- Daily reconciliation + outstanding courier cash are covered by the
  cash/handover/dashboard tests above (Casablanca day boundaries).

## Backup / restore evidence — honest status

- `mongodump`/`mongorestore` are **not available** in the build
  sandbox (only the `mongod` binary is cached), so a real
  archive dump+restore has **NOT been tested**. Do not claim it works.
- What WAS tested in this session: logical export/import against a
  real MongoDB (memory server): inserted ledger entries
  269 + 249 collected, 40 commission; exported to JSON; imported into
  a second database; aggregation on the restored copy returned
  collected=518, commission=40, due=478. This proves the data
  round-trips, not the production archive tooling.
- Production procedure: `scripts/backup.sh` (nightly cron, gzip
  integrity check, 14-day retention, credentials from container env)
  and `scripts/restore.sh` (typed RESTORE confirmation, `--drop`).
  **Required before pilot sellers:** run one real backup on the VPS
  and restore it into a scratch stack; compare Finance balances.
  Until that is done, restore is a documented procedure, not a
  verified capability.

## Physical cash count procedure (weekly during pilot)

1. Courier brings cash; seller counts it physically in front of him.
2. Compare with ledger outstanding for that courier (Finance view).
3. Courier reports handover in the app; seller confirms the amount
   actually received. A courier can never confirm his own handover.
4. Any difference → discrepancy entry with a written reason
   (e.g. "client paid 240 instead of 249, agreed by phone").
5. Wrong earlier entry → correction entry referencing it, never an
   edit. The original stays visible forever.
6. External company: record reported cash per parcel/batch; expected
   vs reported difference becomes a discrepancy the same way.

## Acceptance

- [x] 518/40/478 proven from ledger entries by automated tests
- [x] Duplicate/concurrent scan cannot double-post cash
- [x] Handover two-sided; discrepancy + correction flows tested
- [x] Logical export/import of ledger verified (518/40/478 restored)
- [ ] Real mongodump/mongorestore cycle tested on the VPS (pre-pilot)
- [ ] One real week: physical cash = ledger due, or every difference
      explained by discrepancy/correction entries (pilot, week 3)
