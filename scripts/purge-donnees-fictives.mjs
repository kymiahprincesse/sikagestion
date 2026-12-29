/**
 * PURGE DONNÉES FICTIVES - PRODUCTION
 * Supprime toutes les données de test de Supabase
 * Usage: node scripts/purge-donnees-fictives.mjs
 */

import { createClient } from '@supabase/supabase-js'

// Clés lues depuis l'environnement — ne jamais écrire de clé service_role dans le dépôt
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Définir SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY dans l environnement avant de lancer ce script.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

const TABLES_A_PURGER = [
  'mouvements_caisse',
  'encaissements',
  'factures',
  'devis',
  'appels_offres',
  'clients',
  'fournisseurs',
  'projets',
  'taches',
  'ressources_hebdo',
]

async function compterLignes(table) {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true })
  if (error) return `ERREUR: ${error.message}`
  return count
}

async function purgerTable(table) {
  const { error } = await supabase.from(table).delete().neq('id', 0)
  if (error) {
    // essai avec id non nul (uuid)
    const { error: err2 } = await supabase.from(table).delete().not('id', 'is', null)
    if (err2) return { ok: false, msg: err2.message }
  }
  return { ok: true }
}

async function main() {
  console.log('\n🚀 PURGE DES DONNÉES FICTIVES - SIKA GESTION PRODUCTION\n')
  console.log('='.repeat(55))

  // 1. Afficher le nombre de lignes avant purge
  console.log('\n📊 ÉTAT AVANT PURGE:')
  for (const table of TABLES_A_PURGER) {
    const n = await compterLignes(table)
    console.log(`  ${table}: ${n} ligne(s)`)
  }

  console.log('\n🗑  SUPPRESSION EN COURS...\n')

  // 2. Ordre important: d'abord les tables dépendantes
  const ordreSupp = [
    'encaissements',
    'mouvements_caisse',
    'taches',
    'ressources_hebdo',
    'factures',
    'devis',
    'appels_offres',
    'projets',
    'clients',
    'fournisseurs',
  ]

  for (const table of ordreSupp) {
    const avant = await compterLignes(table)
    if (avant === 0) {
      console.log(`  ✅ ${table}: déjà vide`)
      continue
    }
    const res = await purgerTable(table)
    if (res.ok) {
      console.log(`  ✅ ${table}: ${avant} ligne(s) supprimée(s)`)
    } else {
      console.log(`  ❌ ${table}: ${res.msg}`)
    }
  }

  // 3. Vérification finale
  console.log('\n📊 ÉTAT APRÈS PURGE:')
  for (const table of TABLES_A_PURGER) {
    const n = await compterLignes(table)
    const ok = n === 0 ? '✅' : '⚠️'
    console.log(`  ${ok} ${table}: ${n} ligne(s)`)
  }

  console.log('\n✅ PURGE TERMINÉE — L\'application est prête pour la PRODUCTION.\n')
  console.log('ℹ️  Les comptes utilisateurs (table "utilisateurs") sont conservés.')
  console.log('='.repeat(55) + '\n')
}

main().catch(err => {
  console.error('Erreur fatale:', err)
  process.exit(1)
})
