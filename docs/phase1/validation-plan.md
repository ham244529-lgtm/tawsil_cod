# Plan de validation — 4 semaines, 5 à 10 vendeurs

Cibles Phase 1: **au moins 5 vendeurs actifs**, **4 semaines d'observation**,
**au moins 3 vendeurs prêts à payer** à la fin. Aucun utilisateur, entretien
ou résultat ne doit être inventé: ce document est le plan, les résultats
seront écrits après mesure.

## Ce qu'on mesure (par vendeur, par semaine)

| Métrique | Comment | Source |
|---|---|---|
| Usage actif quotidien | Jours avec au moins 1 action (commande, confirmation, scan, remise) | Base de données / journal |
| Commandes gérées | Commandes créées, confirmées, livrées, refusées, retournées | Application (dashboard) |
| Temps gagné | Estimation vendeur: minutes/jour avant vs avec Wassel (confirmation, cash du soir) | Entretien hebdomadaire |
| Fiabilité livraison | Taux de livraison, colis bloqués, scans échoués | Application + problèmes notés |
| Exactitude cash | Écarts de remise/prestataire: nombre et montant, expliqués ou non | Registre Finance |
| Problèmes | Liste datée, gravité, résolu ou non | Journal support |
| Volonté de payer | Semaine 4: prix accepté (MAD/mois), conditions | Entretien final |

## Rythme

- **Semaine 0**: déploiement HTTPS, recrutement, installation (guide pilote).
- **Semaines 1–4**: usage quotidien réel; rendez-vous 15 min/vendeur/semaine;
  corrections de bugs bloquants seulement, pas de nouvelles fonctions.
- **Fin semaine 4**: entretien final + décision: continuer, pivoter ou
  arrêter. Phase 2 (sociétés de livraison) seulement si la cible est atteinte
  ou si les vendeurs demandent explicitement le module société.

## Questions d'entretien hebdomadaire (15 min)

1. Qu'est-ce que tu as fait avec Wassel cette semaine, chaque jour?
2. Qu'est-ce qui t'a fait gagner du temps? Combien de minutes par jour?
3. Qu'est-ce qui t'a énervé ou bloqué? Un exemple précis?
4. Le cash du soir: les chiffres étaient-ils justes? Un écart?
5. Ton livreur / ta société de livraison: ça se passe comment avec l'app?
6. Qu'est-ce que tu fais encore en dehors de Wassel (Excel, cahier, WhatsApp)?
7. Si Wassel disparaissait demain, qu'est-ce qui te manquerait le plus?

## Entretien final (semaine 4)

1. Tu continues si c'est payant? À quel prix par mois (tester 49 / 99 / 199 MAD)?
2. Qu'est-ce qui doit absolument rester? Qu'est-ce qui ne sert à rien?
3. Tu recommanderais à un autre vendeur? Qui?
4. Société de livraison dans l'app: utile pour toi, ou pas encore?

## Critères de décision

- **Continuer Phase 2**: ≥5 actifs en semaine 4 et ≥3 prêts à payer.
- **Itérer Phase 1**: usage réel mais <3 prêts à payer → comprendre pourquoi
  (prix, fonction manquante, confiance) avant tout nouveau module.
- **Pivoter/arrêter**: <3 vendeurs actifs malgré le support → le problème
  n'est pas celui qu'on croit; retourner aux entretiens terrain.

## Journal des résultats (à remplir pendant le pilote)

| Semaine | Vendeurs actifs | Commandes | Livrées | Écarts cash | Problèmes ouverts | Notes |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
