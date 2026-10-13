# DEVISFLASH

Application web Next.js pour préparer des devis, proformas et reçus en XOF, les publier après paiement unitaire, et recevoir les paiements des clients via le compte marchand de l’entreprise.

## Lancer l’application

```bash
npm install
npm run dev
```

## Configuration avant les paiements réels

Copier `.env.example` vers `.env.local` et renseigner toutes les valeurs nécessaires :

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` : authentification et base Supabase.
- `SUPABASE_SERVICE_ROLE_KEY` : opérations de paiement et d’administration uniquement côté serveur.
- `ADMIN_EMAIL` : adresse d’administration.
- `DEVISFLASH_DOCUMENT_PRICE_XOF` : prix validé par document en francs CFA, nombre entier strictement positif.
- `KKIAPAY_PUBLIC_KEY`, `KKIAPAY_PRIVATE_KEY`, `KKIAPAY_SECRET_KEY`, `KKIAPAY_SANDBOX` : compte marchand DEVISFLASH pour le déblocage unitaire.
- `KKIAPAY_WEBHOOK_SECRET` : hash secret configuré pour le webhook du compte marchand DEVISFLASH; différent de la clé secrète API.
- `MERCHANT_KEYS_ENCRYPTION_KEY` : clé hexadécimale de 64 caractères pour chiffrer les clés des entreprises.
- `RATE_LIMIT_SECRET` : secret aléatoire réservé au serveur pour produire les empreintes anonymisées des adresses IP (à défaut, la clé de service Supabase est utilisée).

Exécuter [`supabase/schema.sql`](supabase/schema.sql) dans l’éditeur SQL de Supabase. Le schéma verrouille les politiques RLS, installe le limiteur persistant et crée les journaux de webhook réservés au serveur. Dans Authentication → URL Configuration, configurer le domaine du site et ses URL `/auth/callback`. Ajouter ensuite ces mêmes variables serveur dans le déploiement Vercel. Aucune clé privée ou de service ne doit être placée dans une variable `NEXT_PUBLIC_*`.

Chaque entreprise qui souhaite recevoir des paiements active son compte marchand KKiaPay dans `/settings/paiements`. Les clés API et le hash secret webhook saisis sont chiffrés avec AES-256-GCM sur le serveur. Dans le tableau de bord KKiaPay, créer un webhook vers l’URL affichée sur cette page et sélectionner `transaction.success` et `transaction.failed`; saisir dans DEVISFLASH le même hash secret que celui défini chez KKiaPay. Pour le compte marchand DEVISFLASH, utiliser `https://<domaine>/api/webhooks/kkiapay` et `KKIAPAY_WEBHOOK_SECRET`. Commencer en Sandbox; passer en réel après activation du marchand et validation du parcours de paiement.

## Parcours et protections

- L’utilisateur peut préparer un document et son aperçu gratuitement.
- L’export PDF, le partage WhatsApp, le lien public et le QR ne sont publiés qu’après confirmation serveur d’un paiement DEVISFLASH.
- Le client final ouvre le lien ou scanne le QR, paie l’entreprise émettrice, et voit le reçu seulement après vérification de la transaction par KKiaPay.
- Les reçus enregistrent une référence unique, un montant en XOF, le mode et l’heure de paiement. Le tableau de bord ne permet pas de déclarer arbitrairement un document « Payé ».
- Le webhook journalise chaque notification sans conserver le corps brut, vérifie le hash secret, interroge ensuite l’API KKiaPay et traite les doublons sans délivrer deux fois un même document.
- Les brouillons restent privés. Les liens précédemment fondés sur le contenu encodé dans un fragment URL ne sont plus acceptés.
- `/dashboard`, `/admin` et `/settings/paiements` nécessitent une session. Les écritures de statut payé et les droits d’export sont réservés aux routes serveur.

## Fonctionnalités

- `/` : page d’accueil DEVISFLASH.
- `/signup`, `/login`, `/forgot-password`, `/reset-password` : gestion du compte via Supabase Auth.
- `/create` : éditeur en quatre étapes et aperçu A4.
- `/devis/[id]` : document public, approbation d’un devis, paiement client et historique des reçus.
- `/dashboard` : indicateurs, historique, ouverture, duplication et suppression.
- `/settings/paiements` : enregistrement chiffré du compte marchand de l’entreprise.
- `/admin` : indicateurs globaux réservés à l’adresse administrateur.

## Limites de mise en production

La plateforme n’est pas encore connectée à vos projets Supabase ou comptes marchands. Tant que les variables ci-dessus ne sont pas renseignées et que les comptes KKiaPay ne sont pas activés, les paiements échouent de manière fermée et aucun PDF ou QR n’est débloqué. Il faut d’abord décider le montant unitaire DEVISFLASH et tester les clés Sandbox. Les fonctions nécessitant les comptes Vercel/GitHub ou la validation du titulaire ne peuvent pas être publiées depuis ce dossier seul.

Au Bénin, la conformité DGI/MECeF des documents DEVISFLASH est en cours de validation. Un système propre d’entreprise peut devoir être approuvé avant une intégration au dispositif MECeF/e-MECeF. Obtenir une validation réglementaire avant toute présentation du produit comme émetteur de factures normalisées. L’analyse concurrentielle et ses sources sont dans [`STRATEGIE_MARCHE_DEVISFLASH.md`](STRATEGIE_MARCHE_DEVISFLASH.md).

## Contrôles locaux

```bash
npm run build
npm run lint
```
## Mentions légales, confidentialité et Sentry

Pages publiques : `/cgu`, `/confidentialite`, `/mentions-legales` et `/remboursement`. Compléter tous les champs entre crochets et faire valider les textes au regard du Code du numérique béninois avant ouverture commerciale. La politique renvoie à l’[APDP](https://apdp.bj/) et au [Code du numérique publié par le SGG](https://sgg.gouv.bj/doc/loi-2017-20/download).

L’acceptation des CGU est versionnée, conservée dans `legal_acceptances` et contrôlée à nouveau côté serveur avant la création de tout paiement de déblocage. Appliquer la mise à jour `supabase/schema.sql` avant d’activer cette fonction.

Pour le suivi Sentry, définir `NEXT_PUBLIC_SENTRY_DSN` et/ou `SENTRY_DSN` dans l’environnement du déploiement. La télémétrie et l’envoi de données personnelles par défaut sont désactivés; le taux de traces en production est limité à 10 %. Ajouter `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` et `SENTRY_PROJECT` dans l’environnement CI uniquement si vous souhaitez téléverser les source maps privées.

`NEXT_PUBLIC_SITE_URL` doit contenir l’URL canonique HTTPS en production afin que les métadonnées Open Graph des liens partagés soient absolues. Les images de prévisualisation sont générées par Next.js pour l’accueil et les documents publics. Les textes des documents publics sont uniquement lus pour les documents déjà publiés.

## Tests

- `npm test` : tests Vitest des calculs HT, remise, TVA, TTC, avance, solde et limites.
- `npm run test:webhook` : tests du traitement de webhooks KKiaPay.
- `npm run test:e2e` : parcours navigateur avec une réponse KKiaPay sandbox simulée et contrôle mobile 360 px. Le scénario n’utilise pas un compte marchand réel.
