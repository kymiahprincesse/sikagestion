import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFacturesStore } from '../store/useFacturesStore'
import { useDevisStore } from '../store/useDevisStore'
import { useAOStore } from '../store/useAOStore'
import { usePlanificationStore } from '../store/usePlanificationStore'
import { useCaisseStore } from '../store/useCaisseStore'
import { useAuthStore } from '../store/useAuthStore'
import { useAuditStore } from '../store/useAuditStore'
import { Activity } from 'lucide-react'
import { useClientsStore } from '../store/useClientsStore'
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, AreaChart } from 'recharts'
import { TrendingUp, DollarSign, FileText, AlertTriangle, CheckCircle, Clock, Users, Award, Sparkles } from 'lucide-react'
import { formatFCFA } from '../utils/format'
import { isDevisEnAttente, isDevisVisibleDansListe } from '../utils/devisStatus'
import BackendStatusIndicator from '../components/BackendStatusIndicator'
import SyncButton from '../components/SyncButton'

export default function DashboardEnhanced() {
  const navigate = useNavigate()

  const factures = useFacturesStore(state => state.factures || [])
  const devis = useDevisStore(state => state.devis || [])
  const appelsDoffres = useAOStore(state => state.appelsDoffres || [])
  const projets = usePlanificationStore(state => state.projets || [])
  const clients = useClientsStore(state => state.clients || [])
  const soldeCaisse = useCaisseStore(state => state.soldeCaisse || 0)
  const getStatistiquesFactures = useFacturesStore(state => state.getStatistiques)
  const getStatistiquesAO = useAOStore(state => state.getStatistiques)
  const utilisateurConnecte = useAuthStore(state => state.utilisateurConnecte)
  const logs = useAuditStore(state => state.logs || [])
  const recentLogs = useMemo(() => logs.slice(0, 5), [logs]) // Top 5 actions


  const statsFactures = useMemo(() => {
    if (typeof getStatistiquesFactures === 'function') return getStatistiquesFactures(factures)
    return { payees: 0, partielles: 0, impayees: 0 }
  }, [getStatistiquesFactures, factures])

  const statsAO = useMemo(() => {
    if (typeof getStatistiquesAO === 'function') return getStatistiquesAO(appelsDoffres)
    return { aChiffrer: 0, enAttente: 0, soumis: 0, gagne: 0, perdu: 0 }
  }, [getStatistiquesAO, appelsDoffres])

  // Déduplication stricte des clients et devis pour éviter tout doublon dans les KPI
  const clientsUniques = useMemo(() => {
    const seen = new Set()
    return clients.filter((c) => {
      const key = (c.nom || c.raisonSociale || String(c.id || '')).trim().toUpperCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [clients])

  const devisUniques = useMemo(() => {
    const seen = new Set()
    return devis.filter((d) => {
      if (!isDevisVisibleDansListe(d)) return false
      const key = (d.numero || d.reference || String(d.id || '')).trim().toUpperCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [devis])

  const moisCourant = useMemo(() => {
    const now = new Date()
    const prefixe = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const libelle = now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    return { prefixe, libelle }
  }, [])

  const devisDuMois = useMemo(() => {
    return devisUniques
      .filter((d) => {
        const dt = String(d.dateDevis || d.date || d.dateCreation || '')
        return dt.startsWith(moisCourant.prefixe)
      })
      .sort((a, b) => String(b.dateDevis || b.date || '').localeCompare(String(a.dateDevis || a.date || '')))
  }, [devisUniques, moisCourant.prefixe])

  const topClientsDuMois = useMemo(() => {
    const parClient = new Map()
    devisDuMois.forEach((d) => {
      if (d.statut === 'ANNULE') return
      const clientObj = clientsUniques.find((c) => c.id === d.clientId)
      const nom = (clientObj?.nom || d.clientNom || '').trim()
      if (!nom) return
      const cle = nom.toUpperCase()
      if (!parClient.has(cle)) {
        parClient.set(cle, { nom, montantTTC: 0, nbDevis: 0 })
      }
      const entry = parClient.get(cle)
      entry.montantTTC += Number(d.montantTTC || d.montantTotal || 0)
      entry.nbDevis += 1
    })
    return Array.from(parClient.values())
      .sort((a, b) => b.montantTTC - a.montantTTC || b.nbDevis - a.nbDevis)
      .slice(0, 3)
  }, [devisDuMois, clientsUniques])

  const clientDuMois = topClientsDuMois[0] || null

  // Statistiques globales
  const stats = useMemo(() => {
    const totalCA = factures.reduce((sum, f) => sum + (f.montantTTC || 0), 0)
    const totalEncaisse = factures.reduce((sum, f) => sum + (f.montantEncaisse || 0), 0)
    const tauxEncaissement = totalCA > 0 ? (totalEncaisse / totalCA) * 100 : 0
    const montantDevisMois = devisDuMois.reduce((sum, d) => sum + Number(d.montantTTC || d.montantTotal || 0), 0)

    return {
      totalCA,
      totalEncaisse,
      totalRestant: totalCA - totalEncaisse,
      tauxEncaissement,
      nbFactures: factures.length,
      nbDevis: devisUniques.length,
      nbDevisMois: devisDuMois.length,
      montantDevisMois,
      nbDevisEnAttente: devisUniques.filter(d => isDevisEnAttente(d.statut)).length,
      nbAO: appelsDoffres.length,
      nbProjets: projets.length,
      nbClients: clientsUniques.length,
      soldeCaisse: soldeCaisse || 0
    }
  }, [factures, devisUniques, devisDuMois, appelsDoffres, projets, clientsUniques, soldeCaisse])

  // Évolution CA par mois (6 derniers mois glissants)
  const evolutionCA = useMemo(() => {
    const NOMS_MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
    const now = new Date()
    const derniersMois = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
      return {
        label: NOMS_MOIS[d.getMonth()],
        prefixe: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      }
    })

    return derniersMois.map(({ label, prefixe }) => {
      const facturesMois = factures.filter(f => f.date?.startsWith(prefixe) || f.dateDepot?.startsWith(prefixe))
      const ca = facturesMois.reduce((sum, f) => sum + (f.montantTTC || 0), 0)
      const encaisse = facturesMois.reduce((sum, f) => sum + (f.montantPaye || 0), 0)
      return { mois: label, CA: ca, Encaissé: encaisse }
    })
  }, [factures])

  // Répartition factures par statut
  const repartitionFactures = useMemo(() => {
    return [
      { name: 'Payées', value: statsFactures.payees, color: 'var(--color-success)' },
      { name: 'Partielles', value: statsFactures.partielles, color: 'var(--color-accent)' },
      { name: 'Impayées', value: statsFactures.impayees, color: 'var(--color-accent)' }
    ]
  }, [statsFactures])

  // Top 5 clients par CA
  const topClients = useMemo(() => {
    const clientsCA = {}
    factures.forEach(f => {
      if (!clientsCA[f.clientId]) {
        const client = clients.find(c => c.id === f.clientId)
        clientsCA[f.clientId] = {
          nom: client?.nom || 'Inconnu',
          ca: 0
        }
      }
      clientsCA[f.clientId].ca += f.montantTTC || 0
    })

    return Object.values(clientsCA)
      .sort((a, b) => b.ca - a.ca)
      .slice(0, 5)
  }, [factures, clients])

  // Répartition AO par statut
  const repartitionAO = useMemo(() => {
    return [
      { name: 'À chiffrer', value: statsAO.aChiffrer, color: 'var(--color-primary)' },
      { name: 'En attente', value: statsAO.enAttente, color: 'var(--color-accent)' },
      { name: 'Soumis', value: statsAO.soumis, color: '#9C27B0' },
      { name: 'Gagné', value: statsAO.gagne, color: 'var(--color-success)' },
      { name: 'Perdu', value: statsAO.perdu, color: 'var(--color-accent)' }
    ]
  }, [statsAO])

  const tickFormatterMillions = useMemo(() => (value) => (typeof value === 'number' && isFinite(value)) ? `${(value / 1000000).toFixed(0)}M` : '0M', [])
  const tooltipFormatterFCFA = useMemo(() => (value) => formatFCFA(value), [])

  // Évolution réelle du CA du mois par rapport au mois précédent (plus de valeur figée)
  const evolutionMensuelle = useMemo(() => {
    const now = new Date()
    const prefixe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const caDuMois = (p) => factures
      .filter((f) => String(f.date || f.dateDepot || '').startsWith(p))
      .reduce((sum, f) => sum + (Number(f.montantTTC) || 0), 0)
    const caCourant = caDuMois(prefixe(now))
    const caPrecedent = caDuMois(prefixe(new Date(now.getFullYear(), now.getMonth() - 1, 1)))
    if (caPrecedent <= 0) {
      return {
        positif: true,
        texte: caCourant > 0 ? 'Premier mois de chiffre d\'affaires' : 'Aucune facture ce mois'
      }
    }
    const pct = ((caCourant - caPrecedent) / caPrecedent) * 100
    return {
      positif: pct >= 0,
      texte: `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs mois dernier`
    }
  }, [factures])



  return (
    <div className="space-y-6">
      {/* HEADER avec Horloge */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold" style={{ color: 'var(--color-primary)' }}>Tableau de Bord</h1>
          <p className="text-lg mt-2" style={{ color: 'var(--color-primary)' }}>Vue d'ensemble de votre activité SIKA INDUSTRIE</p>
        </div>
        <div className="flex items-center justify-start lg:justify-end">
          <SyncButton />
        </div>
      </div>

            {/* SYNTHÈSE INTELLIGENTE */}
      <div className="glass-panel p-6 rounded-xl shadow-lg mb-6 border-l-4" style={{ borderColor: 'var(--color-accent)', background: 'linear-gradient(to right, rgba(230,0,0,0.05), transparent)' }}>
        <h3 className="text-xl font-bold flex items-center gap-2" style={{ color: 'var(--color-primary)' }}>
          <Sparkles size={22} style={{ color: 'var(--color-accent)' }} /> Synthèse Intelligente de la Semaine
        </h3>
        <p className="text-slate-600 mt-2 text-sm">
          Félicitations, vos indicateurs sont stables. Vous avez <strong>{statsFactures.impayees} factures en attente</strong> de paiement. La priorité aujourd'hui est de suivre les <strong>{statsAO.aChiffrer} appels d'offres</strong> en cours pour maximiser le Chiffre d'Affaires du mois.
        </p>
      </div>

      {/* KPIs PRINCIPAUX */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-slide-in">
        <div className="glass-panel p-6 rounded-xl shadow-lg border-l-4 glow-blue hover:shadow-md transition-shadow duration-300 cursor-pointer" style={{ borderColor: 'var(--color-primary)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Chiffre d'Affaires</p>
              <p className="text-2xl font-bold mt-2" style={{ color: 'var(--color-primary)' }}>
                {formatFCFA(stats.totalCA)}
              </p>
              <p className="text-xs mt-1.5 font-medium" style={{ color: evolutionMensuelle.positif ? 'var(--color-success)' : 'var(--color-accent)' }}>
                <TrendingUp size={14} className="inline mr-1" />
                {evolutionMensuelle.texte}
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center shadow-inner" style={{ backgroundColor: 'var(--color-surface-muted)' }}>
              <DollarSign size={24} style={{ color: 'var(--color-primary)' }} />
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 rounded-xl shadow-lg border-l-4 glow-blue hover:shadow-md transition-shadow duration-300 cursor-pointer" style={{ borderColor: 'var(--color-success)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Encaissé</p>
              <p className="text-2xl font-bold mt-2" style={{ color: 'var(--color-primary)' }}>
                {formatFCFA(stats.totalEncaisse)}
              </p>
              <p className="text-xs mt-1.5 font-medium" style={{ color: 'var(--color-success)' }}>
                {stats.tauxEncaissement.toFixed(1)}% du CA
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center shadow-inner" style={{ backgroundColor: '#E8F5E9' }}>
              <CheckCircle size={24} style={{ color: 'var(--color-success)' }} />
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 rounded-xl shadow-lg border-l-4 glow-blue hover:shadow-md transition-shadow duration-300 cursor-pointer" style={{ borderColor: 'var(--color-accent)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Reste à Encaisser</p>
              <p className="text-2xl font-bold mt-2" style={{ color: 'var(--color-primary)' }}>
                {formatFCFA(stats.totalRestant)}
              </p>
              <p className="text-xs mt-1.5 font-medium" style={{ color: 'var(--color-accent)' }}>
                {statsFactures.impayees} factures impayées
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center shadow-inner" style={{ backgroundColor: 'var(--color-accent-light)' }}>
              <Clock size={24} style={{ color: 'var(--color-accent)' }} />
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 rounded-xl shadow-lg border-l-4 glow-blue hover:shadow-md transition-shadow duration-300 cursor-pointer" style={{ borderColor: '#9C27B0' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Solde Caisse</p>
              <p className="text-2xl font-bold mt-2" style={{ color: 'var(--color-primary)' }}>
                {formatFCFA(stats.soldeCaisse)}
              </p>
              <p className="text-xs mt-1.5 font-medium" style={{ color: 'var(--color-primary)' }}>
                Disponible immédiatement
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center shadow-inner" style={{ backgroundColor: '#F3E5F5' }}>
              <FileText size={24} style={{ color: '#9C27B0' }} />
            </div>
          </div>
        </div>
      </div>

      {/* INDICATEUR BACKEND (compact, sous les KPI) */}
      <div className="glass-panel rounded-[var(--radius-ui)] border border-border px-4 py-3">
        <BackendStatusIndicator variant="compact" />
      </div>

      {/* STATISTIQUES RAPIDES */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div
          onClick={() => navigate('/clients')}
          className="glass-panel p-4 rounded-[var(--radius-ui)] border border-border border-t-2 hover:bg-navyClair/40 transition-colors cursor-pointer flex flex-col justify-between"
          style={{ borderTopColor: 'var(--color-primary)' }}
        >
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500 flex items-center gap-1.5">
            <Users size={14} /> Clients
          </p>
          <p className="text-2xl font-extrabold mt-1 tabular-nums" style={{ color: 'var(--color-primary)' }}>{stats.nbClients}</p>
        </div>

        <div
          onClick={() => navigate('/devis/liste')}
          className="glass-panel p-4 rounded-[var(--radius-ui)] border border-border border-t-2 hover:bg-navyClair/40 transition-colors cursor-pointer flex flex-col justify-between"
          style={{ borderTopColor: 'var(--color-accent)' }}
        >
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500">Devis du mois</p>
          <div className="mt-1">
            <p className="text-2xl font-extrabold tabular-nums" style={{ color: 'var(--color-accent)' }}>{stats.nbDevisMois}</p>
            <p className="text-[11px] font-semibold text-slate-500 truncate tabular-nums">{formatFCFA(stats.montantDevisMois)}</p>
          </div>
        </div>

        <div
          onClick={() => navigate('/clients')}
          className="glass-panel p-4 rounded-[var(--radius-ui)] border border-border border-t-2 hover:bg-navyClair/40 transition-colors cursor-pointer flex flex-col justify-between"
          style={{ borderTopColor: 'var(--color-success)' }}
          title={clientDuMois ? `${clientDuMois.nom} — ${formatFCFA(clientDuMois.montantTTC)}` : 'Aucun devis ce mois'}
        >
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500 flex items-center gap-1">
            <Award size={14} style={{ color: 'var(--color-success)' }} /> Client du mois
          </p>
          <div className="mt-1 min-w-0">
            <p className="text-sm font-extrabold truncate" style={{ color: 'var(--color-primary)' }}>
              {clientDuMois ? clientDuMois.nom : '—'}
            </p>
            <p className="text-[11px] font-semibold tabular-nums truncate" style={{ color: 'var(--color-success)' }}>
              {clientDuMois ? `${clientDuMois.nbDevis} devis · ${formatFCFA(clientDuMois.montantTTC)}` : 'Aucun devis'}
            </p>
          </div>
        </div>

        <div
          onClick={() => navigate('/devis/liste')}
          className="glass-panel p-4 rounded-[var(--radius-ui)] border border-border border-t-2 hover:bg-navyClair/40 transition-colors cursor-pointer flex flex-col justify-between"
          style={{ borderTopColor: 'var(--color-primary)' }}
        >
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500">Total Devis</p>
          <p className="text-2xl font-extrabold mt-1 tabular-nums" style={{ color: 'var(--color-primary)' }}>{stats.nbDevis}</p>
        </div>

        <div
          onClick={() => navigate('/planification')}
          className="glass-panel p-4 rounded-[var(--radius-ui)] border border-border border-t-2 hover:bg-navyClair/40 transition-colors cursor-pointer flex flex-col justify-between"
          style={{ borderTopColor: 'var(--color-primary)' }}
        >
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500">Projets</p>
          <p className="text-2xl font-extrabold mt-1 tabular-nums" style={{ color: 'var(--color-primary)' }}>{stats.nbProjets}</p>
        </div>

        <div
          onClick={() => navigate('/ao')}
          className="glass-panel p-4 rounded-[var(--radius-ui)] border border-border border-t-2 hover:bg-navyClair/40 transition-colors cursor-pointer flex flex-col justify-between"
          style={{ borderTopColor: 'var(--color-primary)' }}
        >
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500">Appels d'Offres</p>
          <p className="text-2xl font-extrabold mt-1 tabular-nums" style={{ color: 'var(--color-primary)' }}>{stats.nbAO}</p>
        </div>
      </div>

      {/* FOCUS DU MOIS EN COURS : CLIENT DU MOIS & DEVIS DU MOIS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-panel rounded-[var(--radius-ui)] border border-border overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border flex items-center justify-between bg-navyClair/40">
            <h3 className="text-sm font-bold flex items-center gap-2 uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
              <Award size={16} style={{ color: 'var(--color-success)' }} />
              Client du mois ({moisCourant.libelle})
            </h3>
            <button
              type="button"
              onClick={() => navigate('/clients')}
              className="text-xs font-semibold px-2.5 py-1 rounded bg-navy text-white hover:bg-opacity-90 shrink-0"
            >
              Voir clients ({stats.nbClients})
            </button>
          </div>
          <div className="p-4">
            {topClientsDuMois.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun devis enregistré pour {moisCourant.libelle}.</p>
            ) : (
              <div className="divide-y divide-border">
                {topClientsDuMois.map((c, idx) => (
                  <div key={c.nom} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 text-white ${idx === 0 ? 'bg-vert' : 'bg-navy'}`}>
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-navy truncate">{c.nom}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{c.nbDevis} devis ce mois</p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-rouge whitespace-nowrap tabular-nums">
                      {formatFCFA(c.montantTTC)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-[var(--radius-ui)] border border-border overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border flex items-center justify-between bg-navyClair/40">
            <h3 className="text-sm font-bold flex items-center gap-2 uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
              <FileText size={16} style={{ color: 'var(--color-accent)' }} />
              Devis du mois ({stats.nbDevisMois})
            </h3>
            <button
              type="button"
              onClick={() => navigate('/devis/liste')}
              className="text-xs font-semibold px-2.5 py-1 rounded bg-rouge text-white hover:bg-opacity-90 shrink-0"
            >
              Tous les devis
            </button>
          </div>
          <div className="overflow-x-auto">
            {devisDuMois.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">Aucun devis émis pour {moisCourant.libelle}.</p>
            ) : (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-surfaceMuted text-navy border-b border-border">
                    <th className="px-3 py-2 text-left font-bold">N° Devis</th>
                    <th className="px-3 py-2 text-left font-bold">Client</th>
                    <th className="px-3 py-2 text-right font-bold">Montant TTC</th>
                    <th className="px-3 py-2 text-center font-bold">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {devisDuMois.slice(0, 5).map((d) => (
                    <tr key={d.id || d.numero} className="hover:bg-navyClair/30">
                      <td className="px-3 py-2 font-bold text-navy whitespace-nowrap">{d.numero}</td>
                      <td className="px-3 py-2 text-slate-700 max-w-[160px] truncate" title={d.clientNom}>{d.clientNom || '—'}</td>
                      <td className="px-3 py-2 text-right font-bold text-rouge whitespace-nowrap tabular-nums">
                        {formatFCFA(Number(d.montantTTC || d.montantTotal || 0))}
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold text-white ${
                          d.statut === 'VALIDE' ? 'bg-vert' : d.statut === 'ANNULE' ? 'bg-rouge' : 'bg-bleu'
                        }`}>
                          {d.statut || 'BROUILLON'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* GRAPHIQUES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Évolution CA */}
        <div className="glass-panel p-6 rounded-xl shadow-lg glow-blue hover:shadow-xl transition-all duration-300">
          <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--color-primary)' }}>Évolution du Chiffre d'Affaires</h3>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={evolutionCA}>
              <defs>
                <linearGradient id="colorCA" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                </linearGradient>
                <linearGradient id="colorEncaisse" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-success)" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="var(--color-success)" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-surface-muted)" />
              <XAxis dataKey="mois" stroke="var(--color-primary)" />
              <YAxis stroke="var(--color-primary)" tickFormatter={tickFormatterMillions} domain={[0, 'auto']} />
              <Tooltip formatter={tooltipFormatterFCFA} />
              <Legend />
              <Area type="monotone" dataKey="CA" stroke="var(--color-primary)" fillOpacity={1} fill="url(#colorCA)" />
              <Area type="monotone" dataKey="Encaissé" stroke="var(--color-success)" fillOpacity={1} fill="url(#colorEncaisse)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Répartition Factures */}
        <div className="glass-panel p-6 rounded-xl shadow-lg glow-blue hover:shadow-xl transition-all duration-300">
          <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--color-primary)' }}>Répartition des Factures</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={repartitionFactures}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                outerRadius={100}
                fill="#8884d8"
                dataKey="value"
              >
                {repartitionFactures.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Top 5 Clients */}
        <div className="glass-panel p-6 rounded-xl shadow-lg glow-blue hover:shadow-xl transition-all duration-300">
          <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--color-primary)' }}>Top 5 Clients par CA</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={topClients} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-surface-muted)" />
              <XAxis type="number" stroke="var(--color-primary)" tickFormatter={tickFormatterMillions} domain={[0, 'auto']} />
              <YAxis type="category" dataKey="nom" stroke="var(--color-primary)" width={100} />
              <Tooltip formatter={tooltipFormatterFCFA} />
              <Bar dataKey="ca" fill="var(--color-accent)" radius={[0, 8, 8, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Répartition AO */}
        <div className="glass-panel p-6 rounded-xl shadow-lg glow-blue hover:shadow-xl transition-all duration-300">
          <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--color-primary)' }}>Appels d'Offres par Statut</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={repartitionAO}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-surface-muted)" />
              <XAxis dataKey="name" stroke="var(--color-primary)" />
              <YAxis stroke="var(--color-primary)" domain={[0, 'auto']} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                {repartitionAO.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ALERTES ET ACTIONS RAPIDES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel p-6 rounded-xl shadow-lg glow-blue hover:shadow-xl transition-all duration-300">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2" style={{ color: 'var(--color-primary)' }}>
            <AlertTriangle size={20} style={{ color: 'var(--color-accent)' }} />
            Alertes et Notifications
          </h3>
          <div className="space-y-3">
            {statsFactures.impayees > 0 && (
              <div className="p-3.5 rounded-lg flex items-center justify-between transition-all duration-300 hover:shadow-md border-l-4 border-red-600 bg-red-500/10">
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full animate-pulse bg-red-600"></div>
                  <span className="font-medium text-slate-800" style={{ color: 'var(--color-primary)' }}>{statsFactures.impayees} facture(s) impayée(s)</span>
                </div>
                <button 
                  onClick={() => navigate('/factures')}
                  className="text-sm font-bold hover:underline py-1 px-3 rounded bg-red-600/10" 
                  style={{ color: 'var(--color-accent)' }}
                >
                  Voir →
                </button>
              </div>
            )}
            {statsAO.aChiffrer > 0 && (
              <div className="p-3.5 rounded-lg flex items-center justify-between transition-all duration-300 hover:shadow-md border-l-4 border-navy bg-navy/10">
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full animate-pulse bg-primary"></div>
                  <span className="font-medium text-slate-800" style={{ color: 'var(--color-primary)' }}>{statsAO.aChiffrer} AO à chiffrer</span>
                </div>
                <button 
                  onClick={() => navigate('/ao')}
                  className="text-sm font-bold hover:underline py-1 px-3 rounded bg-[var(--color-primary)]/10" 
                  style={{ color: 'var(--color-primary)' }}
                >
                  Voir →
                </button>
              </div>
            )}
            <div className="p-3.5 rounded-lg flex items-center justify-between border-l-4 border-[var(--color-success)] bg-[var(--color-success)]/10">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full bg-success"></div>
                <span className="font-medium text-slate-800" style={{ color: 'var(--color-primary)' }}>Tout est à jour !</span>
              </div>
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 rounded-xl shadow-lg glow-blue hover:shadow-xl transition-all duration-300">
          <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--color-primary)' }}>Actions Rapides</h3>
          <div className="grid grid-cols-2 gap-3">
            <button 
              onClick={() => navigate('/devis/liste')}
              className="p-4 rounded-xl text-left border border-slate-200/50 hover:border-slate-300 hover:shadow-md transition-shadow duration-300" 
              style={{ backgroundColor: 'var(--color-surface-muted)' }}
            >
              <p className="text-2xl mb-2">📋</p>
              <p className="font-semibold text-sm tracking-wide" style={{ color: 'var(--color-primary)' }}>Nouveau Devis</p>
            </button>
            <button 
              onClick={() => navigate('/factures')}
              className="p-4 rounded-xl text-left border border-slate-200/50 hover:border-slate-300 hover:shadow-md transition-shadow duration-300" 
              style={{ backgroundColor: 'var(--color-accent-light)' }}
            >
              <p className="text-2xl mb-2">🧾</p>
              <p className="font-semibold text-sm tracking-wide" style={{ color: 'var(--color-primary)' }}>Nouvelle Facture</p>
            </button>
            <button 
              onClick={() => navigate('/encaissements')}
              className="p-4 rounded-xl text-left border border-slate-200/50 hover:border-slate-300 hover:shadow-md transition-shadow duration-300" 
              style={{ backgroundColor: '#E8F5E9' }}
            >
              <p className="text-2xl mb-2">💰</p>
              <p className="font-semibold text-sm tracking-wide" style={{ color: 'var(--color-primary)' }}>Encaissement</p>
            </button>
            <button 
              onClick={() => navigate('/planification')}
              className="p-4 rounded-xl text-left border border-slate-200/50 hover:border-slate-300 hover:shadow-md transition-shadow duration-300" 
              style={{ backgroundColor: '#F3E5F5' }}
            >
              <p className="text-2xl mb-2">🚀</p>
              <p className="font-semibold text-sm tracking-wide" style={{ color: 'var(--color-primary)' }}>Nouveau Projet</p>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

