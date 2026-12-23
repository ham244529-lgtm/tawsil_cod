# Wassel COD — Paiement à la livraison, Maroc 🇲🇦

Application pour les vendeurs et livreurs **COD (Cash on Delivery)** au Maroc:
tickets code-barres pour les **produits** (`PRD-000001`) et pour les
**commandes/colis** (`WSL-2026-000001`), confirmation avant expédition,
suivi par scan à chaque étape, et rapport de cash de fin de journée.

> **Aucune commande perdue, aucun cash perdu.**
> Le code-barres contient **uniquement le numéro** — jamais le nom, le
> téléphone ou l'adresse du client.

## Fonctionnalités

- **Produits & stock**: code-barres PRD automatique (Code 128), étiquettes
  imprimables, stock réservé dès la confirmation, alerte stock faible, coût
  produit pour le profit réel.
- **Commandes**: client, téléphone + 2e numéro, ville, adresse, repère
  (landmark), source (WhatsApp/Instagram/Facebook/TikTok/site), transporteur
  + suivi AWB, frais de livraison par ville, ticket colis imprimable
  (thermique 100×150 / A4) avec identité boutique et note retour loi 31-08.
- **File de confirmation**: appels les plus anciens d'abord, compteur de
  tentatives, relances programmées, script en darija, modèles WhatsApp,
  alerte attente +24h, injoignable après 4 appels.
- **Anti fausses commandes**: score de risque privé (téléphone marocain
  06/07 invalide, doublon actif, adresse vague, refus passés, client fidèle).
  Jamais de liste noire publique.
- **Livraison par scan**: préparée → en livraison → livrée (cash) / refusée
  (raison) → retour reçu (stock restauré). Pas de retour en arrière, double
  scan bloqué en **409** — le cash ne double jamais. Tentatives de livraison
  et report (client absent). Scanner caméra (si le navigateur le permet),
  code tapé ou scanner USB toujours possibles.
- **Cash**: collecté − commission livreur = à remettre, confirmation vendeur,
  rapport partageable sur WhatsApp. Recette: 269 + 149 = **418**, commission
  2×20 = **40**, à remettre **378 MAD**.
- **Profit réel**: coût produit, coût pub par commande, frais de retour,
  commission COD %, coût par commande *encaissée*, taux de livraison/refus.
- **CSV**: import de commandes avec dédoublonnage + rapport, export commandes.
- **Finance — registre & réconciliation (Phase 1)**: chaque fait d'argent est
  une écriture **immuable** (attendu, collecté, frais, commission, dû au
  vendeur, remise rapportée/confirmée, règlement prestataire, correction,
  écart), postée avec clé d'idempotence — un double scan ne peut jamais
  doubler le cash. Soldes dérivés du registre, remise livreur en deux temps
  (rapport puis confirmation vendeur), écarts visibles. **Wassel enregistre
  et réconcilie: il ne détient aucun fonds, pas de portefeuille, aucun
  transfert.** Recette registre: 269 + 249 = **518**, commission **40**,
  dû au vendeur **478 MAD**.
- **Prestataires externes (enregistrement seulement)**: société, service,
  références envoi/suivi, frais, statut rapporté, cash rapporté avec écart
  automatique dans le registre. **Aucune API transporteur n'est connectée**
  (voir `docs/phase1/provider-integration.md`).
- **Historique de stock**: chaque réserve/déduction/retour/ajustement est
  enregistré et visible par produit.
- **Organisation**: chaque vendeur a son organisation (membres: propriétaire
  + livreurs), base du multi-tenant futur; l'isolation reste par vendeur.
