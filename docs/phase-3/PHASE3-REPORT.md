# Phase 3 Report — Mobile App (Expo, Android-first)

Date: 2026-12-23. Owner approved Phase 3 on 2026-12-23 ("Khalli test
local daba, nkamlo Phase 3 mobile" — keep testing local, continue with
Phase 3 mobile). Honest state: **local testing only, not deployed, no
APK/IPA built, no device test performed in this sandbox** — the owner
tests on his phone via Expo Go (steps below). No Play/App Store
submission, no EAS paid build, no fabricated device results.
Money rule unchanged: Wassel records and reconciles only. No wallet,
no custody, no transfers.

## What was built (`mobile/`)

Expo SDK 54, React Native 0.81, React 19, TypeScript strict.
`app.json`: name Wassel COD, slug `wassel-cod`, Android package and iOS
bundle id `ma.wassel.cod`, FR camera-permission text, locally generated
icon/adaptive-icon/splash placeholders (green W + barcode + orange dot,
no external assets). **Backend untouched** — the app reuses the Phase
1+2 API exactly (`/auth`, `/orders`, `/scan`, `/cash/today`,
`/finance/*`, `/shipments`, `/company/*`); the 48 backend tests are
unaffected (no backend file changed).

1. **Config** — `EXPO_PUBLIC_API_URL` (see `mobile/.env.example`) plus
   an in-app server-URL setting (login screen + Réglages, with a
   `/api/health` test button), persisted in SecureStore. Works for LAN
   test (`http://192.168.x.x:4000`), Android emulator (`10.0.2.2`), and
   future HTTPS production. `/api` suffix is stripped automatically.
2. **Auth** — login for seller/company/livreur accounts, JWT in
   expo-secure-store, `/auth/me` memberships drive role-aware home and
   tabs, logout (warns if unsynced actions exist), 401 = session dropped
   back to login while queued actions are kept for the next login.
   Offline start restores the cached session so parcels stay visible.
3. **Livreur (primary)** — today's parcels unified from seller orders
   (`preparee`/`en_livraison`) and company shipments
   (`assigned`/`out_for_delivery`); detail with call, WhatsApp deep link
   (prefilled FR message), `geo:` map link, 2nd phone; take parcel /
   out-for-delivery; **delivered with cash confirm** (amount prefilled,
   editable, confirmation dialog); refused with reason; absent/attempt
   with reason + reschedule date; cash today + outstanding; handover
   declare for both boutique and société flows.
4. **Scan** — expo-camera Code 128 (+ Code 39/EAN/QR) with FR permission
   flow, repeat-scan lock, manual code entry fallback; WSL resolves to
   shipment (company side) or order (seller side), PRD shows product +
   stock. Barcode still contains only the number.
5. **Seller light** — dashboard numbers, confirmation queue (oldest
   first, +24h alert, call/WhatsApp/confirm/no-answer/cancel), parcels,
   scan, cash/finance summary, company-settlement confirmation.
6. **Company light** — dashboard, shipments inbox accept/reject,
   assign/reassign courier, finance summary, courier-handover
   confirmation.
7. **Offline-first** — AsyncStorage cache of home/parcels/confirm/cash
   (shown with an "hors ligne" note when refresh fails); **action queue**
   for status/delivered/refused/attempt/handover/confirm actions with
   client idempotency keys (deterministic `mob:<kind>:<id>:<status>` for
   status actions so double-scan dedupes even across restarts;
   `Idempotency-Key` header sent — honoured by Phase 2 shipment/company
   finance routes — plus body key for seller handovers); auto-sync on
   reconnect (NetInfo) + manual sync; queue screen with pending/failed/
   conflict states, retry and abandon; **server 409 = conflict, kept
   visible with the server message, never auto-retried** — cash cannot
   double-post from the phone, and the backend's atomic transitions +
   immutable ledger remain the second line of defence.
8. **UI** — FR, big touch targets (56px buttons, large amounts) for
   sunlight/one-hand use, bottom tabs with queue badge, offline banner,
   AR toggle for main labels (full AR screens later). Navigation is a
   deliberate simple state stack instead of @react-navigation: 8
   screens, one stack, no deep links yet — smaller bundle, fewer moving
   parts on low-end Android; revisit if deep links appear.

## Tests actually run (sandbox, 2026-12-23)

- `npm install` — 709 packages, Expo SDK 54 set.
- `npx tsc --noEmit` — **clean** (strict).
- `npm test` — **10/10 unit tests pass** (node --test on the pure core):
  queue dedupe by key, ordered sync, 409 conflict kept + never
  auto-retried + manual requeue, network stop + retry, 4xx failed,
  persistence across restarts; API base-URL normalization, auth +
  idempotency headers, error mapping, network/401 handling; money
  format/parse and 518 − 40 = 478.
- `npx expo config --type public` — valid (sdkVersion 54.0.0, package
  `ma.wassel.cod`, camera permission FR).
- `npx expo export --platform android` — **Metro bundle succeeds**
  (611 modules, 1.89 MB Hermes bytecode). This proves the JS bundles;
  it is NOT an APK and NOT a device test.
- Backend: no file changed, so Phase 1+2 behaviour is untouched
  (48 tests were green at Phase 2 push; not re-run here).

## Limitations (honest)

- **No device/emulator run, no APK/IPA, no camera scan verification**
  in this sandbox. First real test = owner with Expo Go (below).
- Push notifications: not included (needs EAS project + backend token
  storage; stub intentionally omitted rather than faked).
- AR is main-labels only; company/seller screens are "light" by design
  (full management stays on web).
- Offline scan cannot resolve an unknown code (needs server); cached
  parcel list is the offline path. Offline actions show optimistic
  status; server truth wins on sync (409 → conflict screen).
- Icon/splash are generated placeholders. EAS/store costs documented in
  `mobile/README.md`, not incurred.

## Owner local test (summary, full steps in `mobile/README.md`)

1. Backend: `docker compose up -d`, `cd backend && npm install`,
   `npm run seed`, `npm run dev` (port 4000). Note the computer's LAN IP.
2. Phone: install Expo Go, same Wi-Fi. Check
   `http://<IP>:4000/api/health` in the phone browser.
3. `cd mobile && npm install && npx expo start`, scan the QR code.
4. In the app set server `http://<IP>:4000`, login
   `livreur@wassel.ma` / `demo1234`: open the prepared parcel, scan or
   type its WSL code (screen codes from 2026-12-23 work), mark livrée
   with cash, check Cash tab.
5. **Airplane-mode test**: load parcels, enable airplane mode, deliver
   a parcel + declare handover (queue badge grows), disable airplane
   mode → auto-sync; verify seller side shows the cash exactly once.
6. Repeat with `societe@wassel.ma` (accept + assign) and
   `livreur-societe@wassel.ma` (deliver + handover), then
   `demo@wassel.ma` (confirm settlement).
