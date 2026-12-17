# Rapport final — Wassel COD (audit + complétion)

Date: 17 décembre 2026. Périmètre: audit complet du code existant,
correction des défauts, complétion des fonctions, sécurité, tests exécutés
sur vrai MongoDB, documentation. Détail de l'audit initial (avant
corrections): [AUDIT.md](AUDIT.md). Sécurité: [SECURITY.md](SECURITY.md).

## 1. Résumé exécutif

Wassel COD est une application web mobile-first pour vendeurs et livreurs
COD au Maroc: tickets code-barres produits (`PRD-000001`) et commandes
(`WSL-2026-000001`, code-barres = numéro uniquement), file de confirmation,
livraison suivie par scan, stock réservé/restauré, rapport de cash
quotidien, profit réel, import/export CSV.

L'audit a trouvé une base saine (domaine métier pur et testé) mais quatre
défauts critiques: collision des codes entre vendeurs, transitions de
statut non atomiques (double scan simultané = cash/stock doublés possibles),
dédoublonnage CSV incorrect dans les deux sens, et journée de cash calculée
en UTC au lieu de l'heure du Maroc. Tous corrigés et prouvés par tests.

## 2. Architecture & stack

- **Frontend**: React + Vite, mobile-first, français/darija, gros boutons
  livreur; code-barres Code 128 généré en SVG; impression étiquette
  produit et ticket colis (thermique/A4, exemplaires multiples).
- **Backend**: Express + MongoDB/Mongoose, API REST `/api`, JWT + bcrypt.
- **Domaine pur** (`backend/src/utils/domain.js`): machine à statuts,
  cash, profit, score de risque, CSV — sans dépendance base, testé en
  unitaire.
- **Validation** (`utils/validate.js`), **rate limiting**
  (`utils/rateLimit.js`), routes par domaine (auth, products, orders, misc).
- Docker Compose pour MongoDB local (127.0.0.1 uniquement).

## 3. Fonctionnalités livrées

Auth vendeur/livreur, produits + stock + étiquettes (créer/modifier/
supprimer/photo), commandes complètes (client, 2e téléphone, repère,
source, transporteur/AWB, frais par ville), file de confirmation
(tentatives, relances, script darija, WhatsApp), score de risque privé,
scan caméra/code tapé/USB, statuts sans retour en arrière, tentatives de
livraison + report, cash du jour (heure du Maroc) + confirmation vendeur,
cash 7 jours, profit réel, alertes (confirmation +24h, colis bloqués,
retours, stock faible), CSV import idempotent + rapport d'erreurs,
export protégé, historique client privé, réglages boutique, démo seed
5 produits / 5 commandes fictives.

## 4. Logique métier critique — preuves

| Règle | Preuve exécutée |
|---|---|
| Cash 269 + 249 = 518, commission 40, net 478 | Test d'intégration API sur vrai MongoDB + test unitaire |
| Recette 269 + 149 = 418, commission 40, net 378 | Test unitaire domaine |
| Double scan simultané (2 requêtes parallèles « livrée ») | Un seul 200, l'autre 409; cash inchangé |
| Retour refusé: stock restauré exactement une fois | 2 requêtes parallèles « retour reçu »: un 200, un 409, stock exact |
| CSV importé deux fois | 1er: +1, 2 erreurs rapportées; 2e: +0, 1 doublon sauté |
| Export CSV sans injection de formules | Cellule `=2+5+cmd` exportée en `'=2+5+cmd` |
| Transitions illégales / retour arrière | 400 / 409, aucun effet de bord |
| Échec stock (insuffisant) | Statut et stock inchangés (compensation) |

Mécanisme: chaque transition est une mise à jour conditionnelle atomique
(statut attendu dans le filtre MongoDB); les mouvements de stock sont
conditionnels et compensés en cas d'échec. Sur MongoDB standalone, pas de
transactions multi-documents: ce schéma claim+compensation donne la même
garantie pratique pour ces flux (documenté honnêtement).

## 5. Sécurité

Bcrypt, JWT HS256 expirant avec refus de démarrage en production sans
secret fort, utilisateur rechargé en base à chaque requête (compte
supprimé = token mort), RBAC strict, isolation par vendeur, livreur limité
à ses colis et sans accès aux marges/historique client, validation stricte
(rejet des objets d'injection NoSQL, listes blanches anti mass-assignment),
CORS liste blanche, en-têtes de sécurité, limite de corps 2 Mo, rate
limiting connexion/inscription, erreurs sans stack/secret, seed démo
bloqué en production, aucun secret versionné. Notes loi 09-08/CNDP dans
SECURITY.md (minimisation, finalité, conservation, code-barres = ID seul).

## 6. Tests exécutés (résultats réels)

```bash
cd backend && npm run check   # 18 fichiers, syntaxe OK
cd backend && npm test        # 25 tests, 25 pass, 0 fail, 0 skipped
#   = 15 unitaires (domaine + validation)
#   + 10 intégration API sur vrai MongoDB (mongodb-memory-server):
#     auth, RBAC, collision multi-vendeur, cash 518/40/478,
#     double scan concurrent, retour stock une fois, confirmation,
#     CSV double import, validation/privacy, token supprimé, seed réel
cd frontend && npm run build  # OK (JS 255,5 kB / gzip 71,6 kB)
```

Démarrage réel vérifié en mode production contre MongoDB éphémère:
`/api/health` 200, inscription 201, arrêt propre sur SIGTERM. Refus de
démarrage vérifié sans `JWT_SECRET` et avec secret faible. `npm audit`
n'a pas pu être exécuté (endpoint bloqué par le registre de l'environnement)
— à lancer sur une machine normale.

