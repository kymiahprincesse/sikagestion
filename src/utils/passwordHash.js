/**
 * Utilitaires de hashage de mots de passe
 * Utilise SHA-256 avec salt pour une sécurité basique côté client
 * Note: Pour une sécurité maximale, utiliser bcrypt côté serveur
 */

const SALT = 'sika_industrie_2026_secure_salt';

/**
 * Hashe un mot de passe avec SHA-256 + salt
 * @param {string} password - Mot de passe en clair
 * @returns {string} Hash du mot de passe
 */
export async function hashPassword(password) {
  if (!password) return null;
  
  const encoder = new TextEncoder();
  const data = encoder.encode(password + SALT);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Vérifie si un mot de passe correspond à un hash
 * @param {string} password - Mot de passe en clair
 * @param {string} hash - Hash stocké
 * @returns {boolean} true si correspondance
 */
export async function verifyPassword(password, hash) {
  if (!password || !hash) return false;
  const hashedInput = await hashPassword(password);
  return hashedInput === hash;
}

/**
 * Génère un mot de passe aléatoire sécurisé
 * @param {number} length - Longueur du mot de passe
 * @returns {string} Mot de passe généré
 */
export function generateSecurePassword(length = 12) {
  const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
  const array = new Uint32Array(length);
  crypto.getRandomValues(array);
  let password = '';
  for (let i = 0; i < length; i++) {
    password += charset[array[i] % charset.length];
  }
  return password;
}

