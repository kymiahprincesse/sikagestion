import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore';
import { useUtilisateursStore } from '../../store/useUtilisateursStore';
import SikaLogo from '../../components/SikaLogo';
import BackendStatusIndicator from '../../components/BackendStatusIndicator';
import { Eye, EyeOff, ArrowLeft, Mail, KeyRound, CheckCircle, Copy, Check, ShieldCheck, RefreshCw, Sparkles } from 'lucide-react';

const INPUT_STYLE = {
  width: '100%', padding: '11px 14px', border: '1.5px solid var(--color-border)',
  borderRadius: '8px', fontSize: '14px', outline: 'none', boxSizing: 'border-box',
  transition: 'border-color 0.2s', color: 'var(--color-primary)'
};

const Login = () => {
  /* ── Connexion ── */
  const [identifiant, setIdentifiant] = useState(() => {
    try {
      localStorage.removeItem('sika_saved_password');
      localStorage.removeItem('sika_saved_login');
      localStorage.removeItem('sika_remember_me');
      const savedLogin = sessionStorage.getItem('sika_saved_login');
      if (sessionStorage.getItem('sika_remember_me') === 'true' && savedLogin) return savedLogin;
    } catch { /* ignore */ }
    return '';
  });
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return sessionStorage.getItem('sika_remember_me') === 'true';
    } catch { return false; }
  });

  /* ── Navigation entre vues ── */
  const [vue, setVue] = useState('login'); // 'login' | 'email' | 'code' | 'succes'

  /* ── Récupération MDP ── */
  const [emailRecup, setEmailRecup] = useState('');
  const [codeGenere, setCodeGenere] = useState('');
  const [nomUser, setNomUser] = useState('');
  const [codeEntre, setCodeEntre] = useState('');
  const [nouveauMdp, setNouveauMdp] = useState('');
  const [confirmMdp, setConfirmMdp] = useState('');
  const [showNouveauMdp, setShowNouveauMdp] = useState(false);
  const [erreurRecup, setErreurRecup] = useState('');
  const [tempsRestant, setTempsRestant] = useState(900);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);
  const [isLoadingRecup, setIsLoadingRecup] = useState(false);
  const [isLoadingReinit, setIsLoadingReinit] = useState(false);

  /* ── Validation OTP 2FA ── */
  const [otpSessionData, setOtpSessionData] = useState(null);
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [erreurOtp, setErreurOtp] = useState('');
  const [tempsRestantOtp, setTempsRestantOtp] = useState(300);
  const [isLoadingOtp, setIsLoadingOtp] = useState(false);
  const [cooldownResend, setCooldownResend] = useState(0);
  const [copiedOtp, setCopiedOtp] = useState(false);
  const otpInputRefs = useRef([]);
  const otpTimerRef = useRef(null);

  const loginAction = useAuthStore(state => state.login);
  const validerOTPAction = useAuthStore(state => state.validerOTP);
  const renvoyerOTPAction = useAuthStore(state => state.renvoyerOTP);
  const annulerOTPAction = useAuthStore(state => state.annulerOTP);
  const genererCodeRecuperation = useUtilisateursStore(state => state.genererCodeRecuperation);
  const reinitialiserAvecCode = useUtilisateursStore(state => state.reinitialiserAvecCode);
  const envoyerEmailRecuperation = useUtilisateursStore(state => state.envoyerEmailRecuperation);
  const fetchUtilisateurs = useUtilisateursStore(state => state.fetchUtilisateurs);
  const navigate = useNavigate();



  useEffect(() => {
    fetchUtilisateurs();
  }, [fetchUtilisateurs]);

  useEffect(() => {
    if (vue === 'code') {
      timerRef.current = setInterval(() => {
        setTempsRestant(t => {
          if (t <= 1) {
            clearInterval(timerRef.current);
            timerRef.current = null;
            setTimeout(() => {
              setErreurRecup('⏰ Code expiré. Veuillez recommencer.');
              setVue('email');
            }, 0);
            return 0;
          }
          return t - 1;
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [vue]);

  // Timer du compte à rebours OTP
  useEffect(() => {
    if (vue === 'otp') {
      otpTimerRef.current = setInterval(() => {
        setTempsRestantOtp(t => {
          if (t <= 1) {
            clearInterval(otpTimerRef.current);
            otpTimerRef.current = null;
            setErreurOtp('⏰ Code OTP expiré. Veuillez demander un nouveau code.');
            return 0;
          }
          return t - 1;
        });
      }, 1000);
    }
    return () => {
      if (otpTimerRef.current) {
        clearInterval(otpTimerRef.current);
        otpTimerRef.current = null;
      }
    };
  }, [vue]);

  // Cooldown du renvoi de code OTP
  useEffect(() => {
    if (cooldownResend > 0) {
      const timer = setTimeout(() => setCooldownResend(c => c - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldownResend]);

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const progression = (tempsRestant / 900) * 100;
  const timerColor = tempsRestant < 120 ? 'var(--color-accent)' : tempsRestant < 300 ? '#E8A020' : 'var(--color-success)';

  const progressionOtp = (tempsRestantOtp / 300) * 100;
  const timerColorOtp = tempsRestantOtp < 60 ? 'var(--color-accent)' : tempsRestantOtp < 120 ? '#E8A020' : 'var(--color-success)';

  const handleLogin = async (e) => {
    e.preventDefault();
    setErreur('');
    setIsLoading(true);
    try {
      const res = await loginAction(identifiant, motDePasse);
      if (res && res.success) {
        if (res.requireOtp) {
          setOtpSessionData({
            destinataire: res.destinataire,
            code: res.code,
            nom: res.nom
          });
          setOtpDigits(['', '', '', '', '', '']);
          setErreurOtp('');
          setTempsRestantOtp(300);
          setCooldownResend(30);
          setVue('otp');
          setTimeout(() => {
            if (otpInputRefs.current[0]) otpInputRefs.current[0].focus();
          }, 100);
          return;
        }

        if (rememberMe) {
          try {
            sessionStorage.setItem('sika_saved_login', identifiant);
            sessionStorage.setItem('sika_remember_me', 'true');
          } catch {
            // Ignorer erreur storage
          }
        } else {
          try {
            sessionStorage.removeItem('sika_saved_login');
            sessionStorage.removeItem('sika_remember_me');
          } catch {
            // Ignorer
          }
        }
        setTimeout(() => navigate('/dashboard'), 100);
      } else {
        setErreur(res?.message || 'Identifiants incorrects');
      }
    } catch {
      setErreur('Une erreur est survenue lors de la connexion');
    } finally {
      setIsLoading(false);
    }
  };

  /* ── Gestion des chiffres OTP ── */
  const handleOtpDigitChange = (index, value) => {
    if (value.length > 1) {
      const pasted = value.replace(/\D/g, '').slice(0, 6);
      if (pasted.length > 0) {
        const newDigits = [...otpDigits];
        for (let i = 0; i < 6; i++) {
          newDigits[i] = pasted[i] || '';
        }
        setOtpDigits(newDigits);
        const nextIdx = Math.min(pasted.length, 5);
        if (otpInputRefs.current[nextIdx]) otpInputRefs.current[nextIdx].focus();
        if (pasted.length === 6) {
          executerValidationOtp(pasted);
        }
        return;
      }
    }

    const cleanChar = value.replace(/\D/g, '').slice(-1);
    const newDigits = [...otpDigits];
    newDigits[index] = cleanChar;
    setOtpDigits(newDigits);

    if (cleanChar && index < 5) {
      if (otpInputRefs.current[index + 1]) otpInputRefs.current[index + 1].focus();
    }

    if (cleanChar && index === 5) {
      const fullCode = newDigits.join('');
      if (fullCode.length === 6) {
        executerValidationOtp(fullCode);
      }
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      if (otpInputRefs.current[index - 1]) otpInputRefs.current[index - 1].focus();
    }
  };

  const executerValidationOtp = async (codeAValider) => {
    if (isLoadingOtp) return;
    setIsLoadingOtp(true);
    setErreurOtp('');
    try {
      const res = await validerOTPAction(codeAValider);
      if (res && res.success) {
        if (rememberMe) {
          try {
            sessionStorage.setItem('sika_saved_login', identifiant);
            sessionStorage.setItem('sika_remember_me', 'true');
          } catch { /* ignore */ }
        }
        setTimeout(() => navigate('/dashboard'), 100);
      } else {
        setErreurOtp(res?.message || 'Code OTP invalide');
      }
    } catch {
      setErreurOtp('Erreur lors de la validation du code');
    } finally {
      setIsLoadingOtp(false);
    }
  };

  const handleRemplirAutoOtp = () => {
    if (!otpSessionData?.code) return;
    const code = otpSessionData.code;
    const digits = code.split('').slice(0, 6);
    setOtpDigits(digits);
    executerValidationOtp(code);
  };

  const handleRenvoyerOtp = () => {
    if (cooldownResend > 0) return;
    setErreurOtp('');
    const res = renvoyerOTPAction();
    if (res && res.success) {
      setOtpSessionData(prev => ({ ...prev, code: res.code }));
      setTempsRestantOtp(300);
      setCooldownResend(30);
      setOtpDigits(['', '', '', '', '', '']);
      if (otpInputRefs.current[0]) otpInputRefs.current[0].focus();
    }
  };

  const handleCopierOtp = () => {
    if (!navigator.clipboard || !otpSessionData?.code) return;
    navigator.clipboard.writeText(otpSessionData.code).then(() => {
      setCopiedOtp(true);
      setTimeout(() => setCopiedOtp(false), 2000);
    }).catch(() => {});
  };

  const handleAnnulerOtp = () => {
    annulerOTPAction();
    setVue('login');
    setOtpDigits(['', '', '', '', '', '']);
    setErreurOtp('');
  };

  const handleDemandeCode = async (e) => {
    e.preventDefault();
    if (isLoadingRecup) return;
    setErreurRecup('');
    setIsLoadingRecup(true);
    try {
      await fetchUtilisateurs();
      const emailNorm = emailRecup.trim().toLowerCase();
      const res = genererCodeRecuperation(emailNorm);
      if (!res.success) { setErreurRecup(res.message); return; }
      setNomUser(res.nom);
      if (res.hasAuthAccount) {
        const emailRes = await envoyerEmailRecuperation(emailNorm);
        if (!emailRes.success) { setErreurRecup(emailRes.message); return; }
        setVue('email-sent');
      } else {
        setCodeGenere(res.code);
        setTempsRestant(900);
        setVue('code');
      }
    } finally {
      setIsLoadingRecup(false);
    }
  };

  const handleReinit = async (e) => {
    e.preventDefault();
    if (isLoadingReinit) return;
    setErreurRecup('');
    if (nouveauMdp !== confirmMdp) { setErreurRecup('Les mots de passe ne correspondent pas'); return; }
    if (nouveauMdp.length < 6) { setErreurRecup('Minimum 6 caractères requis'); return; }
    setIsLoadingReinit(true);
    try {
      const res = await reinitialiserAvecCode(emailRecup.trim().toLowerCase(), codeEntre.trim(), nouveauMdp);
      if (!res.success) { setErreurRecup(res.message); return; }
      if (timerRef.current) clearInterval(timerRef.current);
      setVue('succes');
      setTimeout(() => {
        setVue('login');
        setEmailRecup(''); setCodeGenere(''); setCodeEntre('');
        setNouveauMdp(''); setConfirmMdp(''); setErreurRecup('');
      }, 3200);
    } finally {
      setIsLoadingReinit(false);
    }
  };

  const handleCopier = () => {
    if (!navigator.clipboard) {
      setErreurRecup('Copie impossible dans ce contexte');
      return;
    }
    navigator.clipboard.writeText(codeGenere).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      setErreurRecup('Échec de la copie');
    });
  };

  const goBack = (cible) => {
    clearInterval(timerRef.current);
    setErreurRecup('');
    setVue(cible);
    setTempsRestant(900);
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

            {/* ══════════════════════════════════════════ VUE : VALIDATION OTP */}
            {vue === 'otp' && (
              <>
                <button
                  type="button"
                  onClick={handleAnnulerOtp}
                  className="flex items-center gap-2 mb-4 text-sm font-medium hover:text-rouge transition-colors"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#666', padding: 0 }}
                >
                  <ArrowLeft size={16} /> Annuler et revenir
                </button>

                <div className="text-center mb-5">
                  <div className="flex items-center justify-center w-14 h-14 rounded-2xl mx-auto mb-3 shadow-md bg-gradient-to-tr from-rouge to-red-500 text-white">
                    <ShieldCheck size={28} />
                  </div>
                  <h2 className="text-xl font-bold" style={{ color: 'var(--color-primary)' }}>
                    Validation de Sécurité (OTP)
                  </h2>
                  <p className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">
                    Session pour <strong className="text-gray-800">{otpSessionData?.nom || identifiant}</strong>
                  </p>
                </div>

                {erreurOtp && (
                  <div className="mb-4 p-3 rounded-lg bg-red-50 border border-rouge">
                    <p className="text-xs font-semibold text-rouge">⚠️ {erreurOtp}</p>
                  </div>
                )}

                {/* ── Badge Code de Sécurité Généré ── */}
                <div className="rounded-xl mb-4 p-3 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200">
                  <div className="flex items-center justify-between text-xs text-blue-800 mb-1 font-semibold">
                    <span className="flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Code OTP généré :
                    </span>
                    <button
                      type="button"
                      onClick={handleCopierOtp}
                      className="px-2 py-0.5 rounded bg-white/80 hover:bg-white text-bleu border border-blue-300 text-[11px] font-bold flex items-center gap-1 transition"
                    >
                      {copiedOtp ? <><Check size={12} /> Copié</> : <><Copy size={12} /> Copier</>}
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="font-mono font-black text-2xl tracking-[6px] text-navy">
                      {otpSessionData?.code || '••••••'}
                    </div>
                    <button
                      type="button"
                      onClick={handleRemplirAutoOtp}
                      className="px-2.5 py-1 text-xs font-bold rounded-lg bg-vert text-white hover:opacity-90 transition shadow-sm"
                    >
                      ⚡ Valider 1-clic
                    </button>
                  </div>
                </div>

                {/* ── 6 Chiffres OTP Inputs ── */}
                <div className="mb-4">
                  <label className="block text-xs font-bold mb-2 text-center text-gray-700">
                    Saisissez le code à 6 chiffres
                  </label>
                  <div className="flex justify-between gap-2 max-w-xs mx-auto">
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={el => (otpInputRefs.current[idx] = el)}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={e => handleOtpDigitChange(idx, e.target.value)}
                        onKeyDown={e => handleOtpKeyDown(idx, e)}
                        className="w-10 h-12 text-center text-xl font-mono font-extrabold border-2 border-argent rounded-xl focus:outline-none focus:border-rouge focus:ring-2 focus:ring-rouge/20 bg-white text-navy shadow-sm transition-all"
                        autoComplete="one-time-code"
                      />
                    ))}
                  </div>
                </div>

                {/* ── Timer Compte à Rebours ── */}
                <div className="mb-5">
                  <div className="flex justify-between text-xs mb-1" style={{ color: timerColorOtp }}>
                    <span>⏱️ Validité du code</span>
                    <span className="font-bold tabular-nums">{fmt(tempsRestantOtp)}</span>
                  </div>
                  <div className="rounded-full overflow-hidden" style={{ height: '4px', background: 'var(--color-surface-muted)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-1000"
                      style={{ width: `${progressionOtp}%`, background: timerColorOtp }}
                    />
                  </div>
                </div>

                {/* ── Boutons d'action ── */}
                <button
                  type="button"
                  disabled={isLoadingOtp || otpDigits.join('').length !== 6}
                  onClick={() => executerValidationOtp(otpDigits.join(''))}
                  className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50 shadow-md"
                  style={{ backgroundColor: 'var(--color-accent)', fontSize: '15px' }}
                >
                  {isLoadingOtp ? '⏳ Vérification en cours...' : 'Confirmer et Accéder au Dashboard'}
                </button>

                <div className="mt-4 flex justify-between items-center text-xs">
                  <span className="text-gray-500">Pas reçu le code ?</span>
                  <button
                    type="button"
                    onClick={handleRenvoyerOtp}
                    disabled={cooldownResend > 0}
                    className="font-bold text-bleu hover:underline disabled:text-gray-400 disabled:no-underline flex items-center gap-1"
                  >
                    <RefreshCw size={13} className={cooldownResend > 0 ? '' : 'text-bleu'} />
                    {cooldownResend > 0 ? `Renvoyer (${cooldownResend}s)` : 'Renvoyer un code'}
                  </button>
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
                    Saisissez votre email pour recevoir un code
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
                    {isLoadingRecup ? '⏳ Envoi en cours...' : '📨 Générer mon code de récupération'}
                  </button>
                </form>
              </>
            )}

            {/* ══════════════════════════════════════════ VUE : CODE + NOUVEAU MDP */}
            {vue === 'code' && (
              <>
                <button type="button" onClick={() => goBack('email')}
                  className="flex items-center gap-2 mb-4 text-sm"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888', padding: 0 }}>
                  <ArrowLeft size={16} /> Retour
                </button>

                <div className="text-center mb-4">
                  <KeyRound size={24} style={{ color: 'var(--color-primary)', margin: '0 auto 6px' }} />
                  <h2 className="text-lg font-bold" style={{ color: 'var(--color-primary)' }}>Code de récupération</h2>
                  <p className="text-sm" style={{ color: '#555' }}>
                    Bonjour <strong>{nomUser.split(' ')[0]}</strong>, voici votre code :
                  </p>
                </div>

                {/* ── Carte code animée ── */}
                <div className="rounded-2xl mb-2 p-4 text-center relative select-none"
                  style={{ background: 'linear-gradient(135deg, var(--color-primary) 0%, var(--color-secondary) 100%)', boxShadow: '0 8px 28px rgba(27,42,74,0.35)' }}>
                  <div className="text-xs font-bold mb-2 tracking-widest" style={{ color: 'rgba(255,255,255,0.55)' }}>
                    CODE DE RÉCUPÉRATION
                  </div>
                  <div className="font-mono font-black" style={{ fontSize: '38px', color: 'white', letterSpacing: '10px', textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>
                    {codeGenere}
                  </div>
                  <button type="button" onClick={handleCopier}
                    className="absolute top-3 right-3 p-2 rounded-lg flex items-center gap-1 transition-all"
                    style={{ background: copied ? 'rgba(26,122,74,0.8)' : 'rgba(255,255,255,0.15)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: 700 }}>
                    {copied ? <><Check size={14} /> Copié</> : <><Copy size={14} /> Copier</>}
                  </button>
                </div>

                {/* ── Timer ── */}
                <div className="mb-4">
                  <div className="flex justify-between text-xs mb-1" style={{ color: timerColor }}>
                    <span>⏱️ Valide encore</span>
                    <span className="font-bold tabular-nums">{fmt(tempsRestant)}</span>
                  </div>
                  <div className="rounded-full overflow-hidden" style={{ height: '5px', background: 'var(--color-surface-muted)' }}>
                    <div className="h-full rounded-full"
                      style={{ width: `${progression}%`, background: timerColor, transition: 'width 1s linear, background 0.3s' }} />
                  </div>
                </div>

                {erreurRecup && (
                  <div className="mb-3 p-3 rounded-lg" style={{ background: 'var(--color-accent-light)', border: '1px solid var(--color-accent)' }}>
                    <p className="text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>{erreurRecup}</p>
                  </div>
                )}

                <form onSubmit={handleReinit}>
                  <div className="mb-3">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>
                      Entrez le code affiché ci-dessus <span style={{ color: 'var(--color-accent)' }}>*</span>
                    </label>
                    <input type="text" value={codeEntre} onChange={e => setCodeEntre(e.target.value)}
                      maxLength={6} inputMode="numeric"
                      className="text-center font-mono font-black tracking-widest"
                      style={{ ...INPUT_STYLE, fontSize: '24px', letterSpacing: '8px', padding: '10px' }}
                      placeholder="• • • • • •" required autoFocus />
                  </div>

                  <div className="mb-3">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>
                      Nouveau mot de passe <span style={{ color: 'var(--color-accent)' }}>*</span>
                    </label>
                    <div className="relative">
                      <input type={showNouveauMdp ? 'text' : 'password'} value={nouveauMdp}
                        onChange={e => setNouveauMdp(e.target.value)}
                        style={{ ...INPUT_STYLE, paddingRight: '46px', fontSize: '13px' }}
                        placeholder="Min. 6 caractères" required />
                      <button type="button" onClick={() => setShowNouveauMdp(!showNouveauMdp)}
                        className="absolute right-3 top-1/2 -translate-y-1/2"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888' }}>
                        {showNouveauMdp ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {nouveauMdp.length > 0 && (
                      <div className="flex gap-3 mt-1" style={{ fontSize: '11px' }}>
                        <span style={{ color: nouveauMdp.length >= 6 ? 'var(--color-success)' : 'var(--color-accent)' }}>
                          {nouveauMdp.length >= 6 ? '✓' : '✗'} 6 car. min
                        </span>
                        <span style={{ color: /[A-Z]/.test(nouveauMdp) ? 'var(--color-success)' : 'var(--color-border)' }}>
                          {/[A-Z]/.test(nouveauMdp) ? '✓' : '○'} Majuscule
                        </span>
                        <span style={{ color: /[0-9]/.test(nouveauMdp) ? 'var(--color-success)' : 'var(--color-border)' }}>
                          {/[0-9]/.test(nouveauMdp) ? '✓' : '○'} Chiffre
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mb-4">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>
                      Confirmer le mot de passe <span style={{ color: 'var(--color-accent)' }}>*</span>
                    </label>
                    <input type="password" value={confirmMdp} onChange={e => setConfirmMdp(e.target.value)}
                      style={{ ...INPUT_STYLE, fontSize: '13px', borderColor: nouveauMdp && confirmMdp && nouveauMdp !== confirmMdp ? 'var(--color-accent)' : 'var(--color-border)' }}
                      placeholder="Répéter le mot de passe" required />
                    {nouveauMdp && confirmMdp && nouveauMdp !== confirmMdp && (
                      <p style={{ color: 'var(--color-accent)', fontSize: '11px', marginTop: '3px' }}>⚠️ Ne correspondent pas</p>
                    )}
                  </div>

                  <button type="submit" disabled={isLoadingReinit}
                    className="w-full py-3 rounded-xl font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--color-success)', fontSize: '14px' }}>
                    {isLoadingReinit ? '⏳ Réinitialisation...' : '✓ Réinitialiser mon mot de passe'}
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
                  Bonjour <strong>{nomUser.split(' ')[0]}</strong>, un lien de réinitialisation<br />
                  a été envoyé à <strong>{emailRecup}</strong>.
                </p>
                <div className="p-3 rounded-lg mb-4 text-sm" style={{ background: '#E8F5E9', color: 'var(--color-success)', fontWeight: 600 }}>
                  ✉️ Vérifiez votre boîte mail et cliquez sur le lien pour réinitialiser votre mot de passe.
                </div>
                <button type="button" onClick={() => goBack('login')}
                  className="w-full py-3 rounded-xl font-bold text-white"
                  style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                  ← Retour à la connexion
                </button>
              </div>
            )}

            {/* ══════════════════════════════════════════ VUE : SUCCÈS */}
            {vue === 'succes' && (
              <div className="text-center py-8">
                <div className="flex items-center justify-center w-20 h-20 rounded-full mx-auto mb-4"
                  style={{ background: '#E8F5E9' }}>
                  <CheckCircle size={42} style={{ color: 'var(--color-success)' }} />
                </div>
                <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--color-success)' }}>
                  Mot de passe réinitialisé !
                </h2>
                <p className="text-sm" style={{ color: '#555' }}>
                  Vous pouvez maintenant vous connecter<br />avec votre nouveau mot de passe.
                </p>
                <p className="text-xs mt-4" style={{ color: 'var(--color-border)' }}>
                  Redirection automatique dans 3 secondes...
                </p>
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
