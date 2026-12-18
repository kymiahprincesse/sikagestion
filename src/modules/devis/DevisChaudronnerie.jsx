import { useState, useRef, useEffect } from 'react'
import { useNotifications } from '../../components/NotificationProvider'
import { useDevisStore } from '../../store/useDevisStore'
import { useAuditStore } from '../../store/useAuditStore'
import { useClientsStore } from '../../store/useClientsStore'
import { useNotificationsStore } from '../../store/useNotificationsStore'
import ClientSelect from '../../components/ClientSelect'
import { formatFCFA, generateSecureId } from '../../utils/format'
import { printDevisHTML } from '../../utils/devisTemplate'
import { useNavigate, useLocation } from 'react-router-dom'
import DesignationInput from '../../components/DesignationInput'
import { useDevisDraft } from '../../hooks/useDevisDraft'
import BrouillonAlerte from '../../components/BrouillonAlerte'

const TYPES_TRAVAUX = ['Découpe', 'Pliage', 'Roulage', 'Assemblage', 'Soudure', 'Finition']
const MATERIAUX = ['Acier carbone', 'Inox 304', 'Inox 316', 'Aluminium', 'Galvanisé']
const EPAISSEURS_STANDARD = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20]

const LIGNE_VIDE = {
  designation: '',
  typeTravail: 'Découpe',
  materiau: 'Acier carbone',
  epaisseur: 3,
  surface: 0,
  pu: 0
}
const nouvelleLigne = () => ({ ...LIGNE_VIDE, id: generateSecureId('LIG') })

