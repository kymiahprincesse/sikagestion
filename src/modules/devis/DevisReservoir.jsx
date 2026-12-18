import { useState, useEffect } from 'react'
import { useNotifications } from '../../components/NotificationProvider'
import { useDevisStore } from '../../store/useDevisStore'
import { useAuditStore } from '../../store/useAuditStore'
import { useClientsStore } from '../../store/useClientsStore'
import { useNotificationsStore } from '../../store/useNotificationsStore'
import ClientSelect from '../../components/ClientSelect'
import { formatFCFA } from '../../utils/format'
import { printDevisHTML } from '../../utils/devisTemplate'
import { useNavigate, useLocation } from 'react-router-dom'
import DesignationInput from '../../components/DesignationInput'
import { useDevisDraft } from '../../hooks/useDevisDraft'
import BrouillonAlerte from '../../components/BrouillonAlerte'

const LIGNE_COMMERCIALE_VIDE = {
  id: Date.now(),
  designation: '',
  qte: 0,
  pu: 0
}

const LIGNES_PREDEFINES = [
  { designation: 'Mobilisation', qte: 6, pu: 0 },
  { designation: 'Cintrage', qte: 1, pu: 0 },
  { designation: 'Peinture', qte: 1, pu: 0 }
]

export default function DevisReservoir() {
  const navigate = useNavigate()
  const location = useLocation()
  const { devis, addDevis, updateDevis, getNextNumero, getDevisById } = useDevisStore()
  const { addLog } = useAuditStore()
  const { clients } = useClientsStore()
  const { ajouterNotification } = useNotificationsStore()
  const { confirm } = useNotifications()

  const [devisData, setDevisData] = useState(() => ({
    numero: location.state?.devisId ? '' : getNextNumero(),
    date: new Date().toISOString().split('T')[0],
    clientId: null,
    type: 'RESERVOIR',
    objet: '',

    // Lignes commerciales
    lignesCommerciales: LIGNES_PREDEFINES.map((l, i) => ({ ...l, id: Date.now() + i })),
    tauxRemise: 10,

    // Modalités de paiement
    modalitesPaiement: [
      { libelle: 'À la commande', pourcentage: 50 },
      { libelle: 'Avancement des travaux', pourcentage: 45 },
      { libelle: 'Réception définitive', pourcentage: 5 }
    ],
    tvaActive: true,
    notes: '',
    statut: 'BROUILLON'
  }))

  const [devisId, setDevisId] = useState(null)
  const isEditing = Boolean(location.state?.devisId || devisId)
  const { brouillonRestaure, effacerBrouillon } = useDevisDraft('reservoir', devisData, setDevisData, isEditing)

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
            type: devisExist.type || 'RESERVOIR',
            objet: devisExist.objet || '',
            notes: devisExist.notes || '',
            lignesCommerciales: devisExist.lignesCommerciales?.length > 0 ? devisExist.lignesCommerciales : LIGNES_PREDEFINES.map((l, i) => ({ ...l, id: Date.now() + i })),
            tauxRemise: devisExist.tauxRemise || 10,
            modalitesPaiement: devisExist.modalitesPaiement?.length > 0 ? devisExist.modalitesPaiement : [
              { libelle: 'À la commande', pourcentage: 50 },
              { libelle: 'Avancement des travaux', pourcentage: 45 },
              { libelle: 'Réception définitive', pourcentage: 5 }
            ],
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
  }, [location.state?.devisId, getDevisById, ajouterNotification])

  // Calculs commerciaux (ordre OBLIGATOIRE)
  const calculerTotaux = () => {
    const montantBrut = devisData.lignesCommerciales.reduce((sum, ligne) => {
      const qte = parseFloat(ligne.qte) || 0
      const pu = parseFloat(ligne.pu) || 0
      return sum + (qte * pu)
    }, 0)
    
    const tauxRemise = parseFloat(devisData.tauxRemise) || 0
    const remise = montantBrut * (tauxRemise / 100)
    const montantHT = montantBrut - remise
    const tva = devisData.tvaActive ? montantHT * 0.18 : 0
    const ttc = montantHT + tva
    
    return { montantBrut, remise, montantHT, tva, ttc }
  }

  // Gestion des lignes commerciales
  const ajouterLigneCommerciale = () => {
    setDevisData(prev => ({
      ...prev,
      lignesCommerciales: [...prev.lignesCommerciales, { ...LIGNE_COMMERCIALE_VIDE, id: Date.now() }]
    }))
  }

  const supprimerLigneCommerciale = async (id) => {
    if (devisData.lignesCommerciales.length <= 1) {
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
      lignesCommerciales: prev.lignesCommerciales.filter(l => l.id !== id)
    }))
  }

  const modifierLigneCommerciale = (id, champ, valeur) => {
    setDevisData(prev => ({
      ...prev,
      lignesCommerciales: prev.lignesCommerciales.map(l =>
        l.id === id ? { ...l, [champ]: valeur } : l
      )
    }))
  }

  // Actions principales
  const handleNouveau = async () => {
    const ok = await confirm({
      title: 'Nouveau devis',
      message: 'Créer un nouveau devis ? Les modifications non enregistrées seront perdues.',
      type: 'warning',
      confirmText: 'Créer',
      cancelText: 'Annuler'
    })
    if (ok) {
      setDevisData({
        numero: getNextNumero(),
        date: new Date().toISOString().split('T')[0],
        clientId: null,
        type: 'RESERVOIR',
        objet: '',
        lignesCommerciales: LIGNES_PREDEFINES.map((l, i) => ({ ...l, id: Date.now() + i })),
        tauxRemise: 10,
        modalitesPaiement: [
          { libelle: 'À la commande', pourcentage: 50 },
          { libelle: 'Avancement des travaux', pourcentage: 45 },
          { libelle: 'Réception définitive', pourcentage: 5 }
        ],
        tvaActive: true,
        notes: '',
        statut: 'BROUILLON'
      })
      setDevisId(null)
      effacerBrouillon()
      
      addLog({
        module: 'DEVIS_RESERVOIR',
        action: 'NOUVEAU',
        utilisateur: 'Utilisateur'
      })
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
    const devisComplet = {
      ...devisData,
      ...totaux,
      dateModification: new Date().toISOString().split('T')[0]
    }

    try {
      if (devisId) {
        await updateDevis(devisId, devisComplet)
        addLog({
          module: 'DEVIS_RESERVOIR',
          action: 'MODIFICATION',
          utilisateur: 'Utilisateur',
          apres: { numero: devisData.numero, montantTTC: totaux.ttc }
        })
        ajouterNotification({
          type: 'INFO', icone: '✅', titre: 'SUCCÈS',
          message: `Devis ${devisData.numero} modifié - ${formatFCFA(totaux.ttc)}`,
          lien: '/devis/liste'
        })
        effacerBrouillon()
    navigate('/devis/liste')
      } else {
        const nouveau = await addDevis(devisComplet)
        setDevisId(nouveau.id)
        addLog({ module: 'DEVIS_RESERVOIR', action: 'CREATION', utilisateur: 'Utilisateur', apres: { numero: nouveau.numero, montantTTC: totaux.ttc } })
        ajouterNotification({
          type: 'INFO', icone: '✅', titre: 'SUCCÈS',
          message: `Devis ${nouveau.numero} enregistré - ${formatFCFA(totaux.ttc)}`,
          lien: '/devis/liste'
        })
        effacerBrouillon()
    navigate('/devis/liste')
      }
    } catch (error) {
      console.error('Erreur enregistrement:', error)
      ajouterNotification({
        type: 'URGENT', icone: '❌', titre: 'ERREUR ENREGISTREMENT',
        message: `Échec: ${error?.message || 'Erreur inconnue'}`
      })
    }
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
    const lignesAvecMontant = devisData.lignesCommerciales.map(l => ({
      designation: l.designation || 'Ligne de devis',
      unite: 'U',
      qte: parseFloat(l.qte) || 0,
      pu: parseFloat(l.pu) || 0,
      montant: (parseFloat(l.qte) || 0) * (parseFloat(l.pu) || 0)
    }));
    
    const templateData = {
      reference: devisData.numero,
      objet: devisData.objet || 'Travaux réservoir',
      type: 'RÉSERVOIR',
      notes: devisData.notes || '',
      statut: devisData.statut || 'BROUILLON',
      client: {
        nom: client?.nom || '—',
        interlocuteur: client?.contactNom || '—',
        adresse: client?.adresse || '—',
        telephone: client?.telephone || '',
        email: client?.contactEmail || '',
        raisonSociale: client?.raisonSociale || '',
        secteur: client?.secteur || '',
        ville: client?.ville || '',
        pays: client?.pays || 'Côte d\'Ivoire',
        conditionsPaiement: client?.conditionsPaiement || ''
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
    
    addLog({
      module: 'DEVIS_RESERVOIR',
      action: 'EXPORT_PDF',
      utilisateur: 'Utilisateur',
      apres: { numero: devisData.numero }
    });
    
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

        {/* BARRE ACTIONS */}
        <div className="bg-surface rounded-lg shadow-md p-4 mb-6 flex flex-wrap gap-3">
          <button
            onClick={handleNouveau}
            className="flex items-center gap-2 px-4 py-2 bg-bleu text-white rounded-lg hover:bg-opacity-90 shadow-xs font-bold transition"
          >
            ➕ Nouveau
          </button>
          <button
            onClick={handleEnregistrer}
            className="flex items-center gap-2 px-4 py-2 bg-vert text-white rounded-lg hover:bg-opacity-90 shadow-xs font-bold transition"
          >
            💾 Enregistrer
          </button>
          <button
            onClick={handleGenerePDF}
            className="flex items-center gap-2 px-4 py-2 bg-rouge text-white rounded-lg hover:bg-opacity-90 shadow-xs font-bold transition"
          >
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

        {/* EN-TÊTE DEVIS */}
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
              <div className="mt-2">
                <span className="text-xs font-semibold text-bleu uppercase tracking-wide">Type de devis</span>
                <div className="mt-1">
                  <span className="inline-flex items-center gap-2 px-3 py-1 bg-rouge text-white text-xs font-bold rounded-full uppercase tracking-wide">
                    <span className="w-2 h-2 rounded-full bg-surface" />
                    {devisData.type}
                  </span>
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy mb-2">Date</label>
              <input
                type="date"
                value={devisData.date}
                onChange={(e) => setDevisData(prev => ({ ...prev, date: e.target.value }))}
                className="w-full px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge"
              />
            </div>
          </div>
          
          <div className="mb-4">
            <label className="block text-sm font-semibold text-navy mb-2">Client</label>
            <ClientSelect
              value={devisData.clientId}
              onChange={(clientId) => setDevisData(prev => ({ ...prev, clientId }))}
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-semibold text-navy mb-2">Objet</label>
            <input
              type="text"
              value={devisData.objet || ''}
              onChange={(e) => setDevisData(prev => ({ ...prev, objet: e.target.value }))}
              className="w-full px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge"
              placeholder="Ex: Fabrication et montage d'un réservoir..."
            />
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
              <p className="text-sm text-navy">
                <strong>{clientSelectionne.nom}</strong> - {clientSelectionne.ville}, {clientSelectionne.pays}
              </p>
              <p className="text-xs text-bleu mt-1">{clientSelectionne.contactNom} - {clientSelectionne.contactTelephone}</p>
            </div>
          )}
        </div>

        {/* PRESTATIONS */}
        <div className="bg-surface rounded-lg shadow-md p-6 mb-6">
          <h2 className="text-xl font-bold text-navy mb-4 border-b-2 border-rouge pb-2">
            Détail des prestations
          </h2>
          
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-navy text-white">
                  <th className="border border-argent px-4 py-2 text-left">DÉSIGNATION</th>
                  <th className="border border-argent px-4 py-2 text-center w-24">QTÉ</th>
                  <th className="border border-argent px-4 py-2 text-right w-32">PU (FCFA)</th>
                  <th className="border border-argent px-4 py-2 text-right w-32">MONTANT (FCFA)</th>
                  <th className="border border-argent px-4 py-2 text-center w-20">Actions</th>
                </tr>
              </thead>
              <tbody>
                {devisData.lignesCommerciales.map((ligne, index) => {
                  const qte = parseFloat(ligne.qte) || 0
                  const pu = parseFloat(ligne.pu) || 0
                  const montantAuto = qte * pu
                  
                  return (
                    <tr key={ligne.id} className={index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}>
                      <td className="border border-argent px-4 py-2">
                        <DesignationInput
                          value={ligne.designation}
                          onChange={(val) => modifierLigneCommerciale(ligne.id, 'designation', val)}
                          placeholder="Désignation..."
                        />
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <input
                          type="number"
                          value={ligne.qte}
                          onChange={(e) => modifierLigneCommerciale(ligne.id, 'qte', e.target.value)}
                          className="w-full px-2 py-1 border border-argent rounded text-center focus:outline-none focus:border-rouge"
                        />
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <input
                          type="number"
                          value={ligne.pu || ''}
                          onChange={(e) => modifierLigneCommerciale(ligne.id, 'pu', e.target.value)}
                          placeholder="0"
                          className="w-full px-2 py-1 border-2 border-rouge rounded text-right font-semibold focus:outline-none focus:ring-2 focus:ring-rouge bg-rougeClair"
                        />
                      </td>
                      <td className="border border-argent px-3 py-2">
                        <input
                          type="number"
                          value={ligne.montant !== '' && ligne.montant !== undefined ? ligne.montant : montantAuto || ''}
                          onChange={(e) => modifierLigneCommerciale(ligne.id, 'montant', e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                          placeholder={montantAuto > 0 ? String(montantAuto) : '0'}
                          min="0" step="1"
                          className="w-full px-2 py-1 border-2 border-navy rounded text-right font-bold text-navy focus:outline-none focus:ring-2 focus:ring-navy bg-navyClair"
                          title="Saisissable — laissez vide pour calculer auto (Qte x PU)"
                        />
                        {(ligne.montant === '' || ligne.montant === undefined) && montantAuto > 0 && (
                          <div className="text-right text-xs text-gray-400 mt-0.5">= {qte}x{pu}</div>
                        )}
                      </td>
                      <td className="border border-argent px-4 py-2 text-center">
                        <button
                          onClick={() => supprimerLigneCommerciale(ligne.id)}
                          className="p-1 px-2 bg-red-50 hover:bg-rouge hover:text-white text-rouge border border-red-200 rounded-md shadow-xs transition-all text-xs font-bold"
                          title="Supprimer"
                        >
                          🗑
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          
          <button
            onClick={ajouterLigneCommerciale}
            className="mt-4 px-4 py-2 bg-bleu text-white rounded-lg hover:bg-opacity-90 transition"
          >
            ➕ Ajouter une ligne
          </button>
          
          {/* CALCULS (ordre OBLIGATOIRE) */}
          <div className="mt-6 border-t-2 border-argent pt-4 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-navy font-semibold">MONTANT BRUT</span>
              <span className="text-lg font-bold text-navy">{formatFCFA(totaux.montantBrut)}</span>
            </div>
            
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="text-navy font-semibold">REMISE</span>
                <input
                  type="number"
                  value={devisData.tauxRemise}
                  onChange={(e) => setDevisData(prev => ({ ...prev, tauxRemise: e.target.value }))}
                  className="w-16 px-2 py-1 border border-argent rounded text-center focus:outline-none focus:border-rouge"
                />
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
          
          {/* MODALITÉS DE PAIEMENT */}
          <div className="mt-6 border-t-2 border-argent pt-4">
            <h3 className="text-lg font-bold text-navy mb-3">Modalités de paiement</h3>
            <div className="space-y-2">
              {devisData.modalitesPaiement.map((modalite, index) => (
                <div key={index} className="flex items-center gap-4">
                  <input
                    type="text"
                    value={modalite.libelle}
                    onChange={(e) => {
                      const nouvelles = [...devisData.modalitesPaiement]
                      nouvelles[index].libelle = e.target.value
                      setDevisData(prev => ({ ...prev, modalitesPaiement: nouvelles }))
                    }}
                    className="flex-1 px-3 py-2 border border-argent rounded-lg focus:outline-none focus:border-rouge"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={modalite.pourcentage}
                      onChange={(e) => {
                        const nouvelles = [...devisData.modalitesPaiement]
                        nouvelles[index].pourcentage = parseFloat(e.target.value) || 0
                        setDevisData(prev => ({ ...prev, modalitesPaiement: nouvelles }))
                      }}
                      className="w-20 px-2 py-2 border border-argent rounded-lg text-center focus:outline-none focus:border-rouge"
                    />
                    <span className="text-navy font-semibold">%</span>
                    <span className="text-bleu font-semibold w-32 text-right">
                      {formatFCFA(totaux.ttc * (modalite.pourcentage / 100))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* BARRE ACTIONS BAS */}
      <div className="bg-surface border-t-4 border-rouge shadow-lg rounded-lg mt-6 px-4 py-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={handleNouveau} className="flex items-center gap-2 px-4 py-2 bg-bleu text-white rounded-lg hover:bg-opacity-90 transition font-medium text-sm">
              ➕ Nouveau
            </button>
            <button
              onClick={() => setDevisData(prev => ({ ...prev, tvaActive: !prev.tvaActive }))}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg transition font-medium text-sm ${devisData.tvaActive ? 'bg-vert text-white hover:bg-opacity-90 shadow-xs font-bold' : 'bg-slate-200 text-slate-700 border border-slate-300 hover:bg-slate-300 shadow-xs font-semibold'}`}
            >
              🔄 TVA : {devisData.tvaActive ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-navy font-bold text-sm hidden sm:block">TTC : {formatFCFA(totaux.ttc)}</span>
            <button onClick={handleGenerePDF} className="flex items-center gap-2 px-4 py-2 bg-rouge text-white rounded-lg hover:bg-opacity-90 transition font-medium text-sm">
              📄 PDF
            </button>
            <button onClick={handleEnregistrer} className="flex items-center gap-2 px-5 py-3 bg-vert text-white rounded-lg hover:bg-opacity-90 transition font-bold text-base shadow-lg">
              💾 Enregistrer
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