- **Sociétés de livraison (Phase 2)**: compte société (zones, frais par
  ville/retour/COD %), équipe dispatcher/livreurs, partenariats
  vendeur↔société par code (CMP-…/SLR-…, frais convenus figés), expéditions
  séparées des commandes (dispatch, acceptation, assignation en masse,
  tentatives, retours avec stock restauré une fois), finance société sur le
  même registre immuable (frais société, remise livreur en deux temps,
  règlement société confirmé par le vendeur, litiges résolus par écriture de
  correction), journal d'audit, clés d'idempotence. Recette société:
  269 + 249 = **518** collectés, frais **40**, dû au vendeur **478 MAD**.
  Toujours enregistrement/réconciliation seulement: aucun fonds détenu,
  aucune API transporteur connectée. Voir `docs/phase-2/PHASE2-REPORT.md`.
- **Application mobile (Phase 3)**: Expo (Android d'abord, iOS compatible)
  dans `mobile/` — livreur d'abord (colis du jour, scan Code 128 caméra +
  code manuel, appel/WhatsApp/itinéraire, livrée avec cash, refus, absent
  + report, remise de cash), vendeur et société en version légère,
  **hors ligne d'abord** (cache des listes + file d'actions synchronisée à
  la reconnexion avec clés d'idempotence, conflit 409 visible, jamais de
  cash en double). Même API Phase 1+2, aucun changement backend. Test
  local via Expo Go, pas encore de build APK/IPA ni de publication store.
  Voir `mobile/README.md` et `docs/phase-3/PHASE3-REPORT.md`.
- **Maroc**: MAD, fuseau Africa/Casablanca, téléphones 06/07, liste de
  villes marocaines, interface française + navigation/tableau de bord en
  arabe (RTL) via le bouton العربية.
- **Rôles**: vendeur (tout) et livreur (ses livraisons, scan, son cash),
  authentification JWT, mots de passe hashés bcrypt.

## Architecture

```text
wassel-cod-app/
├── backend/            Express + MongoDB (Mongoose), API REST /api
│   ├── src/
│   │   ├── server.js   démarrage (lit backend/.env)
│   │   ├── app.js      routes + gestion d'erreurs
│   │   ├── models/     User, Organization, Membership, Partnership, Shipment, Product, Order, LedgerEntry,
│   │   │               Handover, StockMovement, Settings, CashConfirmation, Counter
│   │   ├── routes/     auth, products, orders, finance, phase2 (société/partenariats/expéditions), misc
│   │   ├── services/   ledger.js (registre idempotent), org.js (organisations)
│   │   ├── middleware/ JWT + rôles vendeur/livreur
│   │   ├── utils/      domain.js = règles pures testées (statuts, cash, risque, profit, CSV)
│   │   └── seed.js     démo: vendeur, livreurs, société + partenariat + expédition, 5 produits/commandes
│   └── tests/          node:test — unitaire (domaine/validation) + intégration API sur vrai MongoDB
├── frontend/           React + Vite, mobile-first, français + darija
│   └── src/            App.jsx (vues), Tickets.jsx (impression), Barcode.jsx (Code 128)
├── mobile/             Expo React Native (Phase 3): livreur/vendeur/société, hors ligne
│   └── src/            api/queue/money testés, écrans Colis/Scan/Cash/File
├── docs/               cahier des charges, backlog, recherche, strategy/, phase1/, phase-2/, phase-3/
├── docker-compose.prod.yml  production: Caddy HTTPS + backend + Mongo (voir docs/phase1/deployment.md)
└── docker-compose.yml  MongoDB local
```

## Démarrage rapide

Prérequis: Node.js ≥ 18, MongoDB (local, Docker ou Atlas).

```bash
# 1) MongoDB (option Docker, à la racine)
docker compose up -d

# 2) Backend
cd backend
cp .env.example .env        # puis éditer JWT_SECRET (long et aléatoire)
npm install
npm run seed                # données démo
npm run dev                 # API sur http://localhost:4000

# 3) Frontend (nouveau terminal)
cd frontend
npm install
npm run dev                 # app sur http://localhost:5173
```

Comptes démo (local uniquement, mot de passe `SEED_PASSWORD`, défaut `demo1234`):

