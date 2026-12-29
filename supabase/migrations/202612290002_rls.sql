-- SIKAGESTION — 29/12/2026
-- Étape 2 : sécurité des données (RLS)
-- Objectif : aucune donnée lisible ni modifiable sans session Supabase valide
-- (fini l'accès public avec la clé anon).
-- À exécuter APRÈS le déploiement de l'application connectée par Supabase Auth.
-- Prérequis : la table utilisateurs doit contenir `auth_user_id` (ou `email`) relié aux comptes Supabase Auth.

-- ─────────────────────────────────────────────────────────────
-- 1. Fonctions d'aide (SECURITY DEFINER : contournent RLS pour lire le rôle)
-- ─────────────────────────────────────────────────────────────
create or replace function public.sika_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select upper(u.role)
  from public.utilisateurs u
  where u.is_actif = true
    and (
      u.auth_user_id::text = auth.uid()::text
      or lower(u.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  limit 1
$$;

revoke all on function public.sika_current_role() from public;
grant execute on function public.sika_current_role() to authenticated;

create or replace function public.sika_has_role(variadic allowed text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.sika_current_role() = any(allowed), false)
$$;

revoke all on function public.sika_has_role(text[]) from public;
grant execute on function public.sika_has_role(text[]) to authenticated;

-- Contrôle de santé pour la page de connexion (accessible sans session, sans exposer de données)
create or replace function public.sika_healthcheck()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select true
$$;

grant execute on function public.sika_healthcheck() to anon, authenticated;

-- Retrouver l'email à partir du login (pour se connecter avec « komlan » au lieu de l'email)
create or replace function public.sika_login_email(p_login text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.email
  from public.utilisateurs u
  where u.is_actif = true
    and u.email is not null
    and (
      lower(u.email) = lower(trim(p_login))
      or lower(coalesce(u.login, '')) = lower(trim(p_login))
      or lower(u.nom) = lower(trim(p_login))
    )
  limit 1
$$;

revoke all on function public.sika_login_email(text) from public;
grant execute on function public.sika_login_email(text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2. Activer RLS partout + lecture pour tout utilisateur actif de l'application
-- ─────────────────────────────────────────────────────────────
do $$
declare
  t text;
  lus text[] := array[
    'clients','fournisseurs','projets','taches','ressources_hebdo',
    'devis','lignes_devis','appels_offres',
    'factures','lignes_factures','paiements_factures',
    'encaissements','mouvements_caisse','ecritures_journal',
    'stocks','utilisateurs'
  ];
begin
  foreach t in array lus loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "sika_read_authenticated" on public.%I', t);
      execute format(
        'create policy "sika_read_authenticated" on public.%I for select to authenticated using (public.sika_current_role() is not null)',
        t
      );
    end if;
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 3. Écriture par groupe de tables, selon la matrice des droits
-- ─────────────────────────────────────────────────────────────
do $$
declare
  grp record;
  t text;
begin
  for grp in
    select * from (values
      ('finance',    array['factures','lignes_factures','paiements_factures','encaissements','mouvements_caisse','ecritures_journal'], array['ADMIN','SUPER_ADMIN','COMPTABLE']),
      ('commercial', array['clients','devis','lignes_devis','appels_offres','fournisseurs'], array['ADMIN','SUPER_ADMIN','COMPTABLE','SECRETAIRE']),
      ('operations', array['projets','taches','ressources_hebdo'], array['ADMIN','SUPER_ADMIN','COMPTABLE','SECRETAIRE','TECHNICIEN']),
      ('stocks',     array['stocks'], array['ADMIN','SUPER_ADMIN','COMPTABLE','SECRETAIRE']),
      ('admin',      array['utilisateurs'], array['ADMIN','SUPER_ADMIN'])
    ) as g(nom, tables, roles)
  loop
    foreach t in array grp.tables loop
      if to_regclass('public.' || t) is not null then
        execute format('drop policy if exists "sika_write_%s" on public.%I', grp.nom, t);
        execute format(
          'create policy "sika_write_%s" on public.%I for all to authenticated '
          || 'using (public.sika_current_role() = any(%L::text[])) '
          || 'with check (public.sika_current_role() = any(%L::text[]))',
          grp.nom, t, grp.roles, grp.roles
        );
      end if;
    end loop;
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 4. Journal d'audit : lecture admin, écriture par tout utilisateur actif
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.audit_logs') is not null then
    execute 'alter table public.audit_logs enable row level security';
    execute 'drop policy if exists "sika_audit_insert" on public.audit_logs';
    execute 'create policy "sika_audit_insert" on public.audit_logs for insert to authenticated with check (public.sika_current_role() is not null)';
    execute 'drop policy if exists "sika_audit_admin" on public.audit_logs';
    execute 'create policy "sika_audit_admin" on public.audit_logs for select to authenticated using (public.sika_has_role(''ADMIN'',''SUPER_ADMIN''))';
    execute 'drop policy if exists "sika_audit_admin_write" on public.audit_logs';
    execute 'create policy "sika_audit_admin_write" on public.audit_logs for update to authenticated using (public.sika_has_role(''ADMIN'',''SUPER_ADMIN'')) with check (public.sika_has_role(''ADMIN'',''SUPER_ADMIN''))';
    execute 'drop policy if exists "sika_audit_admin_delete" on public.audit_logs';
    execute 'create policy "sika_audit_admin_delete" on public.audit_logs for delete to authenticated using (public.sika_has_role(''ADMIN'',''SUPER_ADMIN''))';
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 5. Retirer tous les droits de la clé publique anon sur les tables
-- ─────────────────────────────────────────────────────────────
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
