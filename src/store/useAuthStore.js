import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { supabase } from '../lib/supabaseClient';
import { auditLogger } from '../utils/auditLogger';
import { AUTH_CONFIG } from '../config/constants';
import { isSuperAdmin as isSuperAdminUser, normalizeRole } from '../utils/filterSuperAdmin';
import { useUtilisateursStore } from './useUtilisateursStore';
import { idbStorage } from '../lib/idbStorage';

const { TIMEOUT_INACTIVITE, AVERTISSEMENT_INACTIVITE } = AUTH_CONFIG;

// Authentification uniquement via Supabase Auth (session JWT réelle).
// Aucun mot de passe, hash ou contournement n'est stocké ni vérifié dans le navigateur.
export const useAuthStore = create(
  persist(
    (set, get) => ({
      utilisateurConnecte: null,
      derniereActivite: null,
      timeoutId: null,
      avertissementId: null,
      sessionExpirant: false,
      _hasHydrated: false,
      setHasHydrated: (state) => set({ _hasHydrated: state }),

      login: async (login, motDePasse) => {
        const identifiant = (login || '').trim();
        const mdp = motDePasse || '';
        if (!identifiant || !mdp) {
          return { success: false, message: 'Identifiant et mot de passe obligatoires' };
        }

        try {
          // 1. Retrouver l'email à partir du login / nom / email
          let email = identifiant.includes('@') ? identifiant.toLowerCase() : '';
          if (!email) {
            try {
              const { data, error } = await supabase.rpc('sika_login_email', { p_login: identifiant });
              if (!error && data) email = String(data).toLowerCase();
            } catch { /* fonction absente avant migration : fallback local ci-dessous */ }
            if (!email) {
              const localUser = useUtilisateursStore.getState().utilisateurs.find(
                (u) => u.login?.toLowerCase() === identifiant.toLowerCase() || u.nom?.toLowerCase() === identifiant.toLowerCase()
              );
              if (localUser?.email) email = localUser.email.toLowerCase();
            }
          }
          if (!email) {
            auditLogger.logConnexionEchec(identifiant);
            return { success: false, message: 'Identifiants incorrects ou compte inactif' };
          }

          // 2. Connexion Supabase Auth (mot de passe vérifié côté serveur)
          const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email,
            password: mdp,
          });
          if (authError || !authData?.user) {
            auditLogger.logConnexionEchec(identifiant);
            return { success: false, message: 'Identifiants incorrects ou compte inactif' };
          }

          const authUser = authData.user;

          // 3. Fiche utilisateur (rôle, actif) — lisible car la session est authentifiée
          let userRow = null;
          {
            const { data } = await supabase
              .from('utilisateurs')
              .select('*')
              .eq('auth_user_id', authUser.id)
              .maybeSingle();
            userRow = data;
          }
          if (!userRow) {
            const { data } = await supabase
              .from('utilisateurs')
              .select('*')
              .ilike('email', email)
              .maybeSingle();
            userRow = data;
          }
          if (!userRow) {
            await supabase.auth.signOut().catch(() => {});
            return { success: false, message: "Compte sans fiche utilisateur. Contactez l'administrateur." };
          }
          if (userRow.is_actif === false) {
            await supabase.auth.signOut().catch(() => {});
            return { success: false, message: "Votre compte est désactivé. Contactez l'administrateur." };
          }

          // Lier le compte Auth à la fiche si ce n'est pas encore fait
          if (!userRow.auth_user_id) {
            try {
              await supabase.from('utilisateurs').update({ auth_user_id: authUser.id }).eq('id', userRow.id);
            } catch { /* non bloquant */ }
          }

          const utilisateur = {
            id: userRow.id,
            nom: userRow.nom,
            login: userRow.login || (userRow.email ? userRow.email.split('@')[0] : ''),
            email: userRow.email || email,
            telephone: userRow.telephone || '',
            role: normalizeRole(userRow.role),
            actif: userRow.is_actif !== false,
            auth_user_id: authUser.id,
          };

          set({ utilisateurConnecte: utilisateur, derniereActivite: Date.now(), sessionExpirant: false });
          get().demarrerTimeout();
          auditLogger.logConnexion(utilisateur);

          return { success: true, utilisateur };
        } catch (err) {
          return { success: false, message: err?.message || 'Une erreur est survenue lors de la connexion' };
        }
      },

      // Vérifie qu'une vraie session Supabase existe encore (tente un refresh avant de conclure à l'absence de session)
      verifierSessionSupabase: async () => {
        try {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            return Boolean(get().utilisateurConnecte);
          }
          const { data, error } = await supabase.auth.getSession();
          let session = data?.session || null;

          if (!session || (session.expires_at && session.expires_at * 1000 - Date.now() < 5 * 60 * 1000)) {
            const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
            if (!refreshErr && refreshed?.session) {
              session = refreshed.session;
            }
          }

          if (!session && !error) {
            if (get().utilisateurConnecte) {
              set({ utilisateurConnecte: null, derniereActivite: null, sessionExpirant: false });
            }
            return false;
          }
          return Boolean(session || get().utilisateurConnecte);
        } catch {
          return Boolean(get().utilisateurConnecte);
        }
      },

      getUtilisateursVisibles: () => {
        return useUtilisateursStore.getState().getUtilisateurs();
      },

      isSuperAdmin: () => {
        const { utilisateurConnecte } = get();
        return isSuperAdminUser(utilisateurConnecte);
      },

      isAdmin: () => {
        const { utilisateurConnecte } = get();
        return isSuperAdminUser(utilisateurConnecte) ||
               normalizeRole(utilisateurConnecte?.role) === 'ADMIN';
      },

      logout: () => {
        const { timeoutId, avertissementId, utilisateurConnecte } = get();
        if (timeoutId) clearTimeout(timeoutId);
        if (avertissementId) clearTimeout(avertissementId);
        if (utilisateurConnecte) {
          auditLogger.logDeconnexion(utilisateurConnecte);
        }
        supabase.auth.signOut().catch(() => {});
        set({
          utilisateurConnecte: null,
          derniereActivite: null,
          timeoutId: null,
          avertissementId: null,
          sessionExpirant: false
        });
      },

      deconnexion: () => {
        get().logout();
      },

      updateActivite: () => {
        const { utilisateurConnecte } = get();
        if (utilisateurConnecte) {
          set({ derniereActivite: Date.now(), sessionExpirant: false });
        }
      },

      demarrerTimeout: () => {
        const { timeoutId, avertissementId } = get();
        if (timeoutId) clearTimeout(timeoutId);
        if (avertissementId) clearTimeout(avertissementId);
        set({ timeoutId: null, avertissementId: null, sessionExpirant: false });
      },

      verifierSession: () => {
        const { utilisateurConnecte } = get();
        return Boolean(utilisateurConnecte);
      }
    }),
    {
      name: 'sika_auth',
      storage: createJSONStorage(() => idbStorage),
      onRehydrateStorage: () => (state) => {
        state.setHasHydrated(true);
        // Ne garder l'utilisateur en mémoire que si une session Supabase valide existe
        setTimeout(() => { useAuthStore.getState().verifierSessionSupabase(); }, 0);
      },
      partialize: (state) => ({
        utilisateurConnecte: state.utilisateurConnecte,
        derniereActivite: state.derniereActivite
      })
    }
  )
);