## 7. Documentation

README (installation, variables, migration d'index, tests, déploiement,
checklist production), docs/AUDIT.md, docs/SECURITY.md, ce rapport, plus
le cahier des charges, le backlog Jira et la recherche vendeurs existants.

## 8. GitHub

Dépôt existant de l'utilisateur:
[ham244529-lgtm/tawsil_cod](https://github.com/ham244529-lgtm/tawsil_cod),
branche `main`. Ce rapport fait partie du commit qui publie cette mission;
le hash du dernier commit se lit dans l'historique du dépôt (un fichier ne
peut pas contenir le hash du commit qui le contient). Aucun secret ni
`.env` ne fait partie des fichiers poussés.

## 9. Déploiement

**Non déployé.** L'application est prête à
déployer: checklist dans le README (Mongo managé avec auth, HTTPS
obligatoire pour la caméra, variables de production, pas de seed démo,
sauvegardes, logs). Aucune URL de production n'existe à ce jour — ne pas
en inventer.

## 10. Limites restantes (honnêtes)

- Caméra de scan et imprimante thermique **non vérifiées physiquement**
  (téléphone/imprimante réels de l'utilisateur); code tapé et scanner USB
  toujours disponibles en secours.
- Pas d'API transporteurs (Sendit, Amana…) ni WhatsApp Business API:
  transporteur/AWB manuels, liens `wa.me` pré-remplis.
- Pas de file hors-ligne livreur, pas d'app native, pas de paiement en ligne.
- Listes plafonnées (500 commandes, 2000 export): pagination à ajouter
  au-delà.
- Rate limiting en mémoire (une instance); Redis/proxy si multi-instance.
- Token en `localStorage` (compromis SPA documenté dans SECURITY.md).
- Base créée avant cette version: supprimer les anciens index uniques
  globaux (procédure dans le README).
- Jira: backlog prêt (46 tickets) mais projet WSL non créé — décision
  utilisateur en attente; ne pas mettre ces tickets dans le projet GEO.

## 11. Expliquer le code en entretien technique

**Architecture en une phrase**: « Un frontend React mobile-first parle à
une API Express; toute la logique métier pure (statuts, cash, risque,
profit, CSV) vit dans un module sans dépendances, testé en unitaire, et
les routes ne font que valider, autoriser et persister dans MongoDB. »

**Flux d'une requête** (ex. livreur scanne un colis et marque livré):
1. Le scan donne `WSL-2026-000001` → `GET /api/scan/:code` (auth JWT,
   portée vendeur/livreur vérifiée en base).
2. `POST /api/orders/:id/status {status:'livree', cashReceived:269}`.
3. Validation stricte des entrées, contrôle du rôle et de l'assignation.
4. La machine à statuts (`domain.js`) vérifie que la transition existe.
5. **Claim atomique**: `findOneAndUpdate({_id, sellerId, status:'en_livraison'}, …)`
   — si un double scan arrive en même temps, un seul document correspond
   encore au filtre; l'autre reçoit 409. C'est l'anti-doublon cash/stock.
6. Effets de stock conditionnels + compensation si échec; événement
   d'historique ajouté; réponse JSON.

**Modèle de données**: `User` (vendeur/livreur, `sellerId` pour le
livreur), `Product` (code PRD unique par vendeur, stock + réservé),
`Order` (numéro WSL unique par vendeur, client, lignes avec prix/coût
figés, statuts, cash, commission, historique d'événements, empreinte
d'import CSV), `Settings` (boutique, frais par ville, coûts),
`CashConfirmation`, `Counter` (séquences PRD/WSL par vendeur).

**Algorithmes clés**:
- *Machine à statuts*: table de transitions; aucun retour arrière;
  `livree` exige le cash, `refusee` exige une raison.
- *Anti-doublon*: claim conditionnel atomique (ci-dessus) + empreinte
  SHA-256 du contenu pour l'import CSV idempotent.
- *Cash*: somme des `cashReceived` du jour (Africa/Casablanca) −
  commission par livraison = à remettre; confirmé par le vendeur.
- *Score de risque*: points pour téléphone invalide, doublon actif,
  adresse vague, refus passés; bonus client fidèle; privé par boutique.
- *Stock*: réservé à la confirmation, sorti à la préparation, restauré
  une seule fois au retour reçu.

**Questions probables**:
- *Pourquoi pas de transactions MongoDB?* « Déploiement standalone
  simple; le claim conditionnel + compensation donne l'atomicité utile
  ici. Avec un replica set, je passerais les flux multi-documents en
  transactions. »
- *Comment éviter le double encaissement?* « Le statut attendu est dans
  le filtre de mise à jour: le deuxième appel ne matche plus rien → 409.
  Prouvé par un test avec deux requêtes parallèles. »
- *Sécurité des données clients?* « Code-barres = numéro seul, isolation
  par vendeur, livreur limité à ses colis, validation stricte, notes
  loi 09-08 dans SECURITY.md. »
- *Qu'est-ce qui manque pour la production réelle?* « HTTPS + domaine,
  Mongo managé avec sauvegardes, vérification caméra/imprimante sur le
  matériel réel, pagination, et les intégrations transporteurs. »