export default function DevisChaudronnerie() {
  const pdfRef = useRef(null)
  const location = useLocation()
  const { devis, addDevis, updateDevis, getNextNumero, getDevisById } = useDevisStore()
  const { addLog } = useAuditStore()
  const { clients } = useClientsStore()
  const { ajouterNotification } = useNotificationsStore()
  const { confirm } = useNotifications()
  const navigate = useNavigate()

  const [devisData, setDevisData] = useState(() => ({
    numero: location.state?.devisId ? '' : getNextNumero(),
    date: new Date().toISOString().split('T')[0],
    clientId: null,
    type: 'CHAUDRONNERIE',
    objet: '',
    notes: '',
    lieuInstallation: '',

    lignes: [nouvelleLigne()],
    tauxRemise: 0,
    tvaActive: true,
    afficherSignature: true,
    statut: 'BROUILLON'
  }))

  const [devisId, setDevisId] = useState(null)
  const isEditing = Boolean(location.state?.devisId || devisId)
  const { brouillonRestaure, effacerBrouillon } = useDevisDraft('chaudronnerie', devisData, setDevisData, isEditing)

  const numeroEstDoublon = Boolean(
    devisData.numero &&
    devis &&
    devis.some(d => d.numero?.trim()?.toLowerCase() === devisData.numero?.trim()?.toLowerCase() && d.id !== (devisId || location.state?.devisId))
  );


  // Charger un devis existant si on vient de la liste avec location.state
  useEffect(() => {
    const loadDevis = () => {
      if (location.state?.devisId) {
        const devisExist = getDevisById(location.state.devisId)
        if (devisExist) {
          setDevisData({
            numero: devisExist.numero,
            date: devisExist.date || new Date().toISOString().split('T')[0],
            clientId: devisExist.clientId,
            type: devisExist.type || 'CHAUDRONNERIE',
            objet: devisExist.objet || '',
            notes: devisExist.notes || '',
            lieuInstallation: devisExist.lieuInstallation || '',
            lignes: devisExist.lignes?.length > 0 ? devisExist.lignes : [nouvelleLigne()],
            tauxRemise: devisExist.tauxRemise || 0,
            tvaActive: devisExist.tvaActive !== undefined ? devisExist.tvaActive : true,
            afficherSignature: devisExist.afficherSignature !== undefined ? devisExist.afficherSignature : true,
            statut: devisExist.statut || 'BROUILLON'
          })
          setDevisId(devisExist.id)
        } else {
          console.error('Devis non trouvé avec ID:', location.state.devisId)
          ajouterNotification({
            type: 'ATTENTION',
            icone: '⚠️',
            titre: 'ERREUR',
            message: 'Devis non trouvé. Il a peut-être été supprimé.'
          })
        }
      }
    }
    loadDevis()
  }, [location.state, location.state?.devisId, getDevisById, ajouterNotification])

  const calculerMontant = (ligne) => {
    const surface = parseFloat(ligne.surface) || 0
    const pu = parseFloat(ligne.pu) || 0
    return surface * pu
  }

  const calculerTotaux = () => {
    const montantBrut = devisData.lignes.reduce((sum, ligne) => sum + calculerMontant(ligne), 0)
    const tauxRemise = parseFloat(devisData.tauxRemise) || 0
    const remise = montantBrut * (tauxRemise / 100)
    const montantHT = montantBrut - remise
    const tva = devisData.tvaActive ? montantHT * 0.18 : 0
    const ttc = montantHT + tva
    return { montantBrut, remise, montantHT, tva, ttc }
  }

  const ajouterLigne = () => {
    setDevisData(prev => ({
      ...prev,
      lignes: [...prev.lignes, nouvelleLigne()]
    }))
  }

  const supprimerLigne = async (id) => {
    if (devisData.lignes.length <= 1) {
      ajouterNotification({
        type: 'ATTENTION',
        icone: '⚠️',
        titre: 'VALIDATION',
        message: 'Le devis doit contenir au moins une ligne'
      })
      return
    }

    const ok = await confirm({
      title: 'Supprimer la ligne',
      message: 'Voulez-vous vraiment supprimer cette ligne du devis ?',
      type: 'warning',
      confirmText: 'Supprimer',
      cancelText: 'Annuler'
    })
    if (!ok) return

    setDevisData(prev => ({
      ...prev,
      lignes: prev.lignes.filter(l => l.id !== id)
    }))
  }

  const modifierLigne = (id, champ, valeur) => {
    setDevisData(prev => ({
      ...prev,
      lignes: prev.lignes.map(l => l.id === id ? { ...l, [champ]: valeur } : l)
    }))
  }

  const handleNouveau = async () => {
    const ok = await confirm({
      title: 'Nouveau devis',
      message: 'Créer un nouveau devis ? Les modifications non enregistrées seront perdues.',
      type: 'warning',
      confirmText: 'Créer',
      cancelText: 'Annuler'
    })
    if (ok) {
      // Incrémenter le compteur et obtenir le nouveau numéro
      const { getNextNumero, incrementCompteur } = useDevisStore.getState();
      incrementCompteur();
      setDevisData({
        numero: getNextNumero(),
        date: new Date().toISOString().split('T')[0],
        clientId: null,
        type: 'CHAUDRONNERIE',
        objet: '',
        notes: '',
        lieuInstallation: '',
        lignes: [nouvelleLigne()],
        tauxRemise: 0,
        tvaActive: true,
        afficherSignature: true,
        statut: 'BROUILLON'
      })
      setDevisId(null)
      effacerBrouillon()
      addLog({ module: 'DEVIS_CHAUDRONNERIE', action: 'NOUVEAU', utilisateur: 'Utilisateur' })
    }
  }

  const handleEnregistrer = async () => {
    if (numeroEstDoublon) {
      ajouterNotification({
        type: 'ATTENTION',
        icone: '⚠️',
        titre: 'NUMÉRO EN DOUBLE',
        message: `Le numéro "${devisData.numero}" est déjà attribué à un autre devis. Veuillez attribuer un numéro unique.`
      });
      return;
    }

    if (!devisData.clientId) {
      ajouterNotification({
        type: 'ATTENTION',
        icone: '⚠️',
        titre: 'ATTENTION',
        message: 'Veuillez sélectionner un client avant d\'enregistrer le devis'
      })
      return
    }

    const saveOk = await confirm({
      title: 'Enregistrer le devis',
      message: `Confirmer l'enregistrement du devis ${devisData.numero || ''} ?`,
      type: 'info',
      confirmText: 'Enregistrer',
      cancelText: 'Annuler'
    })
    if (!saveOk) return

    const totaux = calculerTotaux()
    const devisComplet = { ...devisData, ...totaux, dateModification: new Date().toISOString().split('T')[0] }

    if (devisId) {
      updateDevis(devisId, devisComplet)
      addLog({ module: 'DEVIS_CHAUDRONNERIE', action: 'MODIFICATION', utilisateur: 'Utilisateur', apres: { numero: devisData.numero, montantTTC: totaux.ttc } })
      ajouterNotification({
        type: 'INFO',
        icone: '✅',
        titre: 'SUCCÈS',
        message: `Devis ${devisData.numero} modifié avec succès - Montant: ${formatFCFA(totaux.ttc)}`,
        lien: '/devis/liste'
      })
    } else {
      const nouveau = addDevis(devisComplet)
      setDevisId(nouveau.id)
      addLog({ module: 'DEVIS_CHAUDRONNERIE', action: 'CREATION', utilisateur: 'Utilisateur', apres: { numero: nouveau.numero, montantTTC: totaux.ttc } })
      ajouterNotification({
        type: 'INFO',
        icone: '✅',
        titre: 'SUCCÈS',
        message: `Devis ${nouveau.numero} enregistré avec succès - Montant: ${formatFCFA(totaux.ttc)}`,
        lien: '/devis/liste'
      })
    }
    effacerBrouillon()
    navigate('/devis/liste')
  }

  const handleGenerePDF = async () => {
    if (!devisData.clientId) {
      ajouterNotification({
        type: 'ATTENTION',
        icone: '⚠️',
        titre: 'VALIDATION',
        message: 'Veuillez sélectionner un client avant de générer le PDF'
      })
      return
    }
    
    const client = clients.find(c => c.id === devisData.clientId);
    const totaux = calculerTotaux();
    
    // Préparer les données pour le template avec tous les détails
    const lignesAvecMontant = devisData.lignes.map(l => ({
      designation: l.designation || `${l.typeTravail || 'Travail'} - ${l.materiau || 'Acier'}`,
      typeTravail: l.typeTravail,
      materiau: l.materiau,
      epaisseur: l.epaisseur,
      surface: l.surface,
      unite: `${l.surface || 0}m²`,
      qte: parseFloat(l.quantite) || 0,
      pu: parseFloat(l.pu) || 0,
      montant: (parseFloat(l.quantite) || 0) * (parseFloat(l.pu) || 0)
    }));
    
    const templateData = {
      reference: devisData.numero,
      objet: devisData.objet || 'Chaudronnerie',
      type: 'CHAUDRONNERIE',
      notes: devisData.notes || '',
      statut: devisData.statut || 'BROUILLON',
      client: {
        nom: client?.nom || '—',
        interlocuteur: client?.contactNom || '—',
        site: devisData.lieuInstallation || client?.ville || '—'
      },
      infos: {
        date: devisData.date,
        validite: '30 jours',
        etabliPar: 'SIKA INDUSTRIE',
        tel: '(225) 07 97 25 25 26'
      },
      lignes: lignesAvecMontant,
      montantBrut: totaux.montantBrut,
      remise: totaux.remise,
      montantHT: totaux.montantHT,
      tva: totaux.tva,
      ttc: totaux.ttc,
      afficherSignature: devisData.afficherSignature !== false
    };

    printDevisHTML(templateData);
    
    addLog({ module: 'DEVIS_CHAUDRONNERIE', action: 'EXPORT_PDF', utilisateur: 'Utilisateur', apres: { numero: devisData.numero } });
    ajouterNotification({
      type: 'INFO',
      icone: '📄',
      titre: 'PDF GÉNÉRÉ',
      message: 'Devis ouvert dans une nouvelle fenêtre pour impression'
    });
  }

  const clientSelectionne = clients.find(c => c.id === devisData.clientId)
  const totaux = calculerTotaux()

  return (
    <div className="min-h-screen bg-navyClair w-full min-w-0">
      <div className="w-full min-w-0">
        <BrouillonAlerte visible={brouillonRestaure} onReset={effacerBrouillon} />
        
        <div className="bg-surface rounded-lg shadow-md p-4 mb-6 flex flex-wrap gap-3">
          <button onClick={handleNouveau} className="flex items-center gap-2 px-4 py-2 bg-bleu text-white rounded-lg hover:bg-opacity-90 shadow-xs font-bold transition">
            ➕ Nouveau
          </button>
          <button onClick={handleEnregistrer} className="flex items-center gap-2 px-4 py-2 bg-vert text-white rounded-lg hover:bg-opacity-90 shadow-xs font-bold transition">
            💾 Enregistrer
          </button>
          <button onClick={handleGenerePDF} className="flex items-center gap-2 px-4 py-2 bg-rouge text-white rounded-lg hover:bg-opacity-90 shadow-xs font-bold transition">
            📄 PDF
          </button>
          <button
            onClick={() => setDevisData(prev => ({ ...prev, tvaActive: !prev.tvaActive }))}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition font-medium ${devisData.tvaActive ? 'bg-vert text-white hover:bg-opacity-90 shadow-xs font-bold' : 'bg-slate-200 text-slate-700 border border-slate-300 hover:bg-slate-300 shadow-xs font-semibold'}`}
          >
            🔄 TVA 18% : {devisData.tvaActive ? 'Activée' : 'Désactivée'}
          </button>
          <button
            type="button"
            onClick={() => setDevisData(prev => ({ ...prev, afficherSignature: prev.afficherSignature === undefined ? false : !prev.afficherSignature }))}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition font-medium ${devisData.afficherSignature !== false ? 'bg-bleu text-white hover:bg-opacity-90 shadow-xs font-bold' : 'bg-slate-200 text-slate-700 border border-slate-300 hover:bg-slate-300 shadow-xs font-semibold'}`}
            title="Activer ou désactiver l'affichage de la signature sur ce devis"
          >
            ✍️ Signature : {devisData.afficherSignature !== false ? 'Affichée' : 'Désactivée'}
          </button>
        </div>

        <div className="bg-surface rounded-lg shadow-md p-6 mb-6">
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-semibold text-navy">N° Devis</label>
                <button
                  type="button"
                  onClick={() => setDevisData(prev => ({ ...prev, numero: getNextNumero() }))}
                  className="px-2.5 py-1 text-xs font-bold text-bleu bg-blue-50 hover:bg-bleu hover:text-white border border-blue-200 rounded-md shadow-xs transition-all flex items-center gap-1"
                  title="Générer automatiquement le prochain numéro libre"
                >
                  🔄 N° suivant
                </button>
              </div>
              <input
                type="text"
                value={devisData.numero || ''}
                onChange={(e) => setDevisData(prev => ({ ...prev, numero: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg font-bold text-navy focus:outline-none ${
                  numeroEstDoublon ? 'border-red-500 bg-red-50 text-red-900' : 'border-argent bg-white focus:border-rouge'
                }`}
                placeholder="Ex: N°991/SIKA/2026"
              />
              {numeroEstDoublon && (
                <p className="text-xs text-red-600 font-semibold mt-1">
                  ⚠️ Ce numéro est déjà attribué à un autre devis.
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy mb-2">Date</label>
              <input type="date" value={devisData.date} onChange={(e) => setDevisData(prev => ({ ...prev, date: e.target.value }))} className="w-full px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge" />
            </div>
          </div>
          
          <div className="mb-4">
            <label className="block text-sm font-semibold text-navy mb-2">Client</label>
            <ClientSelect value={devisData.clientId} onChange={(clientId) => setDevisData(prev => ({ ...prev, clientId }))} />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-semibold text-navy mb-2">Objet</label>
            <input type="text" value={devisData.objet} onChange={(e) => setDevisData(prev => ({ ...prev, objet: e.target.value }))} className="w-full px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge" placeholder="Ex: Fabrication de structure métallique..." />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-semibold text-navy mb-2">Lieu d'installation</label>
            <input type="text" value={devisData.lieuInstallation} onChange={(e) => setDevisData(prev => ({ ...prev, lieuInstallation: e.target.value }))} className="w-full px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge" placeholder="Ex: Zone industrielle..." />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-semibold text-navy mb-2">Notes / Observations</label>
            <textarea
              value={devisData.notes || ''}
              onChange={(e) => setDevisData(prev => ({ ...prev, notes: e.target.value }))}
              rows={3}
              placeholder="Informations complémentaires, conditions particulières, remarques client..."
              className="w-full px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge resize-vertical"
            />
          </div>
          
          {clientSelectionne && (
            <div className="bg-rougeClair border-l-4 border-rouge p-4 rounded">
              <p className="text-sm text-navy"><strong>{clientSelectionne.nom}</strong> - {clientSelectionne.ville}</p>
            </div>
          )}
        </div>

        <div className="bg-surface rounded-lg shadow-md p-6 mb-6">
          <h2 className="text-xl font-bold text-navy mb-4 border-b-2 border-rouge pb-2">Détail des travaux de chaudronnerie</h2>
          
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-navy text-white">
                  <th className="border border-argent px-4 py-2 text-left">DÉSIGNATION</th>
                  <th className="border border-argent px-4 py-2 text-center w-32">TYPE TRAVAIL</th>
                  <th className="border border-argent px-4 py-2 text-center w-32">MATÉRIAU</th>
                  <th className="border border-argent px-4 py-2 text-center w-24">ÉP. (mm)</th>
                  <th className="border border-argent px-4 py-2 text-center w-24">SURF. (m²)</th>
                  <th className="border border-argent px-4 py-2 text-right w-32">PU (FCFA/m²)</th>
                  <th className="border border-argent px-4 py-2 text-right w-32">MONTANT (FCFA)</th>
                  <th className="border border-argent px-4 py-2 text-center w-20">Actions</th>
                </tr>
              </thead>
              <tbody>
                {devisData.lignes.map((ligne, index) => {
                  const montant = calculerMontant(ligne)
                  return (
                    <tr key={ligne.id} className={index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}>
                      <td className="border border-argent px-4 py-2">
                        <DesignationInput
                          value={ligne.designation}
                          onChange={(val) => modifierLigne(ligne.id, 'designation', val)}
                          placeholder="Désignation..."
                        />
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <select value={ligne.typeTravail} onChange={(e) => modifierLigne(ligne.id, 'typeTravail', e.target.value)} className="w-full px-2 py-1 border border-argent rounded focus:outline-none focus:border-rouge">
                          {TYPES_TRAVAUX.map(type => <option key={type} value={type}>{type}</option>)}
                        </select>
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <select value={ligne.materiau} onChange={(e) => modifierLigne(ligne.id, 'materiau', e.target.value)} className="w-full px-2 py-1 border border-argent rounded focus:outline-none focus:border-rouge">
                          {MATERIAUX.map(mat => <option key={mat} value={mat}>{mat}</option>)}
                        </select>
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <select value={ligne.epaisseur} onChange={(e) => modifierLigne(ligne.id, 'epaisseur', e.target.value)} className="w-full px-2 py-1 border border-argent rounded text-center focus:outline-none focus:border-rouge">
                          {EPAISSEURS_STANDARD.map(ep => <option key={ep} value={ep}>{ep}</option>)}
                        </select>
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <input type="number" step="0.01" value={ligne.surface} onChange={(e) => modifierLigne(ligne.id, 'surface', e.target.value)} className="w-full px-2 py-1 border border-argent rounded text-center focus:outline-none focus:border-rouge" />
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <input type="number" value={ligne.pu} onChange={(e) => modifierLigne(ligne.id, 'pu', e.target.value)} className="w-full px-2 py-1 border border-argent rounded text-right focus:outline-none focus:border-rouge" />
                      </td>
                      <td className="border border-argent px-4 py-2 text-right font-semibold text-navy">{formatFCFA(montant)}</td>
                      <td className="border border-argent px-4 py-2 text-center">
                        <button onClick={() => supprimerLigne(ligne.id)} className="p-1 px-2 bg-red-50 hover:bg-rouge hover:text-white text-rouge border border-red-200 rounded-md shadow-xs transition-all text-xs font-bold" title="Supprimer">🗑</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          
          <button onClick={ajouterLigne} className="mt-4 px-4 py-2 bg-bleu text-white rounded-lg hover:bg-opacity-90 transition">➕ Ajouter une ligne</button>
          
          <div className="mt-6 border-t-2 border-argent pt-4 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-navy font-semibold">MONTANT BRUT</span>
              <span className="text-lg font-bold text-navy">{formatFCFA(totaux.montantBrut)}</span>
            </div>
            
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="text-navy font-semibold">REMISE</span>
                <input type="number" min="0" max="100" value={devisData.tauxRemise} onChange={(e) => setDevisData(prev => ({ ...prev, tauxRemise: e.target.value }))} className="w-16 px-2 py-1 border border-argent rounded text-center focus:outline-none focus:border-rouge" />
                <span className="text-navy">%</span>
              </div>
              <span className="text-lg font-bold text-rouge">- {formatFCFA(totaux.remise)}</span>
            </div>
            
            <div className="flex justify-between items-center bg-rougeClair p-2 rounded">
              <span className="text-navy font-bold">MONTANT TOTAL HT</span>
              <span className="text-xl font-bold text-navy">{formatFCFA(totaux.montantHT)}</span>
            </div>
            
            {devisData.tvaActive && (
              <div className="flex justify-between items-center">
                <span className="text-navy font-semibold">TVA 18%</span>
                <span className="text-lg font-bold text-rouge">{formatFCFA(totaux.tva)}</span>
              </div>
            )}
            
            <div className="flex justify-between items-center bg-navy text-white p-3 rounded-lg">
              <span className="font-bold text-lg">MONTANT TTC</span>
              <span className="text-2xl font-bold">{formatFCFA(totaux.ttc)}</span>
            </div>
          </div>
        </div>

        <div className="hidden">
          <div ref={pdfRef} className="bg-surface p-8" style={{ width: '210mm' }}>
            <div className="text-center mb-8">
              <h1 className="text-3xl font-bold text-navy mb-2">SIKA INDUSTRIE</h1>
              <h2 className="text-xl text-bleu">DEVIS CHAUDRONNERIE</h2>
              <p className="text-sm text-navy mt-2">{devisData.numero}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
