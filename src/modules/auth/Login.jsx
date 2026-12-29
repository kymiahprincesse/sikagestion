import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore';
import { supabase } from '../../lib/supabaseClient';
import SikaLogo from '../../components/SikaLogo';
import BackendStatusIndicator from '../../components/BackendStatusIndicator';
import { Eye, EyeOff, ArrowLeft, Mail, CheckCircle } from 'lucide-react';

const INPUT_STYLE = {
  width: '100%', padding: '11px 14px', border: '1.5px solid var(--color-border)',
  borderRadius: '8px', fontSize: '14px', outline: 'none', boxSizing: 'border-box',
  transition: 'border-color 0.2s', color: 'var(--color-primary)'
};

const Login = () => {
  const [identifiant, setIdentifiant] = useState(() => {
    try {
      localStorage.removeItem('sika_saved_password');
      localStorage.removeItem('sika_saved_login');
      localStorage.removeItem('sika_remember_me');
      if (sessionStorage.getItem('sika_remember_me') === 'true') {
        return sessionStorage.getItem('sika_saved_login') || '';
      }
    } catch { /* ignore */ }
    return '';
  });
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try { return sessionStorage.getItem('sika_remember_me') === 'true'; } catch { return false; }
  });

  // Vue : 'login' | 'email' | 'email-sent'
  const [vue, setVue] = useState('login');
  const [emailRecup, setEmailRecup] = useState('');
  const [erreurRecup, setErreurRecup] = useState('');
  const [isLoadingRecup, setIsLoadingRecup] = useState(false);

  const loginAction = useAuthStore(state => state.login);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setErreur('');
    setIsLoading(true);
    try {
      const res = await loginAction(identifiant, motDePasse);
      if (res && res.success) {
        try {
          if (rememberMe) {
            sessionStorage.setItem('sika_saved_login', identifiant);
            sessionStorage.setItem('sika_remember_me', 'true');
          } else {
            sessionStorage.removeItem('sika_saved_login');
            sessionStorage.removeItem('sika_remember_me');
          }
        } catch { /* ignore */ }
        navigate('/dashboard');
      } else {
        setErreur(res?.message || 'Identifiants incorrects');
      }
    } catch {
      setErreur('Une erreur est survenue lors de la connexion');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemandeCode = async (e) => {
    e.preventDefault();
    if (isLoadingRecup) return;
    setErreurRecup('');
    setIsLoadingRecup(true);
    try {
      const emailNorm = emailRecup.trim().toLowerCase();
      // Lien de réinitialisation envoyé par Supabase Auth (le code n'est jamais affiché à l'écran)
      const { error } = await supabase.auth.resetPasswordForEmail(emailNorm, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setErreurRecup(error.message || "Impossible d'envoyer l'email de récupération");
        return;
      }
      setVue('email-sent');
    } catch {
      setErreurRecup("Impossible d'envoyer l'email de récupération");
    } finally {
      setIsLoadingRecup(false);
    }
  };

  const goBack = (cible) => {
    setErreurRecup('');
    setVue(cible);
  };

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'radial-gradient(circle at 50% 50%, #15274D 0%, #081125 100%)' }}>
      <div className="w-full max-w-md px-6">

        <div className="flex justify-center mb-8 animate-fade-in-up">
          <SikaLogo size="md" />
        </div>

        <div className="glass-panel shadow-2xl overflow-hidden animate-scale-in" style={{ borderRadius: '16px', background: 'rgba(255, 255, 255, 0.92)' }}>
          <div style={{ height: '4px', background: 'linear-gradient(90deg, var(--color-accent) 0%, var(--color-primary) 100%)' }} />

          <div style={{ padding: '32px' }}>

            {/* ══════════════════════════════════════════ VUE : CONNEXION */}
            {vue === 'login' && (
              <>
                <h2 className="text-2xl font-bold text-center mb-6" style={{ color: 'var(--color-primary)' }}>
                  🔓 Connexion
                </h2>

                {erreur && (
                  <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--color-accent-light)', border: '1px solid var(--color-accent)' }}>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>⚠️ {erreur}</p>
                  </div>
                )}

                <form onSubmit={handleLogin}>
                  <div className="mb-4">
                    <label className="block text-sm font-bold mb-2" style={{ color: 'var(--color-primary)' }}>
                      Identifiant ou Email
                    </label>
                    <input
                      type="text"
                      value={identifiant}
                      onChange={e => setIdentifiant(e.target.value)}
                      style={INPUT_STYLE}
                      placeholder="Login ou adresse email"
                      required autoFocus
                    />
                  </div>

                  <div className="mb-1">
                    <label className="block text-sm font-bold mb-2" style={{ color: 'var(--color-primary)' }}>
                      Mot de passe
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={motDePasse}
                        onChange={e => setMotDePasse(e.target.value)}
                        style={{ ...INPUT_STYLE, paddingRight: '46px' }}
                        placeholder="Votre mot de passe"
                        required
                      />
                      <button type="button" onClick={() => setShowPassword(!showPassword)}
                        aria-label="Afficher ou masquer le mot de passe"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-gray-100"
                        style={{ color: 'var(--color-primary)', background: 'none', border: 'none', cursor: 'pointer' }}>
                        {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end mb-5 mt-1">
                    <button type="button" onClick={() => goBack('email')}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-accent)', fontSize: '13px', fontWeight: 700, padding: 0 }}>
                      Mot de passe oublié ?
                    </button>
                  </div>

                  <div className="mb-6">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)}
                        style={{ width: '16px', height: '16px', accentColor: 'var(--color-accent)' }} />
                      <span className="text-sm" style={{ color: 'var(--color-primary)' }}>Se souvenir de moi</span>
                    </label>
                  </div>

                  <button type="submit" disabled={isLoading}
                    className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--color-accent)', fontSize: '15px' }}>
                    {isLoading ? '⏳ Connexion...' : 'Se connecter'}
                  </button>
                </form>

                <div className="mt-6 pt-5 border-t" style={{ borderColor: 'var(--color-surface-muted)' }}>
                  <div className="flex justify-center mb-2">
                    <BackendStatusIndicator variant="compact" />
                  </div>
                  <p className="text-xs text-center" style={{ color: 'var(--color-secondary)' }}>
                    SIKA INDUSTRIE — Système de Gestion
                  </p>
                </div>
              </>
            )}

            {/* ══════════════════════════════════════════ VUE : SAISIE EMAIL */}
            {vue === 'email' && (
              <>
                <button type="button" onClick={() => goBack('login')}
                  className="flex items-center gap-2 mb-5 text-sm"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888', padding: 0 }}>
                  <ArrowLeft size={16} /> Retour à la connexion
                </button>

                <div className="text-center mb-6">
                  <div className="flex items-center justify-center w-16 h-16 rounded-full mx-auto mb-3"
                    style={{ background: '#E3F0FB' }}>
                    <Mail size={28} style={{ color: 'var(--color-secondary)' }} />
                  </div>
                  <h2 className="text-xl font-bold" style={{ color: 'var(--color-primary)' }}>Récupération du compte</h2>
                  <p className="text-sm mt-1" style={{ color: '#888' }}>
                    Saisissez votre email pour recevoir un lien de réinitialisation
                  </p>
                </div>

                {erreurRecup && (
                  <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--color-accent-light)', border: '1px solid var(--color-accent)' }}>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>{erreurRecup}</p>
                  </div>
                )}

                <form onSubmit={handleDemandeCode}>
                  <div className="mb-5">
                    <label className="block text-sm font-bold mb-2" style={{ color: 'var(--color-primary)' }}>
                      Adresse email du compte
                    </label>
                    <input type="email" value={emailRecup} onChange={e => setEmailRecup(e.target.value)}
                      style={INPUT_STYLE} placeholder="ex: prenom.nom@sikaindustrie.ci"
                      required autoFocus />
                  </div>
                  <button type="submit" disabled={isLoadingRecup}
                    className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                    {isLoadingRecup ? '⏳ Envoi en cours...' : '📨 Envoyer le lien de réinitialisation'}
                  </button>
                </form>
              </>
            )}

            {/* ══════════════════════════════════════════ VUE : EMAIL ENVOYÉ */}
            {vue === 'email-sent' && (
              <div className="text-center py-8">
                <div className="flex items-center justify-center w-20 h-20 rounded-full mx-auto mb-4"
                  style={{ background: '#E3F0FB' }}>
                  <Mail size={42} style={{ color: 'var(--color-secondary)' }} />
                </div>
                <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--color-primary)' }}>
                  Email envoyé !
                </h2>
                <p className="text-sm mb-4" style={{ color: '#555' }}>
                  Si un compte actif correspond à <strong>{emailRecup}</strong>, un lien de réinitialisation vient d'être envoyé.
                </p>
                <div className="p-3 rounded-lg mb-4 text-sm" style={{ background: '#E8F5E9', color: 'var(--color-success)', fontWeight: 600 }}>
                  ✉️ Vérifiez votre boîte mail et cliquez sur le lien pour définir un nouveau mot de passe.
                </div>
                <button type="button" onClick={() => navigate(`/reset-password?mode=code&email=${encodeURIComponent(emailRecup.trim().toLowerCase())}`)}
                  className="w-full py-2.5 rounded-xl font-bold mb-3"
                  style={{ backgroundColor: '#E3F0FB', color: 'var(--color-primary)', fontSize: '13px', border: '1px solid var(--color-border)' }}>
                  J'ai reçu un code à 6 chiffres
                </button>
                <button type="button" onClick={() => goBack('login')}
                  className="w-full py-3 rounded-xl font-bold text-white"
                  style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                  ← Retour à la connexion
                </button>
              </div>
            )}

          </div>
        </div>

        <div className="mt-6 text-center space-y-2">
          <p className="text-sm" style={{ color: 'var(--color-border)' }}>© 2026 SIKA INDUSTRIE — Tous droits réservés</p>
          <div className="pt-2 border-t" style={{ borderColor: 'rgba(74,109,181,0.3)' }}>
            <p className="text-xs" style={{ color: 'var(--color-border)' }}>
              Développé par <span style={{ color: 'var(--color-accent)', fontWeight: 600 }}>Christian ANISONOK</span>
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--color-border)' }}>
              Contact : <a href="tel:+2250777916407" className="hover:underline" style={{ color: '#4A6DB5' }}>+225 07 77 91 64 07</a>
            </p>
          </div>
        </div>

      </div>
    </div>
  );
};

export default Login;
