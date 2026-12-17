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
│   └── tests/          node:test — cash 418−40=378, doublon 409, risque, profit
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

## Tests

```bash
cd backend
npm test     # node:test — statuts/doublon 409, cash 418−40=378, risque, profit, CSV
```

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

- Aucun secret dans le dépôt: `backend/.env` est ignoré par git,
  seul `.env.example` est versionné. Change `JWT_SECRET` et les mots de
  passe démo avant tout usage réel.
- Un livreur ne voit que ses commandes; l'historique client reste privé
  dans la boutique du vendeur.
- En production: HTTPS obligatoire (caméra de scan), MongoDB Atlas ou
  serveur sécurisé, sauvegardes.

## Limites connues / suite

- Pas encore d'intégration API transporteurs (Sendit, Amana…) ni WhatsApp
  Business API: transporteur/AWB manuels, liens `wa.me` pré-remplis.
- Pas de file hors-ligne pour le livreur (V2), pas de paiement en ligne
  (le COD d'abord), pas d'app native (web mobile-first).
- Voir `docs/` pour le cahier des charges, le backlog (46 tickets) et la
  recherche sur les besoins des vendeurs COD marocains.
