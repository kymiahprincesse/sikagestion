# Coolify + Supabase Deployment

## Objectif
Ce guide explique comment déployer `sikagestion` depuis Git vers Coolify en utilisant Supabase comme backend principal.

## Pourquoi Supabase
- Supabase fournit l'API de base de données, l'authentification et le temps réel.
- L'app utilise `@supabase/supabase-js` pour se connecter à Supabase.
- Pour que tout soit synchronisé et fonctionnel, configure les variables d'environnement Supabase correctement dans Coolify.

## Fichier de déploiement recommandé
Utilise le `Dockerfile` présent à la racine du projet. Coolify construira l'application avec ce Dockerfile.

### Dockerfile principal
- `FROM node:20-alpine AS builder`
- `RUN npm ci`
- `RUN npm run build`
- `FROM nginx:alpine`
- `COPY --from=builder /app/dist /usr/share/nginx/html`

## Variables d'environnement Coolify
Dans Coolify, ajoute ces variables dans la section `Environment Variables` et `Build Args`. Pour Vite, les variables `VITE_` doivent être disponibles au moment de la construction.

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
VITE_APP_URL=https://sikagestion2026.online
VITE_APP_VERSION=1.0.0
VITE_DEBUG_MODE=false
VITE_ENABLE_OFFLINE_MODE=true
```

### Remarques importantes (mise à jour 29/12/2026)
- `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont obligatoires.
- **Tout ce qui commence par `VITE_` est public** : ne jamais mettre de clé secrète dans ces variables.
- Les variables `VITE_SUPABASE_SERVICE_ROLE`, `VITE_SUPER_ADMIN_*`, `VITE_SIKA_SALT` et `VITE_SIKA_MGMT_SECRET` sont **supprimées** : les retirer de Coolify.
- La gestion des utilisateurs passe par la fonction Edge Supabase `manage-users` (la clé service_role reste côté Supabase).
- La connexion passe uniquement par Supabase Auth (pas de mot de passe ni de hash dans le navigateur).
- Si tu modifies une variable `VITE_...`, tu dois redéployer l'image.

## Variante Supabase recommandée
1. Crée un projet Supabase.
2. Active Auth et récupère les clés au niveau de `Project Settings → API Keys`.
3. Initialise les tables et règles RLS nécessaires.
4. Vérifie les tables `utilisateurs`, `clients`, `fournisseurs`, `factures`, `encaissements`, `devis`, `journal`, etc.
5. Configure Supabase Edge Functions ou les secrets côté serveur si tu as besoin d'actions admin sécurisées.

## Déploiement Coolify
1. Connecte le dépôt Git à Coolify.
2. Sélectionne la branche `main`.
3. Utilise le `Dockerfile` de la racine.
4. Ajoute les `Build Args` suivants :
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_URL`
   - `VITE_APP_VERSION`
   - `VITE_DEBUG_MODE`
5. Ajoute les mêmes variables en `Environment Variables` si tu veux les conserver dans le conteneur runtime.
6. Déploie et vérifie que le service est en ligne.

## Validation après déploiement
- Ouvre l'URL de service Coolify.
- Vérifie que l'app se charge sans erreur.
- Connecte-toi avec Supabase Auth si l'authentification est activée.
- Vérifie les logs de build si la construction échoue.

## Conseils pour un déploiement propre
- Ne commite jamais tes clés secrètes.
- Utilise `.env.example` pour documenter les variables nécessaires.
- Garde `node_modules/`, `dist/` et les fichiers `.env` exclus du dépôt Git.
- Redéploie après tout changement de configuration Supabase ou de variables d'environnement.

## En résumé
- Le déploiement Coolify fonctionne avec le `Dockerfile` existant.
- Le backend doit être Supabase pour une synchronisation réelle.
- La réussite dépend de la configuration correcte de `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.
- Garde la branche Git propre et déployable.
