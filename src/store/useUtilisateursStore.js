import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { supabase } from '../lib/supabaseClient';
import { logger } from '../utils/logger';
import { normalizeRole } from '../utils/filterSuperAdmin';
import { idbStorage } from '../lib/idbStorage';

// Gestion des utilisateurs via la fonction Edge `manage-users` (côté serveur).
// La clé service_role n'est JAMAIS présente dans le navigateur.
async function callManageUsers(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('manage-users', {
    body: { action, payload },
  });

  if (error) {
    let message = error.message || 'Erreur du serveur';
    try {
      const body = await error.context?.json?.();
      if (body?.error) message = body.error;
    } catch { /* réponse non JSON */ }
    const err = new Error(message);
    err.status = error.context?.status;
    throw err;
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}

function rowToUtilisateur(row) {
  const email = row.email || '';
  const fallbackLogin = email ? email.split('@')[0] : '';
  return {
    id: row.id,
    nom: row.nom || fallbackLogin || '',
    login: row.login || fallbackLogin || '',
    email,
    telephone: row.telephone || '',
    role: normalizeRole(row.role) || row.role || '',
    actif: row.is_actif ?? row.actif ?? true,
    auth_user_id: row.auth_user_id || null,
    permissions: row.permissions || null,
  };
}

export const useUtilisateursStore = create(
  persist(
    (set, get) => ({
      utilisateurs: [],

      fetchUtilisateurs: async () => {
        try {
          const { data, error } = await supabase
            .from('utilisateurs')
            .select('*')
            .order('id');
          if (error) {
            logger.error('fetchUtilisateurs error:', error.message);
            return;
          }
          if (!data) return;
          set({ utilisateurs: data.map((row) => rowToUtilisateur(row)) });
        } catch (err) {
          logger.error('fetchUtilisateurs:', err.message);
        }
      },

      // Fusion des lignes de la base (DataLoader / synchro forcée) en conservant les champs locaux
      mergeUtilisateursFromDb: (rows) => {
        if (!Array.isArray(rows) || rows.length === 0) return [];
        const localUsersMap = new Map(get().utilisateurs.map((u) => [u.id, u]));
        const mapped = rows.map((row) => {
          const local = localUsersMap.get(row.id);
          return { ...rowToUtilisateur(row), auth_user_id: row.auth_user_id || local?.auth_user_id || null };
        });
        set({ utilisateurs: mapped });
        return mapped;
      },

      getUtilisateurs: () => get().utilisateurs,

      getUtilisateurById: (id) => get().utilisateurs.find((u) => u.id === id),

      getUtilisateurByLogin: (login) => get().utilisateurs.find((u) => u.login === login),

      ajouterUtilisateur: async (utilisateur, currentUserRole) => {
        if (currentUserRole !== 'ADMIN' && currentUserRole !== 'SUPER_ADMIN') {
          return { success: false, message: `Permission refusée : rôle '${currentUserRole}' non autorisé. Seuls ADMIN et SUPER_ADMIN peuvent ajouter des utilisateurs.` };
        }

        const { utilisateurs } = get();
        if (utilisateur.email && utilisateurs.find((u) => u.email && u.email.toLowerCase() === utilisateur.email.toLowerCase())) {
          return { success: false, message: 'Cet email est déjà utilisé par un autre compte' };
        }
        if (!utilisateur.email) {
          return { success: false, message: 'Un email est requis pour créer le compte de connexion' };
        }

        const validRoles = ['ADMIN', 'COMPTABLE', 'SECRETAIRE', 'TECHNICIEN', 'USER', 'VIEWER', 'SUPER_ADMIN'];
        const roleToSend = normalizeRole(utilisateur.role) || 'TECHNICIEN';
        if (!validRoles.includes(roleToSend)) {
          return { success: false, message: `Rôle invalide : ${roleToSend}. Rôles acceptés : ${validRoles.join(', ')}` };
        }

        try {
          const response = await callManageUsers('create', {
            email: utilisateur.email,
            password: utilisateur.motDePasse,
            nom: utilisateur.nom,
            role: roleToSend,
            telephone: utilisateur.telephone || null,
          });
          const nouvelUtilisateur = rowToUtilisateur(response.user);
          nouvelUtilisateur.telephone = utilisateur.telephone || nouvelUtilisateur.telephone;
          set({ utilisateurs: [...get().utilisateurs, nouvelUtilisateur] });
          return { success: true, utilisateur: nouvelUtilisateur };
        } catch (err) {
          logger.error('ajouterUtilisateur error:', err);
          return { success: false, message: err.message || "Erreur lors de la création de l'utilisateur" };
        }
      },

      modifierUtilisateur: async (id, modifications) => {
        const { utilisateurs } = get();
        const index = utilisateurs.findIndex((u) => u.id === id);
        if (index === -1) return { success: false, message: 'Utilisateur non trouvé' };
        if (modifications.login && modifications.login !== utilisateurs[index].login) {
          if (utilisateurs.find((u) => u.login === modifications.login && u.id !== id)) {
            return { success: false, message: 'Ce login existe déjà' };
          }
        }
        if (modifications.email && modifications.email !== utilisateurs[index].email) {
          if (utilisateurs.find((u) => u.email && u.email.toLowerCase() === modifications.email.toLowerCase() && u.id !== id)) {
            return { success: false, message: "Cet email est déjà utilisé par un autre compte" };
          }
        }

        const updatedUser = {
          ...utilisateurs[index],
          ...modifications,
          nom: modifications.nom ?? utilisateurs[index].nom,
          login: modifications.login ?? utilisateurs[index].login,
          email: modifications.email ?? utilisateurs[index].email,
          telephone: modifications.telephone ?? utilisateurs[index].telephone ?? '',
          role: normalizeRole(modifications.role) || modifications.role || utilisateurs[index].role,
        };

        try {
          const { error } = await supabase.from('utilisateurs').update({
            nom: updatedUser.nom,
            login: updatedUser.login || null,
            email: updatedUser.email || null,
            role: updatedUser.role,
            telephone: updatedUser.telephone || null,
            is_actif: updatedUser.actif,
            permissions: updatedUser.permissions || null,
          }).eq('id', id);
          if (error) {
            // login ou permissions peuvent ne pas exister selon le schéma : réessayer sans ces colonnes
            const { error: retryError } = await supabase.from('utilisateurs').update({
              nom: updatedUser.nom,
              email: updatedUser.email || null,
              role: updatedUser.role,
              telephone: updatedUser.telephone || null,
              is_actif: updatedUser.actif,
            }).eq('id', id);
            if (retryError) {
              logger.error('Supabase modifierUtilisateur:', retryError.message);
              return { success: false, message: retryError.message || 'Erreur lors de la sauvegarde dans Supabase' };
            }
          }
        } catch (err) {
          logger.error('Erreur modifierUtilisateur:', err.message);
          return { success: false, message: err.message || 'Erreur lors de la sauvegarde' };
        }

        const modifies = [...utilisateurs];
        modifies[index] = updatedUser;
        set({ utilisateurs: modifies });

        return { success: true, utilisateur: updatedUser };
      },

      changerMotDePasse: async (id, _ancienMotDePasse, nouveauMotDePasse) => {
        const { utilisateurs } = get();
        const index = utilisateurs.findIndex((u) => u.id === id);
        if (index === -1) return { success: false, message: 'Utilisateur non trouvé' };
        if (!nouveauMotDePasse || nouveauMotDePasse.length < 8 || !/[A-Z]/.test(nouveauMotDePasse) || !/[a-z]/.test(nouveauMotDePasse) || !/[0-9]/.test(nouveauMotDePasse)) {
          return { success: false, message: 'Le mot de passe doit contenir au moins 8 caractères avec majuscule, minuscule et chiffre' };
        }

        const user = utilisateurs[index];
        try {
          if (user.auth_user_id) {
            await callManageUsers('update-password', {
              auth_user_id: user.auth_user_id,
              new_password: nouveauMotDePasse,
            });
          } else if (user.email) {
            const res = await callManageUsers('link-auth', {
              id: user.id,
              email: user.email,
              password: nouveauMotDePasse,
            });
            const modifies = [...get().utilisateurs];
            const i = modifies.findIndex((u) => u.id === id);
            if (i !== -1) {
              modifies[i] = { ...modifies[i], auth_user_id: res.user.auth_user_id };
              set({ utilisateurs: modifies });
              supabase.from('utilisateurs').update({ auth_user_id: res.user.auth_user_id }).eq('id', id).then(() => {}).catch(() => {});
            }
          } else {
            return { success: false, message: "Aucun email associé à cet utilisateur" };
          }
          return { success: true, message: 'Mot de passe modifié avec succès' };
        } catch (err) {
          return { success: false, message: err.message || 'Erreur lors du changement de mot de passe' };
        }
      },

      reinitialiserMotDePasse: async (id, nouveauMotDePasse) => {
        const { utilisateurs } = get();
        const index = utilisateurs.findIndex((u) => u.id === id);
        if (index === -1) return { success: false, message: 'Utilisateur non trouvé' };
        if (!nouveauMotDePasse || nouveauMotDePasse.length < 8 || !/[A-Z]/.test(nouveauMotDePasse) || !/[a-z]/.test(nouveauMotDePasse) || !/[0-9]/.test(nouveauMotDePasse)) {
          return { success: false, message: 'Le mot de passe doit contenir au moins 8 caractères avec majuscule, minuscule et chiffre' };
        }

        const user = utilisateurs[index];
        try {
          if (user.auth_user_id) {
            await callManageUsers('update-password', {
              auth_user_id: user.auth_user_id,
              new_password: nouveauMotDePasse,
            });
          } else if (user.email) {
            const res = await callManageUsers('link-auth', {
              id: user.id,
              email: user.email,
              password: nouveauMotDePasse,
            });
            const modifies = [...get().utilisateurs];
            const i = modifies.findIndex((u) => u.id === id);
            if (i !== -1) {
              modifies[i] = { ...modifies[i], auth_user_id: res.user.auth_user_id };
              set({ utilisateurs: modifies });
              supabase.from('utilisateurs').update({ auth_user_id: res.user.auth_user_id }).eq('id', id).then(() => {}).catch(() => {});
            }
          } else {
            return { success: false, message: "Aucun email associé à cet utilisateur" };
          }
          return { success: true, message: 'Mot de passe réinitialisé avec succès' };
        } catch (err) {
          return { success: false, message: err.message || 'Erreur lors de la réinitialisation' };
        }
      },

      toggleActif: async (id) => {
        const { utilisateurs } = get();
        const index = utilisateurs.findIndex((u) => u.id === id);
        if (index === -1) return { success: false, message: 'Utilisateur non trouvé' };
        const nextActif = !utilisateurs[index].actif;

        try {
          const { error } = await supabase.from('utilisateurs').update({ is_actif: nextActif }).eq('id', id);
          if (error) {
            logger.error('Supabase toggleActif:', error.message);
            return { success: false, message: error.message || 'Erreur lors du changement de statut' };
          }
        } catch (err) {
          logger.error('Erreur toggleActif:', err.message);
          return { success: false, message: err.message || 'Erreur lors du changement de statut' };
        }

        const modifies = [...utilisateurs];
        modifies[index] = { ...modifies[index], actif: nextActif };
        set({ utilisateurs: modifies });

        return { success: true, utilisateur: modifies[index] };
      },

      supprimerUtilisateur: async (id, currentUserRole) => {
        if (currentUserRole !== 'ADMIN' && currentUserRole !== 'SUPER_ADMIN') {
          return { success: false, message: 'Non autorisé : seuls les administrateurs peuvent supprimer.' };
        }

        const { utilisateurs } = get();
        const user = utilisateurs.find((u) => u.id === id);
        if (!user) return { success: false, message: 'Utilisateur non trouvé' };

        if (user.role === 'SUPER_ADMIN' && currentUserRole !== 'SUPER_ADMIN') {
          return { success: false, message: 'Non autorisé : impossible de supprimer le SUPER_ADMIN.' };
        }

        if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
          const admins = utilisateurs.filter((u) => (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN') && u.actif);
          if (admins.length <= 1) {
            return { success: false, message: 'Impossible de supprimer le dernier administrateur actif' };
          }
        }

        try {
          await callManageUsers('delete', { id, auth_user_id: user.auth_user_id || null });
        } catch (err) {
          return { success: false, message: err.message || 'Erreur lors de la suppression' };
        }

        set({ utilisateurs: get().utilisateurs.filter((u) => u.id !== id) });
        return { success: true, message: `${user.nom} supprimé définitivement` };
      },

      lierAuthSupabase: async (id, password) => {
        const { utilisateurs } = get();
        const user = utilisateurs.find((u) => u.id === id);
        if (!user) return { success: false, message: 'Utilisateur non trouvé' };
        if (user.auth_user_id) return { success: false, message: 'Déjà lié à Supabase Auth' };
        if (!user.email) return { success: false, message: "Email manquant — modifiez d'abord l'utilisateur" };

        try {
          const result = await callManageUsers('link-auth', {
            id,
            email: user.email,
            password,
          });
          const modifies = [...get().utilisateurs];
          const index = modifies.findIndex((u) => u.id === id);
          if (index !== -1) {
            modifies[index] = { ...modifies[index], auth_user_id: result.user.auth_user_id };
            set({ utilisateurs: modifies });
          }
          supabase.from('utilisateurs').update({ auth_user_id: result.user.auth_user_id }).eq('id', id).then(() => {}).catch(() => {});
          return { success: true, message: 'Compte lié à Supabase Auth avec succès' };
        } catch (err) {
          return { success: false, message: err.message };
        }
      },

      envoyerEmailRecuperation: async (email) => {
        try {
          await callManageUsers('send-reset-email', {
            email,
            redirectTo: import.meta.env.VITE_APP_URL || window.location.origin,
          });
          return { success: true, message: 'Email de récupération envoyé' };
        } catch (err) {
          return { success: false, message: err.message };
        }
      },

      // ─── SYNCHRONISATION TEMPS RÉEL SUPABASE ───
      addUtilisateurFromRealtime: (row) => {
        const nouvelUtilisateur = rowToUtilisateur(row);
        const { utilisateurs } = get();
        if (!utilisateurs.find((u) => u.id === nouvelUtilisateur.id)) {
          set({ utilisateurs: [...utilisateurs, nouvelUtilisateur] });
        }
      },

      updateUtilisateurFromRealtime: (row) => {
        const utilisateurMaj = rowToUtilisateur(row);
        const { utilisateurs } = get();
        const index = utilisateurs.findIndex((u) => u.id === utilisateurMaj.id);
        if (index !== -1) {
          const updated = [...utilisateurs];
          updated[index] = { ...updated[index], ...utilisateurMaj };
          set({ utilisateurs: updated });
        } else {
          set({ utilisateurs: [...utilisateurs, utilisateurMaj] });
        }
      },

      deleteUtilisateurFromRealtime: (id) => {
        const { utilisateurs } = get();
        set({ utilisateurs: utilisateurs.filter((u) => u.id !== id) });
      },
    }),
    {
      name: 'sika_utilisateurs',
      storage: createJSONStorage(() => idbStorage),
      version: 5,
      migrate: () => ({})
    }
  )
);
