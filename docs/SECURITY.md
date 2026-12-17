# Sécurité — Wassel COD

Mesures en place dans le code, et notes pratiques sur les données
personnelles au Maroc (loi 09-08 / CNDP). **Ce document n'est pas un avis
juridique**: avant un usage commercial réel, fais valider ta conformité par
un professionnel et, si nécessaire, déclare le traitement à la CNDP.

## Authentification & sessions

- Mots de passe hashés avec **bcrypt** (10 rounds), jamais stockés ni
  loggués en clair. Minimum 8 caractères, maximum 72 octets (limite bcrypt).
- **JWT HS256** (algorithme épinglé à la signature et à la vérification),
  expiration configurable (`JWT_EXPIRES_IN`, défaut 7 jours).
- Le serveur **refuse de démarrer en production** sans `MONGO_URI` et sans
  `JWT_SECRET` fort (32+ caractères, pas de placeholder).
- Chaque requête recharge l'utilisateur en base: un compte supprimé ou un
  rôle modifié prend effet immédiatement, le token seul ne suffit pas.
- Connexion: message d'erreur générique + hash factice pour les emails
  inconnus (pas d'énumération de comptes par le timing).
- **Rate limiting**: connexion 20 essais / 15 min par IP+email,
  inscription 20 / heure par IP (en mémoire: une seule instance; Redis ou
  proxy pour plusieurs instances).
- Compromis assumé: le token est en `localStorage` (SPA simple). Aucun
  `dangerouslySetInnerHTML` dans le frontend; toute évolution vers des
  cookies `httpOnly` + CSRF est possible sans changer l'API métier.

## Autorisation (RBAC) & isolation

- Toutes les routes API exigent un token, sauf inscription/connexion/santé.
- **Vendeur**: uniquement ses produits, commandes, cash, réglages.
- **Livreur**: uniquement les commandes qui lui sont assignées + les colis
  préparés non assignés de sa boutique; il ne peut ni créer de produit/
  commande, ni voir la file de confirmation, l'historique client, les
  réglages ou les marges (profit/coûts) de la boutique.
- Un livreur ne peut être assigné que par son propre vendeur (vérifié en
  base à chaque assignation).
- Les codes `PRD-…` / `WSL-…` sont uniques **par vendeur**: scanner le code
  d'une autre boutique ne révèle rien (404).

## Intégrité métier (anti-doublon)

- Chaque changement de statut est une **mise à jour conditionnelle
  atomique** (statut attendu dans le filtre): deux scans/clics simultanés
  → un seul réussit, l'autre reçoit **409**. Le cash, la commission et les
  mouvements de stock ne peuvent pas doubler.
- Les mouvements de stock sont conditionnels (réserve, préparation, retour)
  et compensés en cas d'échec, avec retour arrière du statut: pas de mise
  à jour partielle silencieuse.
- Import CSV idempotent par empreinte de contenu (index unique partiel):
  réimporter le même fichier n'ajoute rien; lignes invalides rapportées.
- Export CSV protégé contre l'**injection de formules** tableur
  (`=`, `+`, `-`, `@` en début de cellule neutralisés).

## Validation & surface d'attaque

- Validation stricte de toutes les entrées (types, longueurs, bornes,
  enums, ObjectId): les objets de forme `{"$ne": null}` sont rejetés,
  aucune assignation de masse (listes blanches par route).
- Recherche: expressions régulières échappées (pas d'injection regex/ReDoS).
- **CORS par liste blanche** (`CORS_ORIGIN`); par défaut seul le dev local.
- En-têtes: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
  no-referrer`, `Cache-Control: no-store`, HSTS en production,
  `X-Powered-By` désactivé.
- Corps JSON limité à 2 Mo; erreurs client sans stack trace ni secret
  (détail uniquement dans les logs serveur).
- Aucun secret versionné: seul `backend/.env.example` est dans le dépôt.
- Seed démo: données 100% fictives, refusé en production sauf
  `ALLOW_DEMO_SEED=1` + mot de passe fort; le mot de passe n'est pas affiché.
- `docker-compose.yml` local: Mongo écoute sur `127.0.0.1` uniquement.

## Données personnelles — loi 09-08 / CNDP (notes pratiques)

L'application traite des données de clients finaux (nom, téléphone,
adresse, historique de refus). Principes appliqués et à maintenir:

1. **Finalité limitée**: les données servent à confirmer, livrer et
   encaisser la commande — pas de revente, pas de prospection sans base
   légale, pas de liste noire publique ou partagée entre boutiques.
   L'historique/score de risque est **privé à chaque vendeur**.
2. **Minimisation**: on ne collecte que ce qui sert la livraison. Le
   **code-barres du colis contient uniquement le numéro de commande** —
   jamais le nom, le téléphone ou l'adresse. (Le ticket imprimé affiche
   les coordonnées nécessaires au livreur: protège les étiquettes
   imprimées et détruis-les après usage.)
3. **Exactitude & droits**: le vendeur peut corriger les coordonnées
   (PATCH commande); prévois un moyen pour un client de demander l'accès,
   la rectification ou la suppression de ses données, et traite ces
   demandes dans des délais raisonnables.
4. **Conservation limitée**: définis une durée (ex. commandes et
   historique client purgés/archivés après X mois), surtout les numéros
   des clients qui ont refusé. Ne garde pas tout « au cas où ».
5. **Sécurité & accès**: accès par rôle (ci-dessus), HTTPS en production,
   sauvegardes chiffrées, mots de passe forts pour vendeur/livreurs,
   suppression immédiate des comptes livreurs qui partent.
6. **Sous-traitants**: hébergeur, MongoDB Atlas, transporteurs — choisis
   des prestataires qui protègent les données et sache où elles sont
   hébergées (transfert hors du Maroc = formalités CNDP possibles).
7. **Déclaration**: un traitement de données clients à but commercial
   peut nécessiter une déclaration/autorisation CNDP selon sa nature —
   vérifie sur cndp.ma ou auprès d'un conseil avant le lancement réel.

## Checklist production

- [ ] `NODE_ENV=production`, `JWT_SECRET` fort unique, `MONGO_URI` avec auth
- [ ] HTTPS partout (obligatoire pour la caméra), domaine exact en `CORS_ORIGIN`
- [ ] Pas de seed démo, mots de passe démo inexistants en production
- [ ] Sauvegardes Mongo testées (restauration vérifiée, pas seulement créée)
- [ ] Logs 500/401/429 surveillés; alertes en place
- [ ] Anciens index globaux supprimés si base créée avant les index par vendeur
- [ ] Durée de conservation des données clients définie et appliquée


## Phase 1 — registre financier & organisations

- Écritures du registre **immuables**: aucune route de modification/suppression,
  et le modèle refuse update/delete. Une erreur = nouvelle écriture de
  correction avec raison obligatoire (vendeur uniquement).
- Clés d'idempotence uniques sur les écritures (commande+événement), les
  remises et les mouvements de stock: double scan, retry concurrent ou
  future synchronisation hors-ligne ne peuvent pas doubler le cash.
- Les index uniques sont construits à la connexion MongoDB, avant de servir
  le trafic (sinon la protection d'idempotence n'existe pas encore).
- Remise de cash en deux temps: le livreur rapporte, le vendeur confirme le
  reçu; un livreur ne peut jamais confirmer sa propre remise. Seul le
  montant confirmé réduit le cash en attente; tout écart crée une écriture.
- Un livreur ne voit que ses propres écritures/soldes; les corrections et
  règlements sont réservés au vendeur; écritures finance limitées en débit.
- Organisations/membres: l'isolation reste appliquée par `sellerId` sur
  chaque requête; l'organisation est la clé multi-tenant future.
- Wassel enregistre et réconcilie l'argent; il ne détient aucun fonds,
  n'opère aucun portefeuille et n'exécute aucun transfert.
- Rétention: commandes et registre sont des pièces de gestion (à conserver
  pour comptabilité/litiges); données de contact client supprimables ou
  anonymisables sur demande quand la loi le permet. Avis CNDP recommandé
  avant lancement public.
