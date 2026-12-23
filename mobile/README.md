# Wassel COD — Application mobile (Phase 3)

Expo (React Native + TypeScript), Android d'abord, compatible iOS.
Une seule app pour les trois rôles : **livreur** (principal), **vendeur**
(léger), **société de livraison** (léger). Elle parle à l'API existante
Phase 1+2, sans changement backend.

Fonctions : colis du jour (boutique + société), détail client avec
appel / WhatsApp / itinéraire, scan Code 128 caméra + code manuel,
livrée avec cash, refusée avec raison, client absent + report,
remise de cash en deux temps, file de confirmation vendeur,
acceptation/assignation société, **mode hors ligne** (cache des listes +
file d'actions synchronisée à la reconnexion, sans doublon de cash).

> Wassel enregistre et réconcilie l'argent. Il ne détient aucun fonds,
> pas de portefeuille, aucun transfert.

## Tester en local (gratuit, Expo Go)

Prérequis : Node ≥ 18, l'app **Expo Go** sur le téléphone (Play Store /
App Store), le backend Wassel qui tourne sur l'ordinateur.

```bash
# 1) Backend + MongoDB (à la racine du repo, voir README principal)
docker compose up -d            # MongoDB local
cd backend && npm install
cp .env.example .env            # JWT_SECRET long et aléatoire
npm run seed                    # comptes démo
npm run dev                     # API sur le port 4000
```

Le backend écoute sur toutes les interfaces : le téléphone peut le
joindre via l'IP locale de l'ordinateur (même Wi-Fi). Trouve ton IP :
`ipconfig` (Windows) ou `ip addr` / Réglages réseau (Mac/Linux),
ex. `192.168.1.20`. Vérifie depuis le navigateur du téléphone :
`http://192.168.1.20:4000/api/health` doit répondre `{"ok":true,...}`.
Si ça ne répond pas : pare-feu Windows (autoriser Node.js), Wi-Fi
« invité » qui isole les appareils, ou mauvaise IP.

```bash
# 2) App mobile (nouveau terminal)
cd mobile
npm install
npx expo start
```

Scanne le QR code affiché avec Expo Go (Android) ou l'appareil photo
(iOS). Dans l'app, écran de connexion → « Adresse du serveur » →
`http://192.168.1.20:4000` (ton IP). Ou définis-la avant de lancer :
copie `.env.example` en `.env` et mets `EXPO_PUBLIC_API_URL`.

### Comptes démo (après `npm run seed`)

| Rôle | Email |
|---|---|
| Vendeur | `demo@wassel.ma` |
| Livreur boutique | `livreur@wassel.ma` |
| Société | `societe@wassel.ma` |
| Livreur société | `livreur-societe@wassel.ma` |

Mot de passe démo local : `demo1234` (défaut du seed, variable
`SEED_PASSWORD` — jamais en production).

### Émulateur Android

Adresse serveur : `http://10.0.2.2:4000` (alias de l'ordinateur hôte).
Lance avec `npx expo start --android` (Android Studio requis).
La caméra de l'émulateur ne scanne pas de vrais codes : utilise le
code manuel, ou un vrai téléphone pour le scan.

## Test hors ligne (important)

1. Connecte-toi en livreur, ouvre la liste des colis (elle se met en cache).
2. Active le **mode avion**.
3. Ouvre un colis « En livraison », marque-le **Livrée** avec le cash,
   puis déclare une remise de cash. Les actions partent en file
   d'attente (onglet 🔄, badge visible, bandeau hors ligne).
4. Coupe le mode avion : la synchronisation part toute seule.
5. Vérifie côté vendeur (web ou mobile) : cash et remise présents,
   **une seule fois**. Refaire le même scan donne un conflit 409
   affiché, jamais un doublon.

## Commandes utiles

```bash
npm run typecheck   # tsc --noEmit
npm test            # tests unitaires du cœur (file, API, argent)
npx expo config     # valider app.json
```

## Plus tard : builds installables (EAS)

Pas encore fait, aucun compte payant requis pour tester en local.
Quand le pilote sera validé :

```bash
npm install -g eas-cli
eas login                 # compte Expo gratuit
eas build:configure
eas build -p android --profile preview   # APK de test
eas build -p android --profile production # AAB Play Store
```

Coûts à prévoir à ce moment-là (à revérifier) : compte Google Play
Developer ~25 USD une fois, Apple Developer ~99 USD/an, EAS Build a un
quota gratuit mensuel puis des plans payants. L'icône/splash actuels
sont des placeholders générés localement, à remplacer par le logo final
avant publication.

## Structure

```text
mobile/
├── App.tsx                 navigation (pile d'écrans simple, voir rapport)
├── app.json                Wassel COD, ma.wassel.cod, permission caméra FR
├── src/
│   ├── api.ts              client API (injectable, testé)
│   ├── queue.ts            file d'actions hors ligne (pure, testée)
│   ├── money.ts            MAD: format/parse (testé)
│   ├── storage.ts          token (SecureStore), cache + file (AsyncStorage)
│   ├── context.tsx         session, rôles, connectivité, synchro auto
│   ├── parcels.ts          commande/expédition unifiées, liens tel/WhatsApp/carte
│   ├── labels.ts           FR + libellés principaux AR
│   ├── components/ui.tsx   gros boutons tactiles (soleil, gants, moto)
│   └── screens/            Login, Accueil, Colis, Détail, Scan, Cash,
│                           File d'attente, À confirmer, Réglages
└── tests/core.test.ts      10 tests unitaires (node --test)
```

> Note: les PNG icon/splash ne sont pas dans le snapshot Git (binaires). Régénère-les avec `python3 scripts/make-assets.py` (Pillow) avant `npx expo start` si Expo les réclame.
