/**
 * Gestion des droits d'accès pour SIKA INDUSTRIE
 * Matrice des permissions par rôle et module
 */

// Définition des rôles
export const ROLES = {
  ADMIN: 'ADMIN',
  COMPTABLE: 'COMPTABLE',
  SECRETAIRE: 'SECRETAIRE',
  TECHNICIEN: 'TECHNICIEN'
};

// Définition des modules
export const MODULES = {
  DASHBOARD: 'DASHBOARD',
  CLIENTS: 'CLIENTS',
  DEVIS: 'DEVIS',
  FACTURES: 'FACTURES',
  ENCAISSEMENTS: 'ENCAISSEMENTS',
  CAISSE: 'CAISSE',
  JOURNAL: 'JOURNAL',
  FOURNISSEURS: 'FOURNISSEURS',
  APPELS_OFFRES: 'APPELS_OFFRES',
  PLANIFICATION: 'PLANIFICATION',
  PARAMETRES: 'PARAMETRES',
  AUDIT: 'AUDIT'
};

// Définition des actions
export const ACTIONS = {
  LIRE: 'LIRE',
  CREER: 'CREER',
  MODIFIER: 'MODIFIER',
  SUPPRIMER: 'SUPPRIMER',
  VALIDER: 'VALIDER',
  EXPORTER: 'EXPORTER'
};

// Matrice des droits : MATRIX_DROITS[ROLE][MODULE][ACTION]
export const MATRIX_DROITS = {
  ADMIN: {
    DASHBOARD: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    CLIENTS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: false, EXPORTER: true },
    DEVIS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    FACTURES: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    ENCAISSEMENTS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    CAISSE: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    JOURNAL: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    FOURNISSEURS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: false, EXPORTER: true },
    APPELS_OFFRES: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    PLANIFICATION: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: true, VALIDER: true, EXPORTER: true },
    PARAMETRES: { LIRE: true, CREER: false, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    AUDIT: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: true, VALIDER: false, EXPORTER: true }
  },
  
  COMPTABLE: {
    DASHBOARD: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    CLIENTS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    DEVIS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: true, EXPORTER: true },
    FACTURES: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: true, EXPORTER: true },
    ENCAISSEMENTS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: true, EXPORTER: true },
    CAISSE: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: true, EXPORTER: true },
    JOURNAL: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: true, EXPORTER: true },
    FOURNISSEURS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    APPELS_OFFRES: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    PLANIFICATION: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    PARAMETRES: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    AUDIT: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true }
  },
  
  SECRETAIRE: {
    DASHBOARD: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    CLIENTS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    DEVIS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    FACTURES: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    ENCAISSEMENTS: { LIRE: true, CREER: true, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    CAISSE: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    JOURNAL: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    FOURNISSEURS: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    APPELS_OFFRES: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    PLANIFICATION: { LIRE: true, CREER: true, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: true },
    PARAMETRES: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    AUDIT: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false }
  },
  
  TECHNICIEN: {
    DASHBOARD: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    CLIENTS: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    DEVIS: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    FACTURES: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    ENCAISSEMENTS: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    CAISSE: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    JOURNAL: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    FOURNISSEURS: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    APPELS_OFFRES: { LIRE: true, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    PLANIFICATION: { LIRE: true, CREER: false, MODIFIER: true, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    PARAMETRES: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false },
    AUDIT: { LIRE: false, CREER: false, MODIFIER: false, SUPPRIMER: false, VALIDER: false, EXPORTER: false }
  }
};

// Fonction principale de vérification des droits
export const peutAcceder = (role, module, action) => {
  if (!role || !module || !action) {
    return false;
  }
  
  // Vérifier si le rôle existe
  if (!MATRIX_DROITS[role]) {
    return false;
  }
  
  // Vérifier si le module existe pour ce rôle
  if (!MATRIX_DROITS[role][module]) {
    return false;
  }
  
  // Vérifier si l'action est autorisée
  return MATRIX_DROITS[role][module][action] === true;
};

// Vérifier si un utilisateur peut accéder à un module (au moins une action autorisée)
export const peutAccederModule = (role, module) => {
  if (!role || !module) {
    return false;
  }
  
  if (!MATRIX_DROITS[role] || !MATRIX_DROITS[role][module]) {
    return false;
  }
  
  // Vérifier si au moins une action est autorisée
  const permissions = MATRIX_DROITS[role][module];
  return Object.values(permissions).some((autorise) => autorise === true);
};

// Obtenir toutes les permissions d'un rôle pour un module
export const getPermissions = (role, module) => {
  if (!role || !module) {
    return {};
  }
  
  if (!MATRIX_DROITS[role] || !MATRIX_DROITS[role][module]) {
    return {};
  }
  
  return MATRIX_DROITS[role][module];
};

// Obtenir tous les modules accessibles pour un rôle
export const getModulesAccessibles = (role) => {
  if (!role || !MATRIX_DROITS[role]) {
    return [];
  }
  
  return Object.keys(MATRIX_DROITS[role]).filter((module) => 
    peutAccederModule(role, module)
  );
};

// Les identifiants ne sont plus stockés dans le code source (sécurité).
// L'authentification passe par Supabase Auth et la table `utilisateurs`.
