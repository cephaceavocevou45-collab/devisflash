# DEVISFLASH

DEVISFLASH est une application Next.js pour créer des devis, proformas et reçus en XOF, les publier après paiement unitaire, puis recevoir les paiements de ses clients via le compte marchand de l’entreprise.

## Architecture

- Next.js App Router, TypeScript et Tailwind CSS pour l’application.
- Better Auth pour les comptes, sessions, vérification d’adresse et réinitialisation de mot de passe.
- Resend derrière `lib/email/` pour les e-mails transactionnels; l’interface `EmailProvider` permet de remplacer le prestataire.
- Neon PostgreSQL et Drizzle ORM pour les comptes, documents, paiements et journaux.
- Cloudflare R2 privé pour les logos; l’application valide l’utilisateur et relaie les fichiers côté serveur.
- KKiaPay pour les paiements, avec vérification de transaction côté serveur.

La base cible commence vide. Aucune table ni donnée Supabase n’est importée. Les anciens fichiers Supabase sont conservés dans [`legacy/supabase/`](legacy/supabase/) à titre d’archive uniquement; l’application ne les charge pas.

## Installation et configuration locale

Prérequis : Node.js 20 ou ultérieur et npm.

```bash
npm install
Copy-Item .env.example .env.local
```

Renseignez les variables dans `.env.local` (PowerShell : `notepad .env.local`), puis démarrez l’application :

```bash
npm run dev
```

### Variables d’environnement

| Variable | Type | Usage |
|---|---|---|
| `DATABASE_URL` | Secrète serveur | URL PostgreSQL Neon avec pooling pour l’application. |
| `DATABASE_URL_MIGRATIONS` | Secrète serveur/CI | URL directe Neon pour Drizzle Kit et les scripts transactionnels. |
| `BETTER_AUTH_SECRET` | Secrète serveur | Secret aléatoire Better Auth d’au moins 32 caractères. |
| `BETTER_AUTH_URL` | Serveur | Origine canonique utilisée par Better Auth. |
| `ADMIN_EMAILS` | Serveur | Adresses séparées par des virgules; seuls les comptes vérifiés correspondants ont l’accès admin. |
| `EMAIL_PROVIDER` | Serveur | `resend` actuellement; l’abstraction permet d’ajouter un fournisseur. |
| `RESEND_API_KEY` | Secrète serveur | Clé API Resend. |
| `EMAIL_FROM` | Serveur | Nom et adresse d’envoi vérifiée chez Resend. |
| `R2_ACCOUNT_ID` | Serveur | Identifiant du compte Cloudflare. |
| `R2_ACCESS_KEY_ID` | Secrète serveur | Identifiant de clé API du compartiment R2. |
| `R2_SECRET_ACCESS_KEY` | Secrète serveur | Secret de clé API du compartiment R2. |
| `R2_BUCKET_NAME` | Serveur | Nom du compartiment privé utilisé par l’application. |
| `R2_ENDPOINT` | Serveur, facultatif | Point d’accès S3; s’il est vide, l’application le construit avec l’identifiant du compte. |
| `NEXT_PUBLIC_SITE_URL` | Publique | URL HTTPS canonique pour les liens et aperçus Open Graph. |
| `NEXT_PUBLIC_SENTRY_DSN` | Publique | DSN navigateur Sentry, facultatif. |
| `SENTRY_DSN` | Secrète serveur | DSN Sentry côté serveur, facultatif. |
| `SENTRY_AUTH_TOKEN` | Secrète CI uniquement | Téléversement des source maps; ne pas l’ajouter aux variables d’exécution Vercel si cette fonction n’est pas utilisée. |
| `SENTRY_ORG`, `SENTRY_PROJECT` | CI uniquement | Cibles du téléversement des source maps Sentry. |
| `DEVISFLASH_DOCUMENT_PRICE_XOF` | Serveur | Prix entier validé pour débloquer un document. |
| `KKIAPAY_PUBLIC_KEY` | Serveur | Clé publique du compte marchand DEVISFLASH. |
| `KKIAPAY_PRIVATE_KEY`, `KKIAPAY_SECRET_KEY` | Secrets serveur | Clés privées du compte marchand DEVISFLASH. |
| `KKIAPAY_WEBHOOK_SECRET` | Secret serveur | Secret du webhook du compte marchand DEVISFLASH. |
| `KKIAPAY_SANDBOX` | Serveur | `true` pour la préproduction, `false` après validation en production. |
| `MERCHANT_KEYS_ENCRYPTION_KEY` | Secret serveur | 32 octets aléatoires en hexadécimal (64 caractères) pour chiffrer les comptes marchands des utilisateurs. |
| `RATE_LIMIT_SECRET` | Secret serveur | Secret HMAC utilisé pour calculer les clés anonymisées du limiteur. |