| Rôle | Email | Mot de passe |
|---|---|---|
| Vendeur | `demo@wassel.ma` | `demo1234` |
| Livreur | `livreur@wassel.ma` | `demo1234` |

La démo contient 5 produits `PRD-000001…5` et 5 commandes `WSL-…-000001…5`
(en livraison, confirmée, nouvelle, préparée, livrée 249 MAD).
Test rapide: scanner/taper `WSL-…-000001`, la marquer livrée avec 269 MAD,
puis ouvrir **Cash**: 249 + 269 = 518 collectés, 40 de commission,
478 à remettre. Re-scanner: bloqué, le cash ne double pas.

Recréer la démo: `cd backend && npm run seed -- --force`

## Variables d'environnement (backend/.env)

| Variable | Rôle |
|---|---|
| `NODE_ENV` | `development` / `production` (production = garde-fous stricts) |
| `PORT` | port API (défaut 4000) |
| `MONGO_URI` | connexion MongoDB — **obligatoire en production** |
| `JWT_SECRET` | secret de signature — **32+ caractères aléatoires en production**, sinon le serveur refuse de démarrer (`openssl rand -hex 32`) |
| `JWT_EXPIRES_IN` | durée du token (défaut `7d`) |
| `CORS_ORIGIN` | origines navigateur autorisées, séparées par des virgules (défaut: localhost:5173) |
| `TRUST_PROXY` | `1` uniquement derrière un reverse proxy de confiance |
| `SEED_*` | comptes démo du seed (local uniquement; le seed refuse la production sauf `ALLOW_DEMO_SEED=1` + mot de passe fort) |

> ⚠️ **Migration base existante**: les codes `PRD-…`/`WSL-…` sont uniques
> **par vendeur** (index composés `sellerId+barcode`, `sellerId+number`).
> Si ta base a été créée avec l'ancienne version, supprime les anciens index
> uniques globaux sur `products.barcode` et `orders.number`
> (`db.products.dropIndex('barcode_1')`, `db.orders.dropIndex('number_1')`),
> sinon un 2e vendeur ne pourra pas créer son premier produit/commande.

## Tests

```bash
cd backend
npm test              # unitaire + intégration (vrai MongoDB éphémère)
npm run test:unit     # domaine pur + validation
npm run test:integration  # API complète: auth, RBAC, cash 518/40/478,
                          # registre Phase 1 (remise, correction, écart prestataire,
                          # historique stock, organisation, dashboard),
                          # double scan concurrent, retour stock une fois,
                          # CSV importé 2 fois = 0 doublon, seed
npm run check         # vérification syntaxe de tout le backend
cd ../frontend && npm run build   # build production
```

L'intégration télécharge un binaire MongoDB au premier lancement
(`mongodb-memory-server`, mis en cache ensuite); sans réseau, ces tests
sont marqués *skipped* avec la raison, jamais simulés.

## API (résumé)

```text
POST /api/auth/register | /login | GET /me | POST+GET /auth/livreurs
GET/POST /api/products · PATCH /:id · POST /:id/stock · DELETE /:id
GET/POST /api/orders · GET /orders/confirmation-queue
POST /api/orders/:id/status        (409 doublon, 400 transition impossible, 403 rôle)
POST /api/orders/:id/call-attempt  · POST /api/orders/:id/delivery-attempt
PATCH /api/orders/:id              (livreur, transporteur, AWB, adresse)
POST /api/orders/import-csv        · GET /api/orders/export.csv
GET  /api/orders/client-history/:phone
GET  /api/scan/:code               (PRD-… produit, WSL-… commande)
GET  /api/cash/today?date=&livreurId= · POST /api/cash/confirm
GET/PUT /api/settings · GET /api/stats/summary (dashboard + finance)
GET  /api/finance/ledger?type=&livreurId=&page=&limit=  (écritures immuables)
GET  /api/finance/balances         (soldes dérivés + en attente par livreur)
GET/POST /api/finance/handovers    (remise rapportée par le livreur)
POST /api/finance/handovers/:id/confirm  (vendeur confirme le reçu; écart si différent)
POST /api/finance/corrections      (vendeur; nouvelle écriture, raison obligatoire)
POST /api/finance/settlements      (vendeur; règlement externe enregistré)
GET  /api/products/:id/history     (historique des mouvements de stock)
```

