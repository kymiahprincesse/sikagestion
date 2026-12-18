import { useState, useRef, useEffect } from 'react'
import { useNotifications } from '../../components/NotificationProvider'
import { useDevisStore } from '../../store/useDevisStore'
import { useAuditStore } from '../../store/useAuditStore'
import { useClientsStore } from '../../store/useClientsStore'
import { useNotificationsStore } from '../../store/useNotificationsStore'
import ClientSelect from '../../components/ClientSelect'
import { formatDateLong, formatFCFA, generateSecureId } from '../../utils/format'
import { printDevisHTML } from '../../utils/devisTemplate'
import { useNavigate, useLocation } from 'react-router-dom'
import DesignationInput from '../../components/DesignationInput'
import { useDevisDraft } from '../../hooks/useDevisDraft'
import BrouillonAlerte from '../../components/BrouillonAlerte'

const TYPES_TOLE = [
  'Galvanisé',
  'Inox 304',
  'Inox 316',
  'Aluminium',
  'Acier noir'
]

const UNITES_PRIX = [
  { value: 'piece', label: 'par pièce' },
  { value: 'ml', label: 'par ml' }
]

const LIGNE_VIDE = {
  designation: '',
  qte: 0,
  pu: 0
}
const nouvelleLigne = () => ({ ...LIGNE_VIDE, id: generateSecureId('LIG') })