Les clés sandbox de préproduction vont dans `KKIAPAY_PUBLIC_KEY`, `KKIAPAY_PRIVATE_KEY`, `KKIAPAY_SECRET_KEY` et `KKIAPAY_WEBHOOK_SECRET`; activez `KKIAPAY_SANDBOX=true`. Pour les paiements reçus par une entreprise, elle saisit séparément ses clés sandbox dans `/settings/paiements`.

### Limitation des tentatives d’authentification

Better Auth utilise explicitement le stockage PostgreSQL (`rate_limit`) au lieu de sa mémoire locale, afin de partager les compteurs entre les instances serverless Vercel. La limite générale est de 60 requêtes par IP et par minute; les règles dédiées sont 5 connexions par minute, 5 inscriptions par heure et 3 demandes de réinitialisation par heure. La migration Drizzle crée cette table; ne la supprimez pas après déploiement.

Toutes les variables sans préfixe `NEXT_PUBLIC_` doivent rester côté serveur dans Vercel. Ne placez jamais une clé de paiement, un secret Better Auth, Resend, R2, Sentry serveur ou chiffrement dans une variable `NEXT_PUBLIC_*`. `ADMIN_EMAILS` ne confère aucun droit à un compte non vérifié et aucune route publique ne modifie le rôle.

