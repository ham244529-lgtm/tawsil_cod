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
- **Rôles**: vendeur (tout) et livreur (ses livraisons, scan, son cash),
  authentification JWT, mots de passe hashés bcrypt.

## Architecture

```text
wassel-cod-app/
├── backend/            Express + MongoDB (Mongoose), API REST /api
│   ├── src/
│   │   ├── server.js   démarrage (lit backend/.env)
│   │   ├── app.js      routes + gestion d'erreurs
│   │   ├── models/     User, Product, Order, Settings, CashConfirmation, Counter
│   │   ├── routes/     auth, products, orders, misc (scan/cash/stats/settings)
│   │   ├── middleware/ JWT + rôles vendeur/livreur
│   │   ├── utils/      domain.js = règles pures testées (statuts, cash, risque, profit, CSV)
│   │   └── seed.js     démo: 1 vendeur, 1 livreur, 5 produits, 5 commandes
│   └── tests/          node:test — unitaire (domaine/validation) + intégration API sur vrai MongoDB
├── frontend/           React + Vite, mobile-first, français + darija
│   └── src/            App.jsx (vues), Tickets.jsx (impression), Barcode.jsx (Code 128)
├── docs/               cahier des charges, backlog Jira, recherche vendeurs Maroc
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
GET/PUT /api/settings · GET /api/stats/summary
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
- Voir `docs/` pour le cahier des charges, le backlog (46 tickets) et la
  recherche sur les besoins des vendeurs COD marocains.