export default function DevisPliage() {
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
    date: '',
    clientId: null,
    type: 'PLIAGE',
    objet: '',
    notes: '',
    lignes: [nouvelleLigne()],
    tauxRemise: 0,
    statut: 'BROUILLON',
    tvaActive: true,
    afficherSignature: true
  }))

  const [specifications, setSpecifications] = useState({
    typeTole: 'Galvanisé',
    epaisseur: 0,
    nombrePlis: 0,
    unitePrix: 'piece'
  })

  const [devisId, setDevisId] = useState(null)
  const isEditing = Boolean(location.state?.devisId || devisId)
  const { brouillonRestaure, effacerBrouillon } = useDevisDraft('pliage', devisData, setDevisData, isEditing)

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
            type: devisExist.type || 'PLIAGE',
            objet: devisExist.objet || '',
            notes: devisExist.notes || '',
            lignes: devisExist.lignes?.length > 0 ? devisExist.lignes : [nouvelleLigne()],
            statut: devisExist.statut || 'BROUILLON',
            tvaActive: devisExist.tvaActive !== undefined ? devisExist.tvaActive : true,
            tauxRemise: devisExist.tauxRemise || 0
          })
          setSpecifications(devisExist.specifications || { typeTole: 'Galvanisé', epaisseur: 0, nombrePlis: 0, unitePrix: 'piece' })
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
    const qte = parseFloat(ligne.qte) || 0
    const pu = parseFloat(ligne.pu) || 0
    return qte * pu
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

  const dupliquerLigne = (ligne) => {
    const nouvelleLigneCopiee = { ...ligne, id: generateSecureId('LIG') }
    const index = devisData.lignes.findIndex(l => l.id === ligne.id)
    const nouvellesLignes = [...devisData.lignes]
    nouvellesLignes.splice(index + 1, 0, nouvelleLigneCopiee)
    setDevisData(prev => ({ ...prev, lignes: nouvellesLignes }))
  }

  const deplacerLigne = (index, direction) => {
    const newIndex = direction === 'up' ? index - 1 : index + 1
    if (newIndex < 0 || newIndex >= devisData.lignes.length) return

    const nouvellesLignes = [...devisData.lignes]
    const temp = nouvellesLignes[index]
    nouvellesLignes[index] = nouvellesLignes[newIndex]
    nouvellesLignes[newIndex] = temp
    setDevisData(prev => ({ ...prev, lignes: nouvellesLignes }))
  }

  const modifierLigne = (id, champ, valeur) => {
    setDevisData(prev => ({
      ...prev,
      lignes: prev.lignes.map(l => 
        l.id === id ? { ...l, [champ]: valeur } : l
      )
    }))
  }

  const validerDevis = () => {
    const erreurs = []

    if (!devisData.clientId) {
      erreurs.push('Le client est obligatoire')
    }

    if (devisData.lignes.length === 0) {
      erreurs.push('Le devis doit contenir au moins une ligne')
    }

    devisData.lignes.forEach((ligne, index) => {
      if (!ligne.designation) {
        erreurs.push(`Ligne ${index + 1}: La désignation est obligatoire`)
      }
      const qte = parseFloat(ligne.qte) || 0
      if (qte <= 0) {
        erreurs.push(`Ligne ${index + 1}: La quantité doit être supérieure à 0`)
      }
      const pu = parseFloat(ligne.pu) || 0
      if (pu <= 0) {
        erreurs.push(`Ligne ${index + 1}: Le prix unitaire doit être supérieur à 0`)
      }
    })

    if (erreurs.length > 0) {
      ajouterNotification({
        type: 'ATTENTION',
        icone: '⚠️',
        titre: 'ERREURS DE VALIDATION',
        message: erreurs.join(', ')
      })
      return false
    }

    return true
  }

  const nouveauDevis = async () => {
    const ok = await confirm({
      title: 'Nouveau devis',
      message: 'Créer un nouveau devis ? Les modifications non enregistrées seront perdues.',
      type: 'warning',
      confirmText: 'Créer',
      cancelText: 'Annuler'
    })
    if (!ok) return
    setDevisData({
      numero: getNextNumero(),
      date: '',
      clientId: null,
      objet: '',
      notes: '',
      lignes: [nouvelleLigne()],
      tauxRemise: 0,
      statut: 'BROUILLON',
      tvaActive: true
    })
    setSpecifications({
      typeTole: 'Galvanisé',
      epaisseur: 0,
      nombrePlis: 0,
      unitePrix: 'piece'
    })
    setDevisId(null)
      effacerBrouillon()
  }

  const enregistrerDevis = async () => {
    if (!validerDevis()) return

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
      specifications,
      montantBrut: totaux.montantBrut,
      remise: totaux.remise,
      montantHT: totaux.montantHT,
      montantTVA: totaux.tva,
      montantTTC: totaux.ttc,
      type: 'PLIAGE',
      dateModification: new Date().toISOString().split('T')[0]
    }

    try {
      if (devisId) {
        await updateDevis(devisId, devisComplet)
        addLog({
          module: 'DEVIS_PLIAGE',
          action: 'MODIFICATION',
          utilisateur: 'Utilisateur',
          apres: { numero: devisData.numero, montantTTC: totaux.ttc }
        })
        ajouterNotification({
          type: 'INFO',
          icone: '✅',
          titre: 'SUCCÈS',
          message: `Devis ${devisData.numero} modifié avec succès - Montant: ${formatFCFA(totaux.ttc)}`,
          lien: '/devis/liste'
        })
      } else {
        const nouveau = await addDevis(devisComplet)
        setDevisId(nouveau.id)
        addLog({
          module: 'DEVIS_PLIAGE',
          action: 'CREATION',
          utilisateur: 'Utilisateur',
          apres: { numero: nouveau.numero, montantTTC: totaux.ttc }
        })
        ajouterNotification({
          type: 'INFO',
          icone: '✅',
          titre: 'SUCCÈS',
          message: `Devis ${nouveau.numero} enregistré avec succès - Montant: ${formatFCFA(totaux.ttc)}`,
        })
      }
      effacerBrouillon()
    navigate('/devis/liste')
    } catch (error) {
      console.error('Erreur lors de l\'enregistrement:', error)
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR',
        message: 'Erreur lors de l\'enregistrement du devis. Veuillez réessayer.'
      })
    }
  }

  const genererPDF = async () => {
    if (!validerDevis()) return

    const totaux = calculerTotaux()
    const devisComplet = {
      ...devisData,
      specifications,
      montantBrut: totaux.montantBrut,
      remise: totaux.remise,
      montantHT: totaux.montantHT,
      montantTVA: totaux.tva,
      montantTTC: totaux.ttc,
      type: 'PLIAGE',
      statut: 'VALIDE'
    }

    if (!devisId) {
      const nouveau = addDevis(devisComplet)
      setDevisId(nouveau.id)
    } else {
      updateDevis(devisId, devisComplet)
    }

    addLog({
      module: 'devis_pliage',
      action: 'PDF_GENERATE',
      apres: devisComplet,
      impactFinancier: totaux.ttc
    })

    try {
      const client = clients.find(c => c.id === devisData.clientId);
      
      // Préparer les données pour le template avec tous les détails
      const lignesAvecMontant = devisData.lignes.map(l => ({
        designation: l.designation || `Pliage ${l.typeTole || 'Tôle'}`,
        typeTole: l.typeTole,
        epaisseur: l.epaisseur,
        longueur: l.longueur,
        nombrePlis: l.nombrePlis,
        unite: l.epaisseur ? `${l.epaisseur}mm` : '—',
        qte: parseFloat(l.qte) || 0,
        pu: parseFloat(l.pu) || 0,
        montant: (parseFloat(l.qte) || 0) * (parseFloat(l.pu) || 0)
      }));
      
      const templateData = {
        reference: devisData.numero,
        objet: devisData.objet || `Pliage ${specifications.typeTole || 'Tôle'} ${specifications.epaisseur || ''}mm`,
        type: 'PLIAGE',
        notes: devisData.notes || '',
        statut: devisData.statut || 'BROUILLON',
        client: {
          nom: client?.nom || '—',
          interlocuteur: client?.contactNom || '—',
          site: client?.ville || '—'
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
        ttc: totaux.ttc
      };

      printDevisHTML(templateData);
      
      ajouterNotification({
        type: 'INFO',
        icone: '📄',
        titre: 'PDF GÉNÉRÉ',
        message: 'Devis ouvert dans une nouvelle fenêtre pour impression'
      });
    } catch (error) {
      console.error('Erreur PDF:', error);
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR PDF',
        message: 'Erreur lors de la génération: ' + error.message
      });
    }
  }

  const totaux = calculerTotaux()
  const clientSelectionne = clients.find(c => c.id === devisData.clientId)

  return (
    <div className="min-h-screen bg-navyClair p-6">
      {/* BARRE ACTIONS */}
      <div className="bg-surface border-b-4 border-rouge p-4 mb-6 rounded-lg shadow-lg sticky top-0 z-10">
        <div className="flex gap-3 flex-wrap">
          <button
            onClick={nouveauDevis}
            className="px-4 py-2 bg-bleu text-white rounded-lg hover:bg-bleu/90 transition-colors font-medium"
          >
            ➕ Nouveau
          </button>
          <button
            onClick={enregistrerDevis}
            className="px-4 py-2 bg-vert text-white rounded-lg hover:bg-vert/90 transition-colors font-medium"
          >
            💾 Enregistrer
          </button>
          <button
            onClick={genererPDF}
            className="px-4 py-2 bg-rouge text-white rounded-lg hover:bg-rouge/90 transition-colors font-medium"
          >
            📄 PDF
          </button>
          <button
            onClick={() => setDevisData(prev => ({ ...prev, tvaActive: !prev.tvaActive }))}
            className={`px-4 py-2 rounded-lg hover:opacity-90 transition-colors font-medium ${devisData.tvaActive ? 'bg-vert text-white shadow-xs font-bold' : 'bg-slate-200 text-slate-700 border border-slate-300 hover:bg-slate-300 shadow-xs font-semibold'}`}
          >
            🔄 TVA 18% : {devisData.tvaActive ? 'Activée' : 'Désactivée'}
          </button>
        </div>
      </div>

      {/* FORMULAIRE */}
      <div className="bg-surface rounded-lg shadow-lg p-8">
        {/* EN-TÊTE */}
        <div className="border-b-2 border-rouge pb-6 mb-6">
          <div className="flex justify-between items-start mb-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 bg-navy rounded-full flex items-center justify-center">
                <div className="text-center">
                  <div className="text-white text-xs font-bold">sika</div>
                  <div className="text-white text-[8px] font-medium">INDUSTRIE</div>
                </div>
              </div>
            </div>
            <div className="text-right text-navy">
              <div className="flex items-center justify-end gap-2 text-sm">
                <span>Abidjan, le</span>
                <input
                  type="date"
                  value={devisData.date}
                  onChange={(e) => setDevisData({ ...devisData, date: e.target.value })}
                  className="border border-argent rounded px-2 py-1 text-sm text-navy bg-white focus:outline-none focus:ring-2 focus:ring-bleu print:hidden"
                />
                <span className="hidden print:inline">{devisData.date ? formatDateLong(devisData.date) : ''}</span>
              </div>
            </div>
          </div>

          <div className="mb-6 p-4 bg-navyClair rounded-lg border border-argent">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold text-bleu uppercase tracking-wider">Référence devis</span>
                <h1 className="text-2xl font-bold text-navy">DEVIS : {devisData.numero}</h1>
                <div className="mt-2 print:hidden">
                  <label className="text-xs font-semibold text-navy mr-2">Catégorie :</label>
                  <select
                    value={devisData.type || 'PLIAGE'}
                    onChange={(e) => setDevisData(prev => ({ ...prev, type: e.target.value }))}
                    className="border border-argent rounded px-2 py-1 text-xs text-navy bg-white focus:outline-none focus:ring-2 focus:ring-bleu"
                  >
                    <option value="PLIAGE">Pliage</option>
                    <option value="CALORIFUGE">Calorifuge</option>
                    <option value="RESERVOIR">Réservoir</option>
                    <option value="SOUDURE">Soudure</option>
                    <option value="CHARPENTE">Charpente</option>
                    <option value="TUYAUTERIE">Tuyauterie</option>
                    <option value="CHAUDRONNERIE">Chaudronnerie</option>
                  </select>
                </div>
              </div>
              <div className="w-full md:w-72">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-navy">Modifier le numéro :</label>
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
                  className={`w-full px-3 py-1.5 border rounded-lg font-bold text-navy text-sm focus:outline-none ${
                    numeroEstDoublon ? 'border-red-500 bg-red-50 text-red-900' : 'border-argent bg-white focus:ring-2 focus:ring-rouge'
                  }`}
                  placeholder="Ex: N°991/SIKA/2026"
                />
                {numeroEstDoublon && (
                  <p className="text-xs text-red-600 font-semibold mt-1">
                    ⚠️ Ce numéro est déjà attribué à un autre devis.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <ClientSelect
              value={devisData.clientId}
              onChange={(id) => setDevisData(prev => ({ ...prev, clientId: id }))}
              clients={clients}
            />
            <div>
              <label className="text-sm font-medium text-bleu block mb-1">OBJET</label>
              <textarea
                value={devisData.objet}
                onChange={(e) => setDevisData(prev => ({ ...prev, objet: e.target.value }))}
                placeholder="Description de la mission"
                rows={3}
                className="w-full px-4 py-2 border border-argent rounded-lg focus:outline-none focus:ring-2 focus:ring-rouge"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-bleu block mb-1">NOTES / OBSERVATIONS</label>
              <textarea
                value={devisData.notes || ''}
                onChange={(e) => setDevisData(prev => ({ ...prev, notes: e.target.value }))}
                placeholder="Informations complémentaires, conditions particulières, remarques client..."
                rows={3}
                className="w-full px-4 py-2 border border-argent rounded-lg focus:outline-none focus:ring-2 focus:ring-rouge"
              />
            </div>
          </div>
        </div>

        {/* TABLEAU - 4 COLONNES */}
        <div className="mb-6">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-navy text-white">
                  <th className="border border-argent px-4 py-3 text-left text-sm font-bold">DESIGNATION</th>
                  <th className="border border-argent px-4 py-3 text-center text-sm font-bold w-32">QTE</th>
                  <th className="border border-argent px-4 py-3 text-center text-sm font-bold w-32">PU</th>
                  <th className="border border-argent px-4 py-3 text-center text-sm font-bold w-40">MONTANT</th>
                  <th className="border border-argent px-4 py-3 text-center text-sm font-bold w-32">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {devisData.lignes.map((ligne, index) => {
                  const montant = calculerMontant(ligne)

                  return (
                    <tr key={ligne.id} className="hover:bg-rougeClair transition-colors">
                      <td className="border border-argent px-4 py-2">
                        <DesignationInput
                          value={ligne.designation}
                          onChange={(val) => modifierLigne(ligne.id, 'designation', val)}
                          placeholder="Description de la pièce..."
                        />
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <input
                          type="number"
                          value={ligne.qte}
                          onChange={(e) => modifierLigne(ligne.id, 'qte', parseInt(e.target.value) || 0)}
                          min="0"
                          step="1"
                          className="w-full px-2 py-1 border border-argent rounded text-center focus:outline-none focus:ring-1 focus:ring-rouge"
                        />
                      </td>
                      <td className="border border-argent px-4 py-2">
                        <input
                          type="number"
                          value={ligne.pu}
                          onChange={(e) => modifierLigne(ligne.id, 'pu', parseFloat(e.target.value) || 0)}
                          min="0"
                          step="1"
                          className="w-full px-2 py-1 border border-argent rounded text-right focus:outline-none focus:ring-1 focus:ring-rouge"
                        />
                      </td>
                      <td className="border border-argent px-4 py-2 bg-rougeClair">
                        <div className="text-right font-bold text-navy">{formatFCFA(montant)}</div>
                      </td>
                      <td className="border border-argent px-2 py-2">
                        <div className="flex gap-1 justify-center">
                          <button
                            onClick={() => dupliquerLigne(ligne)}
                            className="px-2 py-1 bg-bleu text-white rounded hover:bg-bleu/90 text-xs"
                            title="Dupliquer"
                          >
                            📋
                          </button>
                          <button
                            onClick={() => deplacerLigne(index, 'up')}
                            disabled={index === 0}
                            className="px-2 py-1 bg-argent text-navy rounded hover:bg-argent/80 text-xs disabled:opacity-30"
                            title="Monter"
                          >
                            ↑
                          </button>
                          <button
                            onClick={() => deplacerLigne(index, 'down')}
                            disabled={index === devisData.lignes.length - 1}
                            className="px-2 py-1 bg-argent text-navy rounded hover:bg-argent/80 text-xs disabled:opacity-30"
                            title="Descendre"
                          >
                            ↓
                          </button>
                          <button
                            onClick={() => supprimerLigne(ligne.id)}
                            className="px-2 py-1 bg-rouge text-white rounded hover:bg-rouge/90 text-xs"
                            title="Supprimer"
                          >
                            🗑
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <button
            onClick={ajouterLigne}
            className="mt-4 px-6 py-2 bg-rouge text-white rounded-lg hover:bg-rouge/90 transition-colors font-medium"
          >
            ➕ Ajouter une ligne
          </button>
        </div>

        {/* TOTAUX */}
        <div className="flex justify-end">
          <div className="w-full md:w-1/2 bg-navyClair p-4 rounded-lg border-2 border-rouge">
            <div className="space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-argent">
                <span className="font-bold text-navy">MONTANT BRUT HT</span>
                <span className="font-bold text-navy text-lg">{formatFCFA(totaux.montantBrut)}</span>
              </div>

              <div className="flex justify-between items-center gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-navy">REMISE</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={devisData.tauxRemise}
                    onChange={(e) => setDevisData(prev => ({ ...prev, tauxRemise: e.target.value }))}
                    className="w-16 px-2 py-1 border border-argent rounded text-center focus:outline-none focus:ring-1 focus:ring-rouge"
                  />
                  <span className="text-navy">%</span>
                </div>
                <span className="font-bold text-rouge">- {formatFCFA(totaux.remise)}</span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-argent bg-rougeClair p-2 rounded">
                <span className="font-bold text-navy">MONTANT TOTAL HT</span>
                <span className="font-bold text-navy text-lg">{formatFCFA(totaux.montantHT)}</span>
              </div>
              
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="tva-checkbox"
                    checked={devisData.tvaActive}
                    onChange={(e) => setDevisData(prev => ({ ...prev, tvaActive: e.target.checked }))}
                    className="w-4 h-4 accent-orange cursor-pointer"
                  />
                  <label htmlFor="tva-checkbox" className="font-medium text-bleu cursor-pointer">
                    TVA (18%)
                  </label>
                </div>
                <span className="font-bold text-rouge">{formatFCFA(totaux.tva)}</span>
              </div>

              <div className="flex justify-between items-center pt-2 border-t-2 border-rouge">
                <span className="font-bold text-navy text-lg">MONTANT TTC</span>
                <span className="font-bold text-rouge text-xl">{formatFCFA(totaux.ttc)}</span>
              </div>
              <div className="flex justify-end pt-3 print:hidden">
                <button
                  type="button"
                  onClick={() => setDevisData(prev => ({ ...prev, tvaActive: !prev.tvaActive }))}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg transition font-medium text-sm ${devisData.tvaActive ? 'bg-vert text-white hover:bg-opacity-90 shadow-xs font-bold' : 'bg-slate-200 text-slate-700 border border-slate-300 hover:bg-slate-300 shadow-xs font-semibold'}`}
                >
                  🔄 TVA : {devisData.tvaActive ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PDF TEMPLATE (caché) */}
      <div ref={pdfRef} className="hidden print:block">
        <div className="p-8 bg-surface">
          {/* En-tête PDF */}
          <div className="flex justify-between items-start mb-8 border-b-4 border-rouge pb-4">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 bg-navy rounded-full flex items-center justify-center">
                <div className="text-center">
                  <div className="text-white text-sm font-bold">sika</div>
                  <div className="text-white text-[10px] font-medium">INDUSTRIE</div>
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm text-navy">Abidjan, le {formatDateLong(devisData.date)}</div>
              <div className="text-2xl font-bold text-navy mt-2">DEVIS : {devisData.numero}</div>
            </div>
          </div>

          {/* Informations client */}
          <div className="mb-6">
            <div className="text-sm text-bleu font-medium">CLIENT</div>
            <div className="text-lg font-bold text-navy">{clientSelectionne?.nom || 'Non spécifié'}</div>
            {devisData.objet && (
              <>
                <div className="text-sm text-bleu font-medium mt-2">OBJET</div>
                <div className="text-navy">{devisData.objet}</div>
              </>
            )}
          </div>

          {/* Tableau PDF */}
          <table className="w-full border-collapse mb-6">
            <thead>
              <tr className="bg-navy text-white">
                <th className="border border-navy px-4 py-2 text-left text-sm">DESIGNATION</th>
                <th className="border border-navy px-4 py-2 text-center text-sm">QTE</th>
                <th className="border border-navy px-4 py-2 text-right text-sm">PU</th>
                <th className="border border-navy px-4 py-2 text-right text-sm">MONTANT</th>
              </tr>
            </thead>
            <tbody>
              {devisData.lignes.map((ligne, index) => (
                <tr key={index} className={index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}>
                  <td className="border border-argent px-4 py-2 text-sm">{ligne.designation}</td>
                  <td className="border border-argent px-4 py-2 text-center text-sm font-bold">{ligne.qte}</td>
                  <td className="border border-argent px-4 py-2 text-right text-sm">{formatFCFA(ligne.pu)}</td>
                  <td className="border border-argent px-4 py-2 text-right text-sm font-bold">{formatFCFA(calculerMontant(ligne))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-navyClair">
                <td colSpan="3" className="border border-navy px-4 py-2 text-right font-bold text-navy">MONTANT BRUT HT</td>
                <td className="border border-navy px-4 py-2 text-right font-bold text-navy">{formatFCFA(totaux.montantBrut)}</td>
              </tr>
              {devisData.tauxRemise > 0 && (
                <tr className="bg-surface">
                  <td colSpan="3" className="border border-navy px-4 py-2 text-right font-bold text-rouge">REMISE {devisData.tauxRemise}%</td>
                  <td className="border border-navy px-4 py-2 text-right font-bold text-rouge">- {formatFCFA(totaux.remise)}</td>
                </tr>
              )}
              <tr className="bg-rougeClair">
                <td colSpan="3" className="border border-navy px-4 py-2 text-right font-bold text-navy">MONTANT TOTAL HT</td>
                <td className="border border-navy px-4 py-2 text-right font-bold text-navy">{formatFCFA(totaux.montantHT)}</td>
              </tr>
              {devisData.tvaActive && (
                <tr className="bg-surface">
                  <td colSpan="3" className="border border-navy px-4 py-2 text-right font-bold text-rouge">TVA (18%)</td>
                  <td className="border border-navy px-4 py-2 text-right font-bold text-rouge">{formatFCFA(totaux.tva)}</td>
                </tr>
              )}
              <tr className="bg-navy text-white">
                <td colSpan="3" className="border border-navy px-4 py-2 text-right font-bold text-lg">MONTANT TTC</td>
                <td className="border border-navy px-4 py-2 text-right font-bold text-lg">{formatFCFA(totaux.ttc)}</td>
              </tr>
            </tfoot>
          </table>

          {/* Notes et signature */}
            <div className="text-xs text-navy">
              - Délai de validité du devis : 30 jours
            </div>

          <div className="flex justify-end mt-8">
            <div className="text-center">
              <div className="text-sm text-bleu font-medium mb-12">Le Gérant</div>
              <div className="font-bold text-navy border-t-2 border-navy pt-2">KOMLAN AMEMATCHRON</div>
            </div>
          </div>

          {/* Pied de page */}
          <div className="mt-12 pt-4 border-t-2 border-argent text-center text-xs text-bleu">
            <div className="font-bold">SIKA INDUSTRIE — Pliage Industriel</div>
            <div>www.sika-industrie.ci</div>
          </div>
        </div>
      </div>
    </div>
  )
}
