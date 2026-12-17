# Wassel COD — Guide vendeur / دليل البائع (Phase 1.5)

Guide simple en français, avec Darija pour les points importants.
*Had l-guide ghadi y3awnek tbda b Wassel COD f nhar wahed.*

## 1. Créer le compte / إنشاء الحساب

1. Ouvre l'adresse de l'application (HTTPS) sur ton téléphone ou PC.
2. **Créer un compte vendeur**: nom de la boutique, email, mot de passe
   (8 caractères minimum, ne le partage avec personne).
3. Dans **Paramètres**: téléphone de la boutique (il apparaît sur le
   ticket), frais de livraison par ville, commission livreur par défaut.

Compte d'essai (avant le vrai pilote): crée un compte séparé
« Démo » avec de fausses données pour apprendre. Ne mélange jamais
fausses commandes et vraies commandes dans le même compte.
*Matkhalletch les commandes dyal test m3a dyal bessah.*

## 2. Produits et stock / المنتجات والمخزون

- **Produits → Nouveau**: nom, variante (taille/couleur), prix MAD,
  prix d'achat (pour le bénéfice réel), stock initial.
- Chaque produit reçoit un code-barres `PRD-000001`. Imprime les
  étiquettes et colle-les sur les produits.
- Le stock se réserve à la confirmation, sort à la préparation, et
  revient automatiquement si le colis est refusé puis retourné.
  L'historique de stock est visible sur chaque produit.

## 3. Commandes / الطلبات

- **Nouvelle commande**: client, téléphone marocain (06/07), ville,
  quartier, repère (*landmark*: « près de la mosquée… »), produit,
  source (WhatsApp, Instagram…). Ou import CSV (les doublons sont
  refusés automatiquement).
- **À confirmer**: appelle vite, note chaque tentative, utilise le
  script Darija affiché, envoie la confirmation WhatsApp. Une commande
  non confirmée ne part jamais en livraison.
  *L-commande ma katmchich l livraison hatta tkon confirmée.*
- Badge risque: téléphone invalide, doublon, adresse vague, refus
  passés → vérifie avant de préparer.
- Imprime le ticket colis `WSL-…`: le code-barres contient seulement le
  numéro, jamais les données du client.

## 4. Livreur / الليفرور

- **Paramètres → Livreurs**: crée le compte de ton livreur (il voit
  seulement ses colis assignés, jamais tes marges).
- Assigne les colis préparés; le livreur scanne à la prise en charge,
  puis **Livrée** (cash reçu) ou **Refusée** (raison obligatoire) ou
  **Client absent — reporter**.
- Scanner deux fois ne compte jamais le cash deux fois.

## 5. Cash chaque soir / الفلوس كل ليلة

1. Le livreur déclare le montant qu'il rapporte (**Finance → Remise**).
2. Tu comptes l'argent physique devant lui.
   *Hseb l-flouss b yeddek qoddamou, machi ghir f l-application.*
3. Tu confirmes le montant réellement reçu. S'il y a une différence,
   elle est enregistrée comme écart avec la raison — on ne modifie
   jamais l'historique, on ajoute une correction.
4. Formule: **à recevoir = cash collecté − commissions**.
   Exemple: 269 + 249 = 518 collectés, commission 40, tu reçois 478.

## 6. Compagnies externes

Si tu travailles avec une société de livraison: note son nom, le numéro
de suivi (AWB), les frais, puis le cash qu'elle déclare. Wassel compare
avec le montant attendu et signale l'écart. (Enregistrement seulement:
aucune connexion API automatique pour le moment.)

## 7. Problèmes fréquents / المشاكل

| Problème | Solution |
|---|---|
| Caméra ne scanne pas | HTTPS obligatoire + autoriser la caméra; sinon tape le code `WSL-…` à la main |
| Ticket illisible | Réimprime en 100×150 mm ou A4; vérifie l'encre/rouleau thermique |
| Cash différent du rapport | Ne corrige pas l'ancien chiffre: déclare l'écart avec la raison dans Finance |
| Commande en double | L'import CSV refuse les doublons; vérifie le téléphone + total |
| Mot de passe oublié | Contacte le support Wassel (WhatsApp) — réinitialisation manuelle pendant le pilote |
| Pas de connexion | Note les livraisons sur papier, saisis-les dès le retour du réseau (pas de mode hors-ligne pour le moment) |
