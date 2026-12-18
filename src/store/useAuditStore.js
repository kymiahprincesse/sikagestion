import { create } from 'zustand';
import { supabase } from '../lib/supabaseClient';
import { SUPER_ADMIN_ID, SUPER_ADMIN_LOGIN, SUPER_ADMIN_EMAIL, AUDIT_ACTIONS, AUDIT_MODULES } from '../config/auditConfig';
import { generateSecureId } from '../utils/format';

export const ACTIONS_AUDIT  = AUDIT_ACTIONS;
export const MODULES_AUDIT  = AUDIT_MODULES;

export function calculerEcartFinancier(avant, apres) {
  if (!avant || !apres) return 0;
  const b1 = avant.budgetTotal || avant.budget || avant.montantTotal || 0;
  const b2 = apres.budgetTotal  || apres.budget  || apres.montantTotal  || 0;
  return b2 - b1;
}

export function getActionLabel(action) {
  const labels = {
    CONNEXION: 'Connexion',
    DECONNEXION: 'Déconnexion',
    CONNEXION_ECHEC: 'Connexion échouée',
    SESSION_EXPIREE: 'Session expirée',
    AJOUT: 'Ajout',
    MODIFICATION: 'Modification',
    SUPPRESSION: 'Suppression',
    VISUALISATION: 'Visualisation',
    IMPRESSION: 'Impression',
    EXPORT_PDF: 'Export PDF',
    EXPORT_EXCEL: 'Export Excel',
    IMPORT: 'Import',
    CHANGEMENT_MDP: 'Changement MDP',
    RESET_MDP: 'Reset MDP',
    ACTIVATION_USER: 'Activation utilisateur',
    DESACTIVATION_USER: 'Désactivation utilisateur',
    CONVERSION_DEVIS: 'Conversion devis',
    PAIEMENT_FACTURE: 'Paiement facture',
    CLOTURE_JOURNAL: 'Clôture journal',
    PLANNING_UPDATE: 'Mise à jour planning',
    ALERTE_BUDGET:   'Alerte budget',
  };
  return labels[action] || action;
}

export function getModuleLabel(module) {
  return AUDIT_MODULES[module] || module;
}

export function genererResume(log) {
  if (log.details) return log.details;
  if (log.cible) return log.cible;
  return `${getActionLabel(log.action || '')} — ${getModuleLabel(log.module || '')}`;
}

