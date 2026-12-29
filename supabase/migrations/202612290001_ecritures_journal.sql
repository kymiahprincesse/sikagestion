-- SIKAGESTION — 29/12/2026
-- Étape 1 : table manquante `ecritures_journal` (cause de l'erreur 404 PGRST205)
-- À exécuter dans Supabase → SQL Editor (ou via la CLI Supabase).

create table if not exists public.ecritures_journal (
  id uuid primary key default gen_random_uuid(),
  date date not null default current_date,
  piece_comptable text,
  type text,
  compte_debit text,
  compte_credit text,
  montant_debit numeric default 0,
  montant_credit numeric default 0,
  libelle text,
  notes text,
  date_creation timestamptz default now()
);

create index if not exists idx_ecritures_journal_date on public.ecritures_journal (date desc);
