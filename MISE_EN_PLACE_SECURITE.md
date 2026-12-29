# Mise en place sécurité SIKAGESTION — 29/12/2026

Ce guide liste les étapes **dans l'ordre**. Le code du dépôt est déjà prêt.
Les étapes 1 à 3 se font dans ton compte Supabase (je n'ai pas tes accès).
Fais les étapes dans cet ordre pour ne rien casser.

---

## Étape 1 — Régénérer la clé `service_role` (URGENT)

L'ancienne clé est publique (elle était dans le JS du site).

1. Ouvre Supabase → ton projet (`bqxgcloykhzzzoqfgmlh`) → **Settings → API Keys**.
2. Dans la section `service_role` / `secret`, clique sur **Reveal** puis **Rotate / Regenerate**.
3. Copie la nouvelle valeur : elle servira seulement à l'étape 3 (secret serveur), jamais dans Coolify côté build.
4. Ne la mets dans aucun fichier du dépôt.

> Sans cette étape, la faille reste ouverte même après déploiement du nouveau code.

---

## Étape 2 — Créer la table manquante + activer la RLS

Supabase → **SQL Editor** → **New query** → colle le contenu des fichiers suivants et exécute dans cet ordre :

1. `supabase/migrations/202612290001_ecritures_journal.sql` (crée `ecritures_journal`).
2. `supabase/migrations/202612290002_rls.sql` (active RLS partout, crée les règles et les fonctions).

Points à vérifier avant d'exécuter le n°2 :

- Chaque utilisateur de la table `utilisateurs` doit avoir un compte **Supabase Auth** (Authentication → Users) et `is_actif = true`.
- La colonne `utilisateurs.auth_user_id` doit exister. Sinon :
  ```sql
  alter table public.utilisateurs add column if not exists auth_user_id uuid;
  ```
- Le lien se fait par `auth_user_id` ou par l'email (même email dans Auth et dans `utilisateurs`).
- Après cette étape, **sans session Supabase connectée, aucune table n'est lisible** (c'est le but).

---

## Étape 3 — Déployer la fonction Edge `manage-users`

La fonction est dans `supabase/functions/manage-users/index.ts`.
Elle garde la clé `service_role` côté serveur et vérifie que l'appelant est ADMIN actif.

Avec la CLI Supabase (sur un poste avec Node.js) :

```bash
supabase login
supabase link --project-ref bqxgcloykhzzzoqfgmlh
supabase secrets set APP_URL=https://sikagestion2026.online
supabase functions deploy manage-users
```

- `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement à la fonction par Supabase.
- Si la nouvelle clé `service_role` (étape 1) n'est pas celle par défaut : la définir avec
  `supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...`.
- Vérifier que `verify_jwt` n'est pas désactivé (par défaut activé) : la fonction vérifie aussi le rôle ADMIN elle-même.

Sans CLI : Supabase Dashboard → **Edge Functions → Deploy new function** → coller le contenu de `index.ts` → nom `manage-users`.

---

## Étape 4 — Configurer les URLs de réinitialisation

Supabase → **Authentication → URL Configuration** :

- **Site URL** : `https://sikagestion2026.online`
- **Redirect URLs** : ajouter `https://sikagestion2026.online/reset-password`

Cela permet le lien « Mot de passe oublié ? » (envoi d'un vrai e-mail par Supabase Auth).

---

## Étape 5 — Nettoyer Coolify puis redéployer le site

Dans Coolify → Environment Variables / Build Args, **supprimer** :

- `VITE_SUPABASE_SERVICE_ROLE`
- `VITE_SUPER_ADMIN_LOGIN`
- `VITE_SUPER_ADMIN_PASSWORD_HASH`
- `VITE_SIKA_SALT`
- `VITE_SIKA_MGMT_SECRET`

Garder : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_URL=https://sikagestion2026.online`, `VITE_APP_VERSION`, `VITE_DEBUG_MODE`.

Puis redéployer (le `Dockerfile` et `docker-compose.yml` du dépôt sont déjà à jour).
Le nouveau `nginx.conf` ajoute les en-têtes de sécurité.

---

## Étape 6 — Vérifications après déploiement

1. Se connecter avec email + mot de passe d'un compte Supabase Auth (ex. `komlan@sika-industrie.com`), ou avec le login (`komlan`) après l'étape 2.
2. Vérifier qu'un mauvais mot de passe est refusé (c'est Supabase qui vérifie).
3. Ouvrir le fichier JS du site et rechercher `service_role` → il ne doit plus rien y avoir.
4. Sans être connecté, ouvrir :
   `https://bqxgcloykhzzzoqfgmlh.supabase.co/rest/v1/utilisateurs?select=*` avec la clé anon → réponse `[]` (plus aucune donnée).
5. Journal de Caisse → « Journal Comptable » : plus d'erreur 404.
6. Page Utilisateurs : créer / modifier / supprimer passe par la fonction Edge.
7. Tester « Mot de passe oublié ? » → l'email arrive, le lien ouvre `/reset-password`.

---

## Retour arrière (si un problème bloque)

- Les étapes 1 et 3 ne cassent pas l'ancien site.
- L'étape 2 (RLS) est celle qui coupe l'accès public : si besoin, la désactiver table par table
  (`alter table public.<nom> disable row level security;`) le temps de corriger, puis la réactiver.
  Ne pas laisser la RLS désactivée durablement.