function maskSuperAdmin(logs) {
  return logs.filter(l =>
    l.userId !== SUPER_ADMIN_ID &&
    l.userLogin !== SUPER_ADMIN_LOGIN &&
    l.userEmail !== SUPER_ADMIN_EMAIL
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hydrateAuditRow(row) {
  const d = (row.details && typeof row.details === 'object') ? row.details : {};
  const ts = d.timestamp || row.date_creation || new Date().toISOString();
  const dt = new Date(ts);
  return {
    id: row.id,
    action: row.action || '',
    module: d.module || row.module || '',
    utilisateur: d.utilisateur || d.userNom || d.userLogin || '',
    userId: d.userId || row.utilisateur_id || null,
    userNom: d.userNom || d.utilisateur || '',
    userLogin: d.userLogin || '',
    userRole: d.userRole || '',
    cible: d.cible || '',
    details: typeof d.details === 'string' ? d.details : (typeof row.details === 'string' ? row.details : ''),
    metadata: d.metadata || {},
    avant: d.avant || null,
    apres: d.apres || null,
    impactFinancier: d.impactFinancier ?? null,
    ipAddress: d.ipAddress || 'N/A',
    userAgent: d.userAgent || '',
    timestamp: ts,
    dateJour: d.dateJour || dt.toLocaleDateString('fr-FR'),
    heureExacte: d.heureExacte || dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

export const useAuditStore = create((set, get) => ({
  logs: [],
  loading: false,
  error: null,

  logAction: async ({
    module,
    action,
    utilisateur,
    cible = '',
    details = '',
    metadata = {},
    avant = null,
    apres = null,
    impactFinancier = null,
  }) => {
    if (
      utilisateur?.id === SUPER_ADMIN_ID ||
      utilisateur?.login === SUPER_ADMIN_LOGIN ||
      utilisateur?.email === SUPER_ADMIN_EMAIL
    ) return;

    const now = new Date();
    const nowIso = now.toISOString();
    const detailsPayload = {
      module: module || '',
      utilisateur: utilisateur?.nom || utilisateur?.login || '',
      userId: utilisateur?.id || null,
      userNom: utilisateur?.nom || '',
      userLogin: utilisateur?.login || '',
      userRole: utilisateur?.role || '',
      cible: cible || '',
      details: details || '',
      metadata: metadata || {},
      avant: avant || null,
      apres: apres || null,
      impactFinancier: impactFinancier !== null ? impactFinancier : null,
      ipAddress: await getClientIP(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      timestamp: nowIso,
      dateJour: now.toLocaleDateString('fr-FR'),
      heureExacte: now.toLocaleTimeString('fr-FR', {
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      }),
    };

    const dbRow = {
      utilisateur_id: (utilisateur?.id && UUID_RE.test(String(utilisateur.id))) ? utilisateur.id : null,
      action: action || 'ACTION',
      details: detailsPayload,
      date_creation: nowIso,
    };

    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .insert([dbRow])
        .select()
        .single();
      if (error) throw error;
      if (data) {
        const hydrated = hydrateAuditRow(data);
        set(state => ({ logs: [hydrated, ...state.logs] }));
      }
    } catch (e) {
      console.warn('[Audit] Échec stockage Supabase:', e.message);
      const fallback = hydrateAuditRow({ ...dbRow, id: generateSecureId('LOG') });
      set(state => ({ logs: [fallback, ...state.logs] }));
    }
  },

  fetchLogs: async (filtres = {}) => {
    set({ loading: true, error: null });
    try {
      let query = supabase
        .from('audit_logs')
        .select('*')
        .order('date_creation', { ascending: false })
        .limit(500);

      if (filtres.action)      query = query.eq('action', filtres.action);
      if (filtres.dateDebut)   query = query.gte('date_creation', filtres.dateDebut);
      if (filtres.dateFin)     query = query.lte('date_creation', filtres.dateFin + 'T23:59:59');

      const { data, error } = await query;
      if (error) throw error;
      let hydrated = maskSuperAdmin((data || []).map(hydrateAuditRow));
      if (filtres.module) hydrated = hydrated.filter(l => l.module === filtres.module);
      if (filtres.userId) hydrated = hydrated.filter(l => l.userId === filtres.userId);
      set({ logs: hydrated, loading: false });
    } catch (err) {
      console.warn('[Audit] Erreur fetch Supabase:', err?.message);
      set({ logs: [], loading: false, error: err?.message || null });
    }
  },

  clearLogs: async () => {
    await supabase.from('audit_logs').delete().not('id', 'is', null);
    set({ logs: [] });
  },

  addLog: (...args) => {
    let params;
    if (typeof args[0] === 'string') {
      params = {
        module:      args[1] || '',
        action:      args[0] || '',
        utilisateur: null,
        cible:       args[2] != null ? String(args[2]) : '',
        details:     args[3] || '',
      };
    } else {
      params = args[0] || {};
    }
    if (typeof params.utilisateur === 'string') {
      const nom = params.utilisateur;
      params = { ...params, utilisateur: { nom, login: nom.toLowerCase().replace(/\s+/g, '.'), role: 'UTILISATEUR' } };
    }
    return get().logAction(params);
  },

  clearOldLogs: async () => {
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 6);
    const cutoffISO = cutoff.toISOString();
    await supabase.from('audit_logs').delete().lt('date_creation', cutoffISO);
    set(state => ({ logs: state.logs.filter(l => (l.timestamp || '') >= cutoffISO) }));
  },
}));

async function getClientIP() {
  try {
    const r = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(2000) });
    const d = await r.json();
    return d.ip || 'N/A';
  } catch { return 'N/A'; }
}
