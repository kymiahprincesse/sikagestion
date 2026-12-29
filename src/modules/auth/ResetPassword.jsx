import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import SikaLogo from '../../components/SikaLogo';
import { Eye, EyeOff, CheckCircle, KeyRound, Mail, AlertCircle, ArrowLeft } from 'lucide-react';

const INPUT_STYLE = {
  width: '100%', padding: '11px 14px', border: '1.5px solid var(--color-border)',
  borderRadius: '8px', fontSize: '14px', outline: 'none', boxSizing: 'border-box',
  transition: 'border-color 0.2s', color: 'var(--color-primary)'
};

function parseAuthParams() {
  const query = new URLSearchParams(window.location.search || '');
  const rawHash = (window.location.hash || '').replace(/^#/, '');
  const hash = new URLSearchParams(rawHash);

  const error = hash.get('error') || query.get('error') || '';
  const errorCode = hash.get('error_code') || query.get('error_code') || '';
  const errorDescription = hash.get('error_description') || query.get('error_description') || '';

  return {
    code: query.get('code') || '',
    tokenHash: query.get('token_hash') || hash.get('token_hash') || '',
    type: query.get('type') || hash.get('type') || '',
    hasAccessToken: hash.has('access_token'),
    mode: query.get('mode') || '',
    email: query.get('email') || '',
    error,
    errorCode,
    errorDescription: errorDescription ? errorDescription.replace(/\+/g, ' ') : '',
  };
}

function formatRecoveryError(errorCode, errorDescription) {
  if (errorCode === 'otp_expired' || /expired/i.test(errorDescription)) {
    return "Ce lien a expiré ou a déjà été utilisé (un filtre anti-spam peut parfois l'ouvrir automatiquement). Demandez un nouveau lien ou saisissez le code à 6 chiffres reçu par email.";
  }
  if (errorDescription) return errorDescription;
  return "Le lien de réinitialisation est invalide ou a expiré.";
}

// Page ouverte depuis le lien reçu par e-mail (Supabase Auth).
// Supporte :
// 1. Flux implicite (#access_token=...&type=recovery)
// 2. Flux PKCE (?code=...)
// 3. Flux token_hash (?token_hash=...&type=recovery)
// 4. Saisie manuelle du code OTP à 6 chiffres (résistant aux scanners d'emails)
const ResetPassword = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [vue, setVue] = useState(() => (searchParams.get('mode') === 'code' ? 'code' : 'loading'));
  // 'loading' | 'form' | 'code' | 'invalid' | 'request-sent' | 'success'
  const [messageErreurLien, setMessageErreurLien] = useState('');

  // Formulaire nouveau mot de passe
  const [nouveauMdp, setNouveauMdp] = useState('');
  const [confirmMdp, setConfirmMdp] = useState('');
  const [showMdp, setShowMdp] = useState(false);
  const [erreur, setErreur] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Formulaire renvoi de lien / code OTP
  const [emailRecup, setEmailRecup] = useState(() => searchParams.get('email') || '');
  const [codeOtp, setCodeOtp] = useState('');
  const [erreurCode, setErreurCode] = useState('');
  const [isLoadingCode, setIsLoadingCode] = useState(false);
  const [isSendingLink, setIsSendingLink] = useState(false);

  useEffect(() => {
    const params = parseAuthParams();
    if (params.mode === 'code') {
      return;
    }

    let actif = true;
    let resolu = false;

    const activerFormulaire = () => {
      if (!actif || resolu) return;
      resolu = true;
      setMessageErreurLien('');
      setVue('form');
    };

    const afficherInvalide = (msg) => {
      if (!actif || resolu) return;
      resolu = true;
      setMessageErreurLien(msg);
      setVue('invalid');
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!actif) return;
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') && session) {
        activerFormulaire();
      }
    });

    const verifier = async () => {
      try {
        // 1. Erreur explicite renvoyée par Supabase dans l'URL
        if (params.error || params.errorCode || params.errorDescription) {
          afficherInvalide(formatRecoveryError(params.errorCode, params.errorDescription));
          return;
        }

        // 2. Flux token_hash (?token_hash=...&type=recovery)
        if (params.tokenHash && (params.type === 'recovery' || !params.type)) {
          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: params.tokenHash,
            type: 'recovery',
          });
          if (verifyError) {
            afficherInvalide(formatRecoveryError(verifyError.code, verifyError.message));
            return;
          }
          activerFormulaire();
          return;
        }

        // 3. Flux PKCE (?code=...)
        if (params.code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(params.code);
          if (exchangeError) {
            afficherInvalide(formatRecoveryError(exchangeError.code, exchangeError.message));
            return;
          }
          activerFormulaire();
          return;
        }

        // 4. Flux implicite / session déjà active
        const { data } = await supabase.auth.getSession();
        if (data?.session) {
          activerFormulaire();
          return;
        }

        // Laisser un peu de temps à supabase-js pour parser le hash (#access_token=...)
        if (params.hasAccessToken) {
          setTimeout(async () => {
            if (!actif || resolu) return;
            const { data: retryData } = await supabase.auth.getSession();
            if (retryData?.session) {
              activerFormulaire();
            } else {
              afficherInvalide(formatRecoveryError('', ''));
            }
          }, 1500);
        }
      } catch (err) {
        afficherInvalide(formatRecoveryError('', err?.message || ''));
      }
    };

    verifier();

    const timer = setTimeout(() => {
      if (actif && !resolu) {
        afficherInvalide(formatRecoveryError('otp_expired', ''));
      }
    }, 10000);

    return () => {
      actif = false;
      clearTimeout(timer);
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErreur('');
    if (nouveauMdp !== confirmMdp) {
      setErreur('Les deux mots de passe ne correspondent pas');
      return;
    }
    if (nouveauMdp.length < 8 || !/[A-Z]/.test(nouveauMdp) || !/[a-z]/.test(nouveauMdp) || !/[0-9]/.test(nouveauMdp)) {
      setErreur('Minimum 8 caractères, avec une majuscule, une minuscule et un chiffre');
      return;
    }
    setIsLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: nouveauMdp });
      if (updateError) {
        setErreur(updateError.message || 'Impossible de changer le mot de passe');
        return;
      }
      await supabase.auth.signOut().catch(() => {});
      setVue('success');
      setTimeout(() => navigate('/login'), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    setErreurCode('');
    const emailNorm = emailRecup.trim().toLowerCase();
    const tokenClean = codeOtp.replace(/\D/g, '').trim();
    if (!emailNorm || !emailNorm.includes('@')) {
      setErreurCode('Saisissez une adresse email valide');
      return;
    }
    if (tokenClean.length < 6) {
      setErreurCode('Saisissez le code à 6 chiffres reçu par email');
      return;
    }
    setIsLoadingCode(true);
    try {
      const { data, error: otpError } = await supabase.auth.verifyOtp({
        email: emailNorm,
        token: tokenClean,
        type: 'recovery',
      });
      if (otpError || !data?.session) {
        setErreurCode(
          otpError?.message?.toLowerCase().includes('expired')
            ? 'Code expiré ou déjà utilisé. Demandez un nouveau lien.'
            : (otpError?.message || 'Code invalide ou expiré')
        );
        return;
      }
      setVue('form');
    } finally {
      setIsLoadingCode(false);
    }
  };

  const handleResendLink = async (e) => {
    e.preventDefault();
    setErreurCode('');
    const emailNorm = emailRecup.trim().toLowerCase();
    if (!emailNorm || !emailNorm.includes('@')) {
      setErreurCode('Saisissez votre adresse email');
      return;
    }
    setIsSendingLink(true);
    try {
      const { error: sendError } = await supabase.auth.resetPasswordForEmail(emailNorm, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (sendError) {
        setErreurCode(sendError.message || "Impossible d'envoyer un nouveau lien");
        return;
      }
      setVue('request-sent');
    } finally {
      setIsSendingLink(false);
    }
  };

  const aMin8 = nouveauMdp.length >= 8;
  const aMaj = /[A-Z]/.test(nouveauMdp);
  const aMin = /[a-z]/.test(nouveauMdp);
  const aChiffre = /[0-9]/.test(nouveauMdp);

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'radial-gradient(circle at 50% 50%, #15274D 0%, #081125 100%)' }}>
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <SikaLogo size="md" />
        </div>

        <div className="glass-panel shadow-2xl overflow-hidden" style={{ borderRadius: '16px', background: 'rgba(255, 255, 255, 0.92)' }}>
          <div style={{ height: '4px', background: 'linear-gradient(90deg, var(--color-accent) 0%, var(--color-primary) 100%)' }} />
          <div style={{ padding: '32px' }}>

            {vue === 'loading' && (
              <div className="text-center py-8">
                <div className="w-10 h-10 border-4 border-t-transparent rounded-full animate-spin mx-auto mb-4"
                  style={{ borderColor: 'var(--color-accent)', borderTopColor: 'transparent' }} />
                <h2 className="text-lg font-bold mb-1" style={{ color: 'var(--color-primary)' }}>
                  Vérification du lien...
                </h2>
                <p className="text-sm" style={{ color: '#666' }}>
                  Merci de patienter quelques secondes.
                </p>
              </div>
            )}

            {vue === 'success' && (
              <div className="text-center py-6">
                <div className="flex items-center justify-center w-20 h-20 rounded-full mx-auto mb-4" style={{ background: '#E8F5E9' }}>
                  <CheckCircle size={42} style={{ color: 'var(--color-success)' }} />
                </div>
                <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--color-success)' }}>
                  Mot de passe modifié !
                </h2>
                <p className="text-sm" style={{ color: '#555' }}>
                  Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.
                </p>
                <p className="text-xs mt-4" style={{ color: '#888' }}>Redirection vers la connexion...</p>
              </div>
            )}

            {vue === 'request-sent' && (
              <div className="text-center py-6">
                <div className="flex items-center justify-center w-16 h-16 rounded-full mx-auto mb-4" style={{ background: '#E3F0FB' }}>
                  <Mail size={34} style={{ color: 'var(--color-secondary)' }} />
                </div>
                <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--color-primary)' }}>
                  Nouveau lien envoyé !
                </h2>
                <p className="text-sm mb-4" style={{ color: '#555' }}>
                  Si un compte actif correspond à <strong>{emailRecup}</strong>, un nouvel email vient d'être envoyé.
                </p>
                <button type="button" onClick={() => { setErreurCode(''); setVue('code'); }}
                  className="w-full py-2.5 rounded-xl font-bold mb-3"
                  style={{ backgroundColor: '#E3F0FB', color: 'var(--color-primary)', fontSize: '13px', border: '1px solid var(--color-border)' }}>
                  J'ai reçu un code à 6 chiffres
                </button>
                <button type="button" onClick={() => navigate('/login')}
                  className="w-full py-3 rounded-xl font-bold text-white"
                  style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                  ← Retour à la connexion
                </button>
              </div>
            )}

            {vue === 'invalid' && (
              <div>
                <div className="text-center mb-5">
                  <div className="flex items-center justify-center w-16 h-16 rounded-full mx-auto mb-3" style={{ background: 'var(--color-accent-light)' }}>
                    <AlertCircle size={32} style={{ color: 'var(--color-accent)' }} />
                  </div>
                  <h2 className="text-lg font-bold mb-2" style={{ color: 'var(--color-accent)' }}>
                    Lien invalide ou expiré
                  </h2>
                  <p className="text-sm" style={{ color: '#555' }}>
                    {messageErreurLien || 'Demandez un nouveau lien ci-dessous.'}
                  </p>
                </div>

                {erreurCode && (
                  <div className="mb-3 p-3 rounded-lg" style={{ background: 'var(--color-accent-light)', border: '1px solid var(--color-accent)' }}>
                    <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>{erreurCode}</p>
                  </div>
                )}

                <form onSubmit={handleResendLink} className="mb-3">
                  <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>
                    Recevoir un nouveau lien
                  </label>
                  <input
                    type="email"
                    value={emailRecup}
                    onChange={e => setEmailRecup(e.target.value)}
                    style={{ ...INPUT_STYLE, marginBottom: '10px' }}
                    placeholder="votre.email@sikaindustrie.ci"
                    required
                  />
                  <button type="submit" disabled={isSendingLink}
                    className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                    {isSendingLink ? '⏳ Envoi en cours...' : '📨 Renvoyer un lien de réinitialisation'}
                  </button>
                </form>

                <button type="button" onClick={() => { setErreurCode(''); setVue('code'); }}
                  className="w-full py-2.5 rounded-xl font-bold mb-3"
                  style={{ backgroundColor: '#E3F0FB', color: 'var(--color-primary)', fontSize: '13px', border: '1px solid var(--color-border)' }}>
                  Saisir un code à 6 chiffres
                </button>

                <button type="button" onClick={() => navigate('/login')}
                  className="w-full py-2 text-sm font-semibold flex items-center justify-center gap-1"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#666' }}>
                  <ArrowLeft size={15} /> Retour à la connexion
                </button>
              </div>
            )}

            {vue === 'code' && (
              <div>
                <button type="button" onClick={() => navigate('/login')}
                  className="flex items-center gap-2 mb-4 text-sm"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888', padding: 0 }}>
                  <ArrowLeft size={16} /> Retour à la connexion
                </button>

                <div className="text-center mb-5">
                  <KeyRound size={26} style={{ color: 'var(--color-primary)', margin: '0 auto 6px' }} />
                  <h2 className="text-lg font-bold" style={{ color: 'var(--color-primary)' }}>Vérifier le code reçu</h2>
                  <p className="text-sm mt-1" style={{ color: '#666' }}>
                    Entrez votre email et le code à 6 chiffres reçu dans l'email Supabase.
                  </p>
                </div>

                {erreurCode && (
                  <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--color-accent-light)', border: '1px solid var(--color-accent)' }}>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>{erreurCode}</p>
                  </div>
                )}

                <form onSubmit={handleVerifyCode}>
                  <div className="mb-3">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>Email du compte *</label>
                    <input type="email" value={emailRecup} onChange={e => setEmailRecup(e.target.value)}
                      style={INPUT_STYLE} placeholder="votre.email@sikaindustrie.ci" required />
                  </div>
                  <div className="mb-4">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>Code à 6 chiffres *</label>
                    <input type="text" inputMode="numeric" maxLength={8} value={codeOtp}
                      onChange={e => setCodeOtp(e.target.value)}
                      className="text-center font-mono font-bold tracking-widest"
                      style={{ ...INPUT_STYLE, fontSize: '20px', letterSpacing: '6px' }}
                      placeholder="123456" required autoFocus />
                  </div>
                  <button type="submit" disabled={isLoadingCode}
                    className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50 mb-3"
                    style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                    {isLoadingCode ? '⏳ Vérification...' : 'Vérifier le code'}
                  </button>
                </form>

                <button type="button" onClick={handleResendLink} disabled={isSendingLink || !emailRecup.trim()}
                  className="w-full py-2 text-xs font-semibold disabled:opacity-50"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-accent)' }}>
                  {isSendingLink ? 'Envoi en cours...' : 'Renvoyer un nouveau lien / code par email'}
                </button>
              </div>
            )}

            {vue === 'form' && (
              <>
                <div className="text-center mb-5">
                  <KeyRound size={26} style={{ color: 'var(--color-primary)', margin: '0 auto 6px' }} />
                  <h2 className="text-lg font-bold" style={{ color: 'var(--color-primary)' }}>Nouveau mot de passe</h2>
                  <p className="text-sm mt-1" style={{ color: '#666' }}>Choisissez un mot de passe solide.</p>
                </div>

                {erreur && (
                  <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--color-accent-light)', border: '1px solid var(--color-accent)' }}>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>{erreur}</p>
                  </div>
                )}

                <form onSubmit={handleSubmit}>
                  <div className="mb-3">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>Nouveau mot de passe *</label>
                    <div className="relative">
                      <input type={showMdp ? 'text' : 'password'} value={nouveauMdp}
                        onChange={e => setNouveauMdp(e.target.value)}
                        style={{ ...INPUT_STYLE, paddingRight: '46px' }} placeholder="Min. 8 caractères" required autoFocus />
                      <button type="button" onClick={() => setShowMdp(!showMdp)} aria-label="Afficher ou masquer le mot de passe"
                        className="absolute right-3 top-1/2 -translate-y-1/2"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888' }}>
                        {showMdp ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {nouveauMdp.length > 0 && (
                      <div className="flex flex-wrap gap-3 mt-1.5" style={{ fontSize: '11px' }}>
                        <span style={{ color: aMin8 ? 'var(--color-success)' : 'var(--color-accent)' }}>{aMin8 ? '✓' : '✗'} 8+ car.</span>
                        <span style={{ color: aMaj ? 'var(--color-success)' : 'var(--color-accent)' }}>{aMaj ? '✓' : '✗'} Majuscule</span>
                        <span style={{ color: aMin ? 'var(--color-success)' : 'var(--color-accent)' }}>{aMin ? '✓' : '✗'} Minuscule</span>
                        <span style={{ color: aChiffre ? 'var(--color-success)' : 'var(--color-accent)' }}>{aChiffre ? '✓' : '✗'} Chiffre</span>
                      </div>
                    )}
                  </div>
                  <div className="mb-5">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>Confirmer le mot de passe *</label>
                    <input type={showMdp ? 'text' : 'password'} value={confirmMdp} onChange={e => setConfirmMdp(e.target.value)}
                      style={{ ...INPUT_STYLE, borderColor: nouveauMdp && confirmMdp && nouveauMdp !== confirmMdp ? 'var(--color-accent)' : 'var(--color-border)' }}
                      placeholder="Répéter le mot de passe" required />
                  </div>
                  <button type="submit" disabled={isLoading}
                    className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--color-success)', fontSize: '14px' }}>
                    {isLoading ? '⏳ Enregistrement...' : '✓ Enregistrer le nouveau mot de passe'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