Pour créer un secret aléatoire de 32 octets localement, PowerShell peut exécuter :

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower()
```

Copiez le résultat directement dans votre gestionnaire de secrets et `.env.local`; ne le publiez pas dans un dépôt ou un message.

## Créer un projet Neon et appliquer les migrations

Installer et authentifier le CLI Neon :

```bash
npm install --global neonctl
neonctl auth
```

Créer le projet DEVISFLASH. Choisissez la région proche des utilisateurs et conservez la version PostgreSQL proposée ou choisissez PostgreSQL 17 :

```bash
neonctl projects create --name devisflash --pg-version 17
```

Relevez l’identifiant du projet dans la sortie, puis récupérez les deux URL. La première utilise le pooler pour le runtime; la seconde est directe pour les migrations :

```bash
neonctl connection-string --project-id <PROJECT_ID> --pooled
neonctl connection-string --project-id <PROJECT_ID>
```

Placez l’URL avec `-pooler` dans `DATABASE_URL` et l’URL directe dans `DATABASE_URL_MIGRATIONS`. Configurez aussi les variables Better Auth, Resend et R2. Aucune base locale ou distante n’est créée par le dépôt lui-même.

Les migrations initiales versionnées sont déjà dans `drizzle/`. Pour appliquer les migrations disponibles à la base Neon vide :

```bash
npm run db:migrate
```

Pour une évolution ultérieure du schéma, modifiez `lib/db/schema.ts`, générez un nouveau fichier SQL, relisez-le et versionnez-le avant de l’appliquer :

```bash
npm run db:generate
npm run db:migrate
```

`DATABASE_URL_MIGRATIONS` est prioritaire pour `drizzle-kit migrate`. Drizzle inscrit les migrations appliquées dans sa table de suivi. Ne lancez pas de `push` direct en production.

## R2 et e-mails

Créez un compartiment Cloudflare R2 privé et une clé API limitée à ce compartiment. Les fichiers sont envoyés par `/api/storage/logo`; la page `/api/logos/[id]` ne sert un logo que si le document est public ou appartient à l’utilisateur connecté. Les identifiants S3 ne sont jamais envoyés au navigateur.

Dans Resend, vérifiez le domaine d’envoi, puis configurez `EMAIL_FROM`. Better Auth envoie les liens de vérification et de réinitialisation via `lib/email/`.

## Rotation de la clé des comptes marchands

Les secrets marchands sont chiffrés avec AES-256-GCM. Une modification directe de `MERCHANT_KEYS_ENCRYPTION_KEY` rendrait les comptes existants indéchiffrables. Pour une rotation contrôlée :

1. Planifiez une courte maintenance et désactivez temporairement les modifications de comptes marchands et le traitement des paiements.
2. Dans un environnement serveur local protégé, définissez `DATABASE_URL_MIGRATIONS`, `MERCHANT_KEYS_ENCRYPTION_KEY_OLD` (clé actuelle) et `MERCHANT_KEYS_ENCRYPTION_KEY_NEW` (nouvelle clé aléatoire distincte). Ne mettez pas les clés de rotation dans Vercel.
3. Exécutez `npm run db:rotate-merchant-keys`. Le script relit et rechiffre chaque ligne dans une transaction; en cas d’échec, la transaction entière est annulée et les valeurs ne sont jamais écrites dans la sortie.
4. Après le message de réussite, remplacez `MERCHANT_KEYS_ENCRYPTION_KEY` par la nouvelle clé dans Vercel et `.env.local`, redéployez, puis retirez les deux variables temporaires.
5. Vérifiez le déchiffrement d’un compte marchand de test avant de rouvrir les paiements. Conservez l’ancienne clé dans un coffre hors ligne jusqu’à la fin des vérifications; détruisez-la ensuite selon votre politique de secrets.

Si le script échoue, ne remplacez pas la clé active : corrigez la cause et relancez la rotation avec les deux clés originales.

## Fonctionnalités et sécurité

- `/signup`, `/login`, `/forgot-password`, `/reset-password` : Better Auth et e-mails Resend.
- `/create` : éditeur en quatre étapes, sauvegarde PostgreSQL et aperçu A4.
- `/devis/[id]` : document public, approbation, paiement client et reçus.
- `/dashboard` : indicateurs, historique, duplication et suppression.
- `/settings/paiements` : enregistrement chiffré du compte marchand de l’entreprise.
- `/admin` : vues globales réservées aux adresses vérifiées dans `ADMIN_EMAILS`.

Les brouillons sont privés; les routes de données appliquent l’identifiant propriétaire dans leurs requêtes. Le statut d’un document et d’un paiement est écrit par les routes serveur après validation; les données de statut venant du navigateur sont ignorées. Les identifiants de transaction KKiaPay sont uniques en base, et le webhook journalise les événements, vérifie le secret puis revérifie la transaction auprès du prestataire.

Les pages légales sont `/cgu`, `/confidentialite`, `/mentions-legales` et `/remboursement`. Complétez les champs entre crochets et faites valider les textes avant ouverture commerciale. La conformité DGI/MECeF demeure en cours de validation.

## Tests et contrôles

```bash
npm run typecheck
npm run lint
npm test
npm run test:webhook
npm run test:e2e
npm run build
```

Les tests unitaires couvrent les calculs, l’isolation entre utilisateurs, l’accès admin et l’impossibilité de forcer un statut. Le scénario Playwright simule KKiaPay Sandbox et ne nécessite pas de compte marchand réel.

## Suite d'integration PostgreSQL reelle

Cette suite utilise `pg` directement (aucun mock) et applique les migrations Drizzle au schema `public`. Par securite, le lanceur refuse toute cible dont le nom de base n'est pas exactement `devisflash_test` ou dont l'hote n'est pas local. Chaque lancement recree le schema public de cette base : utilisez exclusivement le conteneur jetable ci-dessous, jamais une base de developpement ou de production.

```powershell
docker compose -f compose.integration.yml up -d --wait
$env:DATABASE_URL_TEST = 'postgresql://devisflash_test:integration_only_password@127.0.0.1:55432/devisflash_test'
npm run test:integration
docker compose -f compose.integration.yml down
Remove-Item Env:DATABASE_URL_TEST
```

Le mot de passe Compose est factice et reserve au conteneur d'integration. La suite verifie les migrations et l'isolation proprietaire, l'unicite d'un identifiant KKiaPay, le trigger d'immutabilite de `admin_audit_log`, l'atomicite de l'ecriture audit/deblocage (y compris rollback) et la revocation des sessions dans une suspension. Elle ne contacte aucun fournisseur de paiement. `npm run verify` reste la suite locale rapide; `npm run test:integration` requiert Docker et le service PostgreSQL actif.