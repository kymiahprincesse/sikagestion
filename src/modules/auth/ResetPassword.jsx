import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import SikaLogo from '../../components/SikaLogo';
import { Eye, EyeOff, CheckCircle, KeyRound } from 'lucide-react';

const INPUT_STYLE = {
  width: '100%', padding: '11px 14px', border: '1.5px solid var(--color-border)',
  borderRadius: '8px', fontSize: '14px', outline: 'none', boxSizing: 'border-box',
  transition: 'border-color 0.2s', color: 'var(--color-primary)'
};

// Page ouverte depuis le lien reçu par e-mail (Supabase Auth).
// Le jeton de récupération est dans l'URL ; supabase-js ouvre la session automatiquement.
const ResetPassword = () => {
  const navigate = useNavigate();
  const [sessionPrete, setSessionPrete] = useState(false);
  const [lienInvalide, setLienInvalide] = useState(false);
  const [nouveauMdp, setNouveauMdp] = useState('');
  const [confirmMdp, setConfirmMdp] = useState('');
  const [showMdp, setShowMdp] = useState(false);
  const [erreur, setErreur] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [succes, setSucces] = useState(false);

  useEffect(() => {
    let actif = true;

    const verifier = async () => {
      const { data } = await supabase.auth.getSession();
      if (data?.session && actif) {
        setSessionPrete(true);
        return;
      }
      const hash = window.location.hash || '';
      if (hash.includes('error=') || hash.includes('error_description=')) {
        if (actif) setLienInvalide(true);
      }
    };
    verifier();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!actif) return;
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') && session) {
        setSessionPrete(true);
        setLienInvalide(false);
      }
    });

    const timer = setTimeout(() => {
      if (actif && !sessionPrete) setLienInvalide(true);
    }, 5000);

    return () => {
      actif = false;
      clearTimeout(timer);
      sub?.subscription?.unsubscribe?.();
    };
  }, [sessionPrete]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErreur('');
    if (nouveauMdp !== confirmMdp) { setErreur('Les deux mots de passe ne correspondent pas'); return; }
    if (nouveauMdp.length < 8 || !/[A-Z]/.test(nouveauMdp) || !/[a-z]/.test(nouveauMdp) || !/[0-9]/.test(nouveauMdp)) {
      setErreur('Minimum 8 caractères, avec une majuscule, une minuscule et un chiffre');
      return;
    }
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: nouveauMdp });
      if (error) {
        setErreur(error.message || 'Impossible de changer le mot de passe');
        return;
      }
      await supabase.auth.signOut().catch(() => {});
      setSucces(true);
      setTimeout(() => navigate('/login'), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'radial-gradient(circle at 50% 50%, #15274D 0%, #081125 100%)' }}>
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <SikaLogo size="md" />
        </div>

        <div className="glass-panel shadow-2xl overflow-hidden" style={{ borderRadius: '16px', background: 'rgba(255, 255, 255, 0.92)' }}>
          <div style={{ height: '4px', background: 'linear-gradient(90deg, var(--color-accent) 0%, var(--color-primary) 100%)' }} />
          <div style={{ padding: '32px' }}>

            {succes && (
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

            {!succes && lienInvalide && (
              <div className="text-center py-6">
                <h2 className="text-lg font-bold mb-2" style={{ color: 'var(--color-accent)' }}>
                  Lien invalide ou expiré
                </h2>
                <p className="text-sm mb-5" style={{ color: '#555' }}>
                  Demandez un nouveau lien depuis la page de connexion (« Mot de passe oublié ? »).
                </p>
                <button type="button" onClick={() => navigate('/login')}
                  className="w-full py-3 rounded-xl font-bold text-white"
                  style={{ backgroundColor: 'var(--color-primary)', fontSize: '14px' }}>
                  ← Retour à la connexion
                </button>
              </div>
            )}

            {!succes && !lienInvalide && sessionPrete && (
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
                        style={{ ...INPUT_STYLE, paddingRight: '46px' }} placeholder="Min. 8 caractères" required />
                      <button type="button" onClick={() => setShowMdp(!showMdp)} aria-label="Afficher ou masquer le mot de passe"
                        className="absolute right-3 top-1/2 -translate-y-1/2"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888' }}>
                        {showMdp ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                  <div className="mb-5">
                    <label className="block text-xs font-bold mb-1" style={{ color: 'var(--color-primary)' }}>Confirmer le mot de passe *</label>
                    <input type="password" value={confirmMdp} onChange={e => setConfirmMdp(e.target.value)}
                      style={INPUT_STYLE} placeholder="Répéter le mot de passe" required />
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