## Sécurité

Détail complet: [docs/SECURITY.md](docs/SECURITY.md) (dont les notes
pratiques loi 09-08 / CNDP sur les données clients).

- Aucun secret dans le dépôt: `backend/.env` est ignoré par git,
  seul `.env.example` est versionné. En production le serveur refuse de
  démarrer sans `MONGO_URI` et sans `JWT_SECRET` fort.
- Mots de passe bcrypt, JWT HS256 expirant, compte supprimé = token refusé,
  limite de tentatives de connexion, CORS par liste blanche, en-têtes de
  sécurité, validation stricte de toutes les entrées.
- Un livreur ne voit que ses commandes (assignées ou préparées non
  assignées); l'historique client et les marges restent privés au vendeur.
- Double scan / double clic simultanés: un seul gagne (mise à jour
  conditionnelle atomique), l'autre reçoit **409** — cash et stock ne
  doublent jamais.

## Déploiement (checklist)

Chemin Phase 1 prêt à l'emploi: **un VPS + Docker Compose + Caddy (HTTPS
automatique)**, guide pas à pas et demande exacte (hébergement + domaine +
budget) dans [docs/phase1/deployment.md](docs/phase1/deployment.md).
L'application n'est **pas encore déployée**: aucune URL de production
n'existe à ce jour. Sauvegardes: `scripts/backup.sh` (cron, 14 jours).

1. MongoDB managé (Atlas) ou serveur avec authentification + sauvegardes;
   ne jamais exposer Mongo sans auth (le `docker-compose.yml` local écoute
   sur `127.0.0.1` uniquement).
2. `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` fort, `CORS_ORIGIN`
   = ton domaine exact, `TRUST_PROXY=1` si reverse proxy.
3. **HTTPS obligatoire**: la caméra de scan (`getUserMedia`) ne fonctionne
   qu'en contexte sécurisé; sert le frontend buildé (`frontend/dist`)
   derrière le même domaine que `/api` (reverse proxy) pour éviter CORS.
4. Ne pas lancer le seed démo en production; créer le vrai compte vendeur
   via l'inscription, puis les livreurs depuis l'app.
5. Journaux: le serveur loggue les erreurs 500 (méthode, URL, message)
   sans stack ni secret côté client — branche un collecteur (ex. journald,
   PM2, hébergeur) et surveille les 500 + les pics de 401/429.
6. Vérifier après déploiement: inscription, création produit/commande,
   scan, livraison, rapport cash, import CSV.

## Limites connues / suite

- Pas encore d'intégration API transporteurs (Sendit, Amana…) ni WhatsApp
  Business API: transporteur/AWB manuels, liens `wa.me` pré-remplis.
- Pas de file hors-ligne pour le livreur (V2), pas de paiement en ligne
  (le COD d'abord), pas d'app native (web mobile-first).
- Listes plafonnées (500 commandes affichées, 2000 en export CSV): ajouter
  une vraie pagination quand une boutique dépasse ces volumes.
- Limite de connexion en mémoire: correcte pour une seule instance;
  passer à Redis/proxy si plusieurs instances.
- Caméra et imprimante thermique à vérifier sur le téléphone/imprimante
  réels (le code tapé et le scanner USB fonctionnent toujours).
- Interface arabe: navigation et tableau de bord traduits (RTL); le reste
  des écrans reste en français pour l'instant (structure i18n extensible).
- Voir `docs/` pour le cahier des charges, le backlog (46 tickets), la
  recherche vendeurs, `docs/strategy/` (vision/roadmap) et `docs/phase1/`
  (registre, déploiement, pilote vendeurs, validation 4 semaines).
