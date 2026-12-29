import SignaturePad from '../../components/SignaturePad'
import { useState, useMemo, useCallback } from 'react'
import { useNotifications } from '../../components/NotificationProvider'
import { useDevisStore } from '../../store/useDevisStore'
import { useFacturesStore } from '../../store/useFacturesStore'
import { useAuditStore } from '../../store/useAuditStore'
import { useClientsStore } from '../../store/useClientsStore'
import { useNotificationsStore } from '../../store/useNotificationsStore'
import { formatDate, formatFCFA, formatNumberPoints } from '../../utils/format'
import { isDevisEnAttente, isDevisVisibleDansListe, normalizeDevisStatut, detecterTypeDevis } from '../../utils/devisStatus'
import { useReactTable, getCoreRowModel, getSortedRowModel, getPaginationRowModel, getFilteredRowModel, flexRender } from '@tanstack/react-table'
import * as XLSX from 'xlsx'
import { createSikaPDF, finalizeSikaPDF, openPDFForPrint, sikaTable, formatMontant, formatDate as formatDatePDF } from '../../utils/printUtils'
import { printDevisHTML, prepareDevisData } from '../../utils/devisTemplate'
import { useNavigate } from 'react-router-dom'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import GestionDoublons from '../../components/GestionDoublons'
import { useAuthStore } from '../../store/useAuthStore'
import { useUtilisateursStore } from '../../store/useUtilisateursStore'

import { useSupabaseRealtimeEnhanced } from '../../hooks/useSupabaseRealtimeEnhanced'

const STATUTS = ['BROUILLON', 'EN_ATTENTE', 'VALIDE', 'FACTURE', 'ANNULE']
const TYPES = ['CALORIFUGE', 'PLIAGE', 'RESERVOIR', 'SOUDURE', 'CHARPENTE', 'TUYAUTERIE', 'CHAUDRONNERIE']

const parseNumeroDevis = (numero) => {
  const str = String(numero || '').trim()
  const matchFull = str.match(/N°?\s*(\d+)\s*\/\s*SIKA\s*\/\s*(\d{4})/i)
  if (matchFull) {
    return { annee: parseInt(matchFull[2], 10), seq: parseInt(matchFull[1], 10) }
  }
  const matchSeq = str.match(/(\d+)/)
  return { annee: 0, seq: matchSeq ? parseInt(matchSeq[1], 10) : 0 }
}

const getDateTimestamp = (d) => {
  const raw = d?.date || d?.dateDevis || d?.date_devis || d?.dateCreation || d?.created_at || ''
  if (!raw) return 0
  const ts = new Date(raw).getTime()
  return Number.isNaN(ts) ? 0 : ts
}

const comparerDevisRecents = (a, b) => {
  const numA = parseNumeroDevis(a?.numero)
  const numB = parseNumeroDevis(b?.numero)
  if (numB.annee !== numA.annee) return numB.annee - numA.annee
  if (numB.seq !== numA.seq) return numB.seq - numA.seq
  const dateDiff = getDateTimestamp(b) - getDateTimestamp(a)
  if (dateDiff !== 0) return dateDiff
  return String(b?.numero || '').localeCompare(String(a?.numero || ''), 'fr', { numeric: true })
}

export default function ListeDevis() {
  useSupabaseRealtimeEnhanced(['devis', 'lignes_devis'])
  const navigate = useNavigate()
  const { devis, deleteDevis, updateDevis, transformerEnFacture } = useDevisStore()
  const { addFacture } = useFacturesStore()
  const { addLog } = useAuditStore()
  const { clients } = useClientsStore()
  const { ajouterNotification } = useNotificationsStore()
  const { confirm, confirmDelete } = useNotifications()

  const [recherche, setRecherche] = useState('')
  const [filtreType, setFiltreType] = useState('')
  const [filtreStatut, setFiltreStatut] = useState('')
  const [filtreDateDebut, setFiltreDateDebut] = useState('')
  const [filtreDateFin, setFiltreDateFin] = useState('')
  const [filtreClient, setFiltreClient] = useState('')
  const [showSignaturePad, setShowSignaturePad] = useState(false)
  const [sorting, setSorting] = useState([{ id: 'numero', desc: true }, { id: 'date', desc: true }])
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 })
  const [devisSelectionne, setDevisSelectionne] = useState(null)
  const [showModalVoir, setShowModalVoir] = useState(false)
  const [showGestionDoublons, setShowGestionDoublons] = useState(false)
  const [vueGroupee, setVueGroupee] = useState(false)
  const [signatureImpression, setSignatureImpression] = useState(true)
  const [heureOuverture, setHeureOuverture] = useState(null)
  const { utilisateurConnecte } = useAuthStore()
  const { utilisateurs } = useUtilisateursStore()

  // Fermer la modale avec la touche Escape
  useEscapeKey(showModalVoir, () => setShowModalVoir(false))

  // Défini avant les colonnes pour éviter les dépendances circulaires
  const handleChangerStatut = useCallback(async (devis, nouveauStatut) => {
    const ok = await confirm({
      title: 'Changer le statut',
      message: `Changer le statut du devis ${devis.numero} en "${nouveauStatut}" ?`,
      type: 'warning',
      confirmText: 'Confirmer',
      cancelText: 'Annuler'
    })
    if (!ok) return

    updateDevis(devis.id, { statut: nouveauStatut })

    addLog({
      module: 'LISTE_DEVIS',
      action: 'CHANGER_STATUT',
      utilisateur: utilisateurConnecte?.nom || 'Utilisateur',
      avant: { numero: devis.numero, statut: devis.statut },
      apres: { numero: devis.numero, statut: nouveauStatut }
    })

    // Notification
    import('../../store/useNotificationsStore').then(({ useNotificationsStore }) => {
      useNotificationsStore.getState().ajouterNotification({
        type: 'INFO',
        icone: nouveauStatut === 'VALIDE' ? '✅' : nouveauStatut === 'ANNULE' ? '❌' : '📋',
        titre: 'STATUT MODIFIÉ',
        message: `Devis ${devis.numero} passé en ${nouveauStatut}`,
        lien: '/devis/liste'
      })
    })
  }, [updateDevis, addLog, confirm, utilisateurConnecte?.nom])

  const devisAvecClients = useMemo(() => {
    return devis.map(d => {
      const client = clients.find(c => c.id === d.clientId)
      // Assurer la compatibilité type/typeDevis - garder la valeur originale si elle existe
      const typeDevis = d.typeDevis || d.type || detecterTypeDevis(d)
      const statutNormalise = normalizeDevisStatut(d.statut)
      // Normaliser les montants (certains devis utilisent ttc, d'autres montantTTC)
      const montantHT = d.montantHT || d.montantHt || 0
      const montantTVA = d.montantTVA || d.montantTva || d.tva || 0
      const ttc = d.ttc || d.montantTTC || d.montantTotal || montantHT || 0
      const designationResume = d.objet || d.lignes?.[0]?.designation || ''
      // Assurer qu'on a toujours un ID valide
      const id = d.id || d.id_devis || d.devis_id || `temp-${Date.now()}-${Math.random()}`
      return {
        ...d,
        id,
        typeDevis,
        statut: statutNormalise,
        ttc,
        montantHT,
        montantTVA,
        montantTTC: ttc,
        designationResume,
        clientNom: client?.nom || 'Client inconnu',
        etabliPar: d.etabliPar || 'Utilisateur'
      }
    })
  }, [devis, clients])

  // Devis invalides : sans nom de client OU dont le montant TTC est nul
  const devisInvalides = useMemo(() => {
    return devisAvecClients.filter(d => {
      const nomDirect = String(d.client_nom || '').trim()
      const sansClient = (!d.clientNom || d.clientNom === 'Client inconnu') && !nomDirect
      const montantZero = !(Number(d.ttc) > 0)
      return sansClient || montantZero
    })
  }, [devisAvecClients])

  const devisFiltres = useMemo(() => {
    return devisAvecClients.filter(d => {
      if (!isDevisVisibleDansListe(d)) {
        return false;
      }

      const matchRecherche = !recherche || 
        d.numero?.toLowerCase().includes(recherche.toLowerCase()) ||
        d.clientNom?.toLowerCase().includes(recherche.toLowerCase()) ||
        d.objet?.toLowerCase().includes(recherche.toLowerCase()) ||
        d.designationResume?.toLowerCase().includes(recherche.toLowerCase()) ||
        d.lignes?.some(l => l.designation?.toLowerCase().includes(recherche.toLowerCase()))
      
      const matchType = !filtreType || d.typeDevis === filtreType
      const matchStatut = !filtreStatut || d.statut === filtreStatut || (filtreStatut === 'EN_ATTENTE' && isDevisEnAttente(d.statut))
      const matchClient = !filtreClient || String(d.clientId) === String(filtreClient)
      
      const matchDate = (!filtreDateDebut || d.date >= filtreDateDebut) &&
                        (!filtreDateFin || d.date <= filtreDateFin)
      
      return matchRecherche && matchType && matchStatut && matchClient && matchDate
    }).sort(comparerDevisRecents)
  }, [devisAvecClients, recherche, filtreType, filtreStatut, filtreClient, filtreDateDebut, filtreDateFin])

  const statistiques = useMemo(() => {
    const total = devisFiltres.length
    const montantTotal = devisFiltres.reduce((sum, d) => sum + (d.ttc || 0), 0)
    const factures = devisFiltres.filter(d => d.statut === 'FACTURE').length
    const tauxTransformation = total > 0 ? (factures / total) * 100 : 0
    const montantMoyen = total > 0 ? montantTotal / total : 0
    
    return { total, montantTotal, tauxTransformation, montantMoyen }
  }, [devisFiltres])

  const devisGroupes = useMemo(() => {
    const groupes = {};
    devisFiltres.forEach(d => {
      const clientNom = d.clientNom || 'Client inconnu';
      const type = d.typeDevis || d.type || 'AUTRE';
      
      if (!groupes[clientNom]) {
        groupes[clientNom] = {
          clientNom,
          clientId: d.clientId,
          totalTTC: 0,
          categories: {},
          totalDevis: 0
        };
      }
      
      if (!groupes[clientNom].categories[type]) {
        groupes[clientNom].categories[type] = {
          type,
          totalTTC: 0,
          liste: []
        };
      }
      
      groupes[clientNom].categories[type].liste.push(d);
      groupes[clientNom].categories[type].totalTTC += (d.ttc || 0);
      groupes[clientNom].totalTTC += (d.ttc || 0);
      groupes[clientNom].totalDevis += 1;
    });

    return Object.values(groupes)
      .map(g => ({
        ...g,
        categories: Object.values(g.categories).sort((a, b) => a.type.localeCompare(b.type))
      }))
      .sort((a, b) => a.clientNom.localeCompare(b.clientNom));
  }, [devisFiltres])

  const handleNouveauDevis = () => {
    navigate('/devis/tuyauterie')
  }

  const handleVoir = useCallback((devis) => {
    setDevisSelectionne(devis)
    setHeureOuverture(new Date())
    setShowModalVoir(true)
    addLog({ module: 'LISTE_DEVIS', action: 'VOIR', utilisateur: utilisateurConnecte?.nom || 'Utilisateur', apres: { numero: devis.numero } })
  }, [utilisateurConnecte, addLog])

  const handleModifier = useCallback((devis) => {
    // Vérifier que le devis a un ID
    if (!devis || !devis.id) {
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR',
        message: 'Ce devis n\'a pas d\'identifiant. Impossible de le modifier.'
      })
      console.error('Devis sans ID:', devis)
      return
    }

    // Utiliser typeDevis déjà normalisé, ou chercher dans type si non défini
    const typeDevis = devis.typeDevis || devis.type || detecterTypeDevis(devis)

    // Si toujours pas de type, on ne peut pas modifier
    if (!typeDevis || typeDevis === 'INCONNU') {
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR',
        message: `Ce devis n'a pas de type défini (type: ${typeDevis || 'null'}). Impossible de l'ouvrir.`
      })
      console.error('Devis sans type valide:', devis)
      return
    }


    const routeMap = {
      'PLIAGE': '/devis/pliage',
      'CALORIFUGE': '/devis/calorifuge',
      'TUYAUTERIE': '/devis/tuyauterie',
      'SOUDURE': '/devis/soudure',
      'MECANO-SOUDURE': '/devis/soudure',
      'CHAUDRONNERIE': '/devis/chaudronnerie',
      'RESERVOIR': '/devis/reservoir',
      'CHARPENTE': '/devis/charpente'
    }

    const route = routeMap[typeDevis]

    if (!route) {
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR',
        message: `Type de devis non reconnu: "${typeDevis}". Routes: ${Object.keys(routeMap).join(', ')}`
      })
      console.error('Type devis inconnu:', devis)
      return
    }

    navigate(route, { state: { devisId: devis.id } })
    addLog({ module: 'LISTE_DEVIS', action: 'MODIFIER', utilisateur: utilisateurConnecte?.nom || 'Utilisateur', apres: { numero: devis.numero, type: typeDevis, id: devis.id } })
  }, [ajouterNotification, navigate, addLog, utilisateurConnecte])

  const signerDevis = useDevisStore(state => state.signerDevis)
  const handleSignatureSave = async (base64) => {
    if (showSignaturePad) {
      await signerDevis(showSignaturePad, base64);
      addLog({ module: 'LISTE_DEVIS', action: 'MODIFICATION', utilisateur: utilisateurConnecte?.nom || 'Utilisateur', details: 'Devis signé par le client' });
      setShowSignaturePad(null);
    }
  }
  const handleSupprimer = useCallback(async (devis) => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer cette donnée ? Cette action est irréversible et sera enregistrée.")) return;
    
    const ok = await confirmDelete(`le devis ${devis.numero}`)
    if (!ok) return

    try {
      await deleteDevis(devis.id)
      addLog({
        module: 'LISTE_DEVIS',
        action: 'SUPPRIMER',
        utilisateur: utilisateurConnecte?.nom || 'Utilisateur',
        avant: { numero: devis.numero, montantTTC: devis.ttc }
      })
      ajouterNotification({
        type: 'INFO',
        icone: '🗑️',
        titre: 'DEVIS SUPPRIMÉ',
        message: `Le devis ${devis.numero} a été supprimé avec succès`
      })
    } catch {
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR SUPPRESSION',
        message: `Impossible de supprimer le devis ${devis.numero}. Veuillez réessayer.`
      })
    }
  }, [confirmDelete, deleteDevis, addLog, ajouterNotification, utilisateurConnecte])

  // Purge en masse des devis invalides (sans nom client OU montant 0)
  const handlePurgeDevisInvalides = useCallback(async () => {
    const cibles = devisInvalides

    if (cibles.length === 0) {
      ajouterNotification({
        type: 'INFO',
        icone: '✅',
        titre: 'AUCUN DEVIS INVALIDE',
        message: 'Tous les devis ont un nom de client et un montant non nul.'
      })
      return
    }

    // Garde-fou : sauvegarde JSON téléchargée avant toute suppression
    try {
      const payload = {
        date: new Date().toISOString(),
        total: cibles.length,
        devis: cibles.map(d => ({ ...d }))
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `sauvegarde-devis-invalides-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e) {
      console.error('Sauvegarde JSON échouée:', e)
    }

    if (!window.confirm(
      `PURGE : ${cibles.length} devis sans nom de client ou à montant 0 vont être SUPPRIMÉS définitivement.\n\n` +
      `Une sauvegarde JSON a été téléchargée. Continuer ?`
    )) return

    const ok = await confirm({
      title: 'PURGE DES DEVIS INVALIDES',
      message: `${cibles.length} devis seront supprimés définitivement. Cette action est irréversible.`,
      type: 'danger',
      confirmText: 'Purger maintenant',
      cancelText: 'Annuler'
    })
    if (!ok) return

    let supprimes = 0
    let erreurs = 0
    for (const d of cibles) {
      try {
        const res = await deleteDevis(d.id)
        if (res === false) { erreurs++; continue }
        supprimes++
      } catch {
        erreurs++
      }
    }

    addLog({
      module: 'LISTE_DEVIS',
      action: 'PURGE_AUTO',
      utilisateur: utilisateurConnecte?.nom || 'Utilisateur',
      avant: { total: cibles.length, devis: cibles.map(d => ({ id: d.id, numero: d.numero, clientNom: d.clientNom, ttc: d.ttc })) },
      apres: { supprimes, erreurs, conserves: devis.length - supprimes }
    })

    ajouterNotification({
      type: erreurs > 0 ? 'URGENT' : 'INFO',
      icone: '🧹',
      titre: 'PURGE TERMINÉE',
      message: `${supprimes} devis supprimé(s)${erreurs > 0 ? `, ${erreurs} erreur(s)` : ''}. ${devis.length - supprimes} conservé(s).`
    })
  }, [devisInvalides, deleteDevis, addLog, ajouterNotification, confirm, utilisateurConnecte, devis.length])

  const handleExportPDF = useCallback(async (devis) => {
    const client = clients.find(c => c.id === devis.clientId)
    const ctx = await createSikaPDF(`DEVIS ${devis.typeDevis || devis.type} - ${devis.numero}`)
    const { doc, startY, MARGE_G, PAGE_W } = ctx
    
    let y = startY
    
    // Informations devis
    doc.setFontSize(10)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(27, 42, 74)
    
    const infos = [
      ['Client', client?.nom || 'N/A'],
      ['Date', formatDate(devis.date)],
      ['Objet', devis.objet || 'N/A'],
      ['Statut', devis.statut]
    ]
    
    infos.forEach(([label, value]) => {
      doc.setFont('helvetica', 'bold')
      doc.text(label + ' :', MARGE_G, y)
      doc.setFont('helvetica', 'normal')
      const lines = doc.splitTextToSize(value, 120)
      doc.text(lines, MARGE_G + 30, y)
      y += lines.length * 6
    })
    
    y += 10
    
    // Ligne séparatrice
    doc.setDrawColor(230, 0, 0)
    doc.setLineWidth(0.8)
    doc.line(MARGE_G, y, PAGE_W - 15, y)
    y += 10
    
    // Montant total
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(27, 42, 74)
    doc.text('MONTANT TOTAL TTC', MARGE_G, y)
    y += 8
    
    doc.setFontSize(18)
    doc.setTextColor(230, 0, 0)
    doc.text(formatMontant(devis.ttc) + ' FCFA', MARGE_G, y)
    
    await finalizeSikaPDF(ctx, `SIKA_Devis_${devis.numero.replace(/\//g, '_')}.pdf`)
    addLog({ module: 'LISTE_DEVIS', action: 'EXPORT_PDF', utilisateur: utilisateurConnecte?.nom || 'Utilisateur', apres: { numero: devis.numero } })
  }, [clients, addLog, utilisateurConnecte])

  const handleConvertirEnFacture = useCallback(async (devis) => {
    const ok = await confirm({
      title: 'Convertir en facture',
      message: `Convertir le devis ${devis.numero} en facture ? Cette action créera une nouvelle facture.`,
      type: 'info',
      confirmText: 'Convertir',
      cancelText: 'Annuler'
    })
    if (!ok) return

    const client = clients.find(c => c.id === devis.clientId)

    const nouvelleFacture = {
      clientId: devis.clientId,
      clientNom: client?.nom || 'Client inconnu',
      montantHT: devis.montantHT || 0,
      montantTVA: devis.montantTVA || devis.tva || 0,
      montantTTC: devis.ttc || 0,
      numeroDevis: devis.numero,
      type: devis.typeDevis || devis.type,
      objet: devis.objet,
      lignes: devis.lignes || [],
      statut: 'EMISE',
      dateDepot: new Date().toISOString().split('T')[0]
    }

    try {
      const facture = await addFacture(nouvelleFacture)
      transformerEnFacture(devis.id)

      addLog({
        module: 'LISTE_DEVIS',
        action: 'CONVERT_TO_FACTURE',
        utilisateur: 'Utilisateur',
        apres: { devis: devis.numero, facture: facture?.numero }
      })

      ajouterNotification({
        type: 'INFO',
        icone: '✅',
        titre: 'SUCCÈS',
        message: `Devis ${devis.numero} converti en facture ${facture?.numero} avec succès !`,
        lien: '/factures'
      })
    } catch (error) {
      console.error('Erreur conversion devis en facture:', error)
      ajouterNotification({
        type: 'URGENT',
        icone: '❌',
        titre: 'ERREUR',
        message: 'Erreur lors de la conversion du devis en facture'
      })
    }
  }, [confirm, clients, addFacture, addLog, ajouterNotification, transformerEnFacture])

  const handleExportExcel = () => {
    const dataExport = devisFiltres.map(d => ({
      'N° Devis': d.numero,
      'Client': d.clientNom,
      'Type': d.type,
      'Date': formatDate(d.date),
      'Montant HT': d.montantHT || 0,
      'TVA': d.montantTVA || 0,
      'Montant TTC': d.montantTTC || 0,
      'Statut': d.statut,
      'Établi par': d.etabliPar
    }))
    
    const ws = XLSX.utils.json_to_sheet(dataExport)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Devis')
    XLSX.writeFile(wb, `Liste_Devis_${new Date().toISOString().split('T')[0]}.xlsx`)
    
    addLog({ module: 'LISTE_DEVIS', action: 'EXPORT_EXCEL', utilisateur: utilisateurConnecte?.nom || 'Utilisateur' })
  }

  const buildListeDevisPDF = (ctx) => {
    const { doc, startY, endY, MARGE_G, PAGE_W, CONTENT_W } = ctx;
    let y = startY;

    // Bandeau métadonnées compact sur 1 ligne
    doc.setFillColor(240, 244, 248);
    doc.rect(MARGE_G, y - 3.5, CONTENT_W, 7.5, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 72, 88);
    const metaParts = [
      `Édition : ${formatDatePDF(new Date())}`,
      `Total : ${devisFiltres.length} devis`,
      filtreType ? `Catégorie : ${filtreType}` : null,
      filtreStatut ? `Statut : ${filtreStatut}` : null,
    ].filter(Boolean);
    doc.text(metaParts.join('   |   '), MARGE_G + 3, y + 1.2);
    y += 7;

    const columns = ['N° Devis', 'Client', 'Type', 'Date', 'Montant TTC', 'Statut', 'Établi par'];
    const rows = devisFiltres.map(d => [
      d.numero || '—',
      d.clientNom || '—',
      d.typeDevis || d.type || '—',
      formatDatePDF(d.date),
      formatMontant(d.ttc),
      d.statut || '—',
      d.etabliPar || 'SIKA'
    ]);

    const finalY = sikaTable(doc, columns, rows, y, ctx, {
      fitOnePage: true,
      reserveBottom: 20,
      columnStyles: {
        0: { cellWidth: 26, fontStyle: 'bold' },
        1: { cellWidth: 40 },
        2: { cellWidth: 24 },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
        5: { cellWidth: 20, halign: 'center' },
        6: { cellWidth: 30 },
      },
    });
    y = Math.min(finalY + 5, endY - 15);

    // Récapitulatif des statuts
    const stats = {
      BROUILLON: devisFiltres.filter(d => d.statut === 'BROUILLON').length,
      EN_ATTENTE: devisFiltres.filter(d => isDevisEnAttente(d.statut)).length,
      VALIDE: devisFiltres.filter(d => d.statut === 'VALIDE').length,
      FACTURE: devisFiltres.filter(d => d.statut === 'FACTURE').length,
      ANNULE: devisFiltres.filter(d => d.statut === 'ANNULE').length
    };

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(27, 42, 74);
    doc.text(
      `RÉCAPITULATIF :  Brouillon: ${stats.BROUILLON}  |  En attente: ${stats.EN_ATTENTE}  |  Validé: ${stats.VALIDE}  |  Facturé: ${stats.FACTURE}  |  Annulé: ${stats.ANNULE}`,
      MARGE_G,
      y
    );
    y += 5;

    // Total général TTC
    const totalTTC = devisFiltres.reduce((sum, d) => sum + (d.ttc || 0), 0);
    doc.setFillColor(27, 42, 74);
    doc.rect(MARGE_G, y - 3, CONTENT_W, 9.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('TOTAL GÉNÉRAL TTC :', MARGE_G + 4, y + 3.2);
    doc.text(formatMontant(totalTTC) + ' FCFA', PAGE_W - ctx.MARGE_D - 4, y + 3.2, { align: 'right' });
  };

  const handleExportPDFListe = async () => {
    const titre = filtreType ? `LISTE DES DEVIS - ${filtreType}` : 'LISTE DES DEVIS';
    const ctx = await createSikaPDF(titre, { showSignature: false });
    buildListeDevisPDF(ctx);
    await finalizeSikaPDF(ctx, `SIKA_Liste_Devis_${new Date().toISOString().split('T')[0]}.pdf`);
    addLog({ module: 'LISTE_DEVIS', action: 'EXPORT_PDF_LISTE', utilisateur: utilisateurConnecte?.nom || 'Utilisateur' });
  }

  const handlePrintListe = async () => {
    const titre = filtreType ? `LISTE DES DEVIS - ${filtreType}` : 'LISTE DES DEVIS';
    const ctx = await createSikaPDF(titre, { showSignature: false });
    buildListeDevisPDF(ctx);
    await openPDFForPrint(ctx);
    addLog({ module: 'LISTE_DEVIS', action: 'IMPRESSION_LISTE', utilisateur: utilisateurConnecte?.nom || 'Utilisateur' });
  }

  const handlePrintDevis = useCallback((devis) => {
    const templateData = prepareDevisData({
      ...devis,
      afficherSignature: signatureImpression,
      signatureActive: signatureImpression
    }, clients, utilisateurConnecte);
    printDevisHTML(templateData);
    addLog({ module: 'LISTE_DEVIS', action: 'IMPRESSION_DEVIS', utilisateur: utilisateurConnecte?.nom || 'Utilisateur', apres: { numero: devis.numero } });
  }, [clients, addLog, utilisateurConnecte, signatureImpression])

  const columns = useMemo(() => [
    {
      accessorKey: 'numero',
      header: 'N° Devis',
      sortingFn: (rowA, rowB) => {
        const numA = parseNumeroDevis(rowA.original?.numero)
        const numB = parseNumeroDevis(rowB.original?.numero)
        if (numA.annee !== numB.annee) return numA.annee - numB.annee
        if (numA.seq !== numB.seq) return numA.seq - numB.seq
        return String(rowA.original?.numero || '').localeCompare(String(rowB.original?.numero || ''), 'fr', { numeric: true })
      },
      cell: info => <span className="font-bold text-navy text-xs whitespace-nowrap">{info.getValue()}</span>
    },
    {
      accessorKey: 'clientNom',
      header: 'Client',
      cell: info => (
        <div className="max-w-[130px] truncate text-navy text-xs font-medium" title={info.getValue()}>
          {info.getValue()}
        </div>
      )
    },
    {
      accessorKey: 'designationResume',
      header: 'Désignation / Objet',
      cell: ({ row }) => {
        const d = row.original
        const lignes = d.lignes || []
        const titre = d.objet || lignes[0]?.designation || '—'
        const detailsLignes = lignes
          .slice(0, 2)
          .map(l => `${l.designation || ''}${l.pu ? ` (${formatNumberPoints(l.pu)})` : ''}`)
          .filter(Boolean)
          .join(' · ')
        return (
          <div className="min-w-[150px] max-w-[230px]" title={lignes.map(l => `${l.designation} (Qté: ${l.qte || l.quantite || 1}, PU: ${formatNumberPoints(l.pu || l.prixUnitaire || 0)})`).join('\n') || titre}>
            <div className="text-navy text-xs font-medium truncate">{titre}</div>
            {lignes.length > 0 && (
              <div className="text-[11px] text-gray-500 truncate">
                {lignes.length} ligne{lignes.length > 1 ? 's' : ''} : {detailsLignes}
              </div>
            )}
          </div>
        )
      }
    },
    {
      accessorKey: 'typeDevis',
      header: 'Type',
      cell: info => {
        const value = info.getValue()
        return (
          <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${value ? 'bg-bleu text-white' : 'bg-gray-300 text-gray-600'}`}>
            {value || 'Non défini'}
          </span>
        )
      }
    },
    {
      accessorKey: 'date',
      header: 'Date',
      cell: info => <span className="text-navy text-xs whitespace-nowrap tabular-nums">{formatDate(info.getValue())}</span>
    },
    {
      accessorKey: 'ttc',
      header: 'Montant TTC',
      cell: info => {
        const montant = info.getValue()
        return <span className="font-bold text-rouge text-xs whitespace-nowrap tabular-nums">{formatFCFA(montant || 0)}</span>
      }
    },
    {
      accessorKey: 'statut',
      header: 'Statut',
      cell: info => {
        const statut = info.getValue()
        const row = info.row.original
        const configs = {
          'BROUILLON': { bg: 'bg-bleu', text: 'text-white', label: 'Brouillon' },
          'EN_ATTENTE': { bg: 'bg-rouge', text: 'text-white', label: 'En attente' },
          'VALIDE': { bg: 'bg-vert', text: 'text-white', label: 'Validé' },
          'FACTURE': { bg: 'bg-rouge', text: 'text-white', label: 'Facturé' },
          'ANNULE': { bg: 'bg-rouge', text: 'text-white', label: 'Annulé' }
        }
        const config = configs[statut] || { bg: 'bg-argent', text: 'text-gray-700', label: statut }

        if (statut === 'FACTURE') {
          return (
            <span className={`${config.bg} ${config.text} inline-block px-2 py-1 rounded text-[11px] font-bold whitespace-nowrap`}>
              {config.label}
            </span>
          )
        }

        return (
          <select
            value={statut}
            onChange={(e) => handleChangerStatut(row, e.target.value)}
            aria-label={`Statut du devis ${row.numero}`}
            className={`${config.bg} ${config.text} text-[11px] font-bold px-2 py-1 rounded cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy whitespace-nowrap`}
          >
            <option value="BROUILLON" className="bg-surface text-navy">📝 Brouillon</option>
            <option value="EN_ATTENTE" className="bg-surface text-navy">⏳ En attente</option>
            <option value="VALIDE" className="bg-surface text-navy">✅ Validé</option>
            <option value="ANNULE" className="bg-surface text-navy">❌ Annulé</option>
          </select>
        )
      }
    },
    {
      accessorKey: 'etabliPar',
      header: 'Établi par',
      cell: info => <span className="text-navy text-xs whitespace-nowrap">{info.getValue()}</span>
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1 flex-nowrap whitespace-nowrap">
          <button
            onClick={() => handleModifier(row.original)}
            className="w-7 h-7 flex items-center justify-center bg-rouge text-white rounded hover:bg-opacity-90 text-xs"
            title="Modifier"
          >
            📝
          </button>
          <button
            onClick={() => handlePrintDevis(row.original)}
            className="w-7 h-7 flex items-center justify-center bg-navy text-white rounded hover:bg-opacity-90 text-xs"
            title="Imprimer"
          >
            🖨️
          </button>
          {row.original.statut !== 'FACTURE' && (
            <button
              onClick={() => handleConvertirEnFacture(row.original)}
              className="w-7 h-7 flex items-center justify-center bg-rouge text-white rounded hover:bg-opacity-90 text-xs"
              title="Convertir en Facture"
            >
              🔄
            </button>
          )}
          {row.original.statut === 'BROUILLON' && (
            <button
              onClick={() => handleChangerStatut(row.original, 'VALIDE')}
              className="w-7 h-7 flex items-center justify-center bg-vert text-white rounded hover:bg-opacity-90 text-xs"
              title="Valider le devis"
            >
              ✓
            </button>
          )}
          {row.original.statut === 'BROUILLON' && (
            <button
              onClick={() => handleChangerStatut(row.original, 'ANNULE')}
              className="w-7 h-7 flex items-center justify-center bg-rouge text-white rounded hover:bg-opacity-90 text-xs"
              title="Annuler le devis"
            >
              ✕
            </button>
          )}
          <button
            onClick={() => handleSupprimer(row.original)}
            className="w-7 h-7 flex items-center justify-center bg-gray-600 text-white rounded hover:bg-opacity-90 text-xs"
            title="Supprimer"
          >
            🗑️
          </button>
        </div>
      )
    }
  ], [handleChangerStatut, handleModifier, handleSupprimer, handleConvertirEnFacture, handlePrintDevis])

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: devisFiltres,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel()
  })


  return (
    <div className="w-full min-w-0 flex-1">
      <div className="w-full min-w-0 bg-surface border border-border rounded-b-[var(--radius-ui)] overflow-hidden">
        
        <div className="p-3 border-b border-border flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleNouveauDevis}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-rouge text-white rounded-[var(--radius-ui)] hover:bg-opacity-90 transition text-sm font-semibold"
          >
            ➕ Nouveau devis
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-vert text-white rounded-[var(--radius-ui)] hover:bg-opacity-90 transition text-sm"
          >
            📊 Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportPDFListe}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-rouge text-white rounded-[var(--radius-ui)] hover:bg-opacity-90 transition text-sm"
          >
            📄 Export PDF
          </button>
          <button
            type="button"
            onClick={handlePrintListe}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-navy text-white rounded-[var(--radius-ui)] hover:bg-opacity-90 transition text-sm font-semibold"
          >
            🖨️ Imprimer
          </button>
          <button
            type="button"
            onClick={() => setShowGestionDoublons(true)}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-rouge text-white rounded-[var(--radius-ui)] hover:bg-opacity-90 transition text-sm font-semibold"
            title="Détecter et gérer les devis en doublon"
          >
            🔍 Doublons
          </button>
          <button
            type="button"
            onClick={handlePurgeDevisInvalides}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-rouge text-white rounded-[var(--radius-ui)] hover:bg-opacity-90 transition text-sm font-semibold"
            title="Supprimer définitivement les devis sans nom de client ou à montant 0"
          >
            🧹 Purger invalides ({devisInvalides.length})
          </button>
          <button
            type="button"
            onClick={() => setVueGroupee(prev => !prev)}
            className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-ui)] transition text-sm font-semibold ${vueGroupee ? 'bg-navy text-white border border-border' : 'bg-argent text-navy hover:bg-opacity-90'}`}
            title="Grouper les devis par client et type"
          >
            {vueGroupee ? '📋 Vue Table' : '🗂️ Grouper Client & Type'}
          </button>
          <button
            type="button"
            onClick={() => setSignatureImpression(prev => !prev)}
            className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-ui)] transition text-sm font-semibold text-white ${signatureImpression ? 'bg-vert hover:bg-opacity-90' : 'bg-gray-500 hover:bg-opacity-90'}`}
            title="Activer ou désactiver la signature lors de l'impression et de l'export PDF"
          >
            {signatureImpression ? '✍️ Signature : ON' : '✍️ Signature : OFF'}
          </button>
          <div className="flex-1 min-w-[180px]">
            <input
              type="text"
              placeholder="🔍 Rechercher..."
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              className="w-full px-3 py-1.5 border border-border rounded-[var(--radius-ui)] text-sm focus:outline-none focus:border-rouge"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-3 border-b border-border bg-navyClair/40">
          <div className="h-full flex flex-col justify-between p-2.5 bg-surface border border-border rounded-[var(--radius-ui)] border-l-4 border-l-bleu">
            <p className="text-xs text-navy font-semibold">Total devis</p>
            <p className="text-lg sm:text-xl font-bold text-navy tabular-nums">{statistiques.total}</p>
          </div>
          <div className="h-full flex flex-col justify-between p-2.5 bg-surface border border-border rounded-[var(--radius-ui)] border-l-4 border-l-rouge">
            <p className="text-xs text-navy font-semibold">Total TTC</p>
            <p className="text-lg sm:text-xl font-bold text-rouge truncate tabular-nums">{formatFCFA(statistiques.montantTotal)}</p>
          </div>
          <div className="h-full flex flex-col justify-between p-2.5 bg-surface border border-border rounded-[var(--radius-ui)] border-l-4 border-l-vert">
            <p className="text-xs text-navy font-semibold">Transformation</p>
            <p className="text-lg sm:text-xl font-bold text-vert tabular-nums">{statistiques.tauxTransformation.toFixed(1)}%</p>
          </div>
          <div className="h-full flex flex-col justify-between p-2.5 bg-surface border border-border rounded-[var(--radius-ui)] border-l-4 border-l-bleu">
            <p className="text-xs text-navy font-semibold">Moyenne TTC</p>
            <p className="text-lg sm:text-xl font-bold text-bleu truncate tabular-nums">{formatFCFA(statistiques.montantMoyen)}</p>
          </div>
        </div>

        <div className="p-3 border-b border-border bg-surface">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-navy mb-1">Type</label>
              <select
                value={filtreType}
                onChange={(e) => setFiltreType(e.target.value)}
                className="w-full h-9 px-2.5 text-sm border border-border rounded-[var(--radius-ui)] focus:outline-none focus:border-rouge bg-surface"
              >
                <option value="">Tous</option>
                {TYPES.map(type => <option key={type} value={type}>{type}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy mb-1">Statut</label>
              <select
                value={filtreStatut}
                onChange={(e) => setFiltreStatut(e.target.value)}
                className="w-full h-9 px-2.5 text-sm border border-border rounded-[var(--radius-ui)] focus:outline-none focus:border-rouge bg-surface"
              >
                <option value="">Tous</option>
                {STATUTS.map(statut => <option key={statut} value={statut}>{statut === 'EN_ATTENTE' ? 'En attente' : statut}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy mb-1">Date début</label>
              <input
                type="date"
                value={filtreDateDebut}
                onChange={(e) => setFiltreDateDebut(e.target.value)}
                className="w-full h-9 px-2.5 text-sm border border-border rounded-[var(--radius-ui)] focus:outline-none focus:border-rouge bg-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy mb-1">Date fin</label>
              <input
                type="date"
                value={filtreDateFin}
                onChange={(e) => setFiltreDateFin(e.target.value)}
                className="w-full h-9 px-2.5 text-sm border border-border rounded-[var(--radius-ui)] focus:outline-none focus:border-rouge bg-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy mb-1">Client</label>
              <select
                value={filtreClient}
                onChange={(e) => setFiltreClient(e.target.value)}
                className="w-full h-9 px-2.5 text-sm border border-border rounded-[var(--radius-ui)] focus:outline-none focus:border-rouge bg-surface"
              >
                <option value="">Tous</option>
                {clients.map(client => (
                  <option key={client.id} value={client.id}>{client.nom}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {vueGroupee ? (
          <div className="divide-y divide-border">
            {devisGroupes.length === 0 ? (
              <div className="p-8 text-center text-gray-500 font-semibold">
                Aucun devis ne correspond aux filtres appliqués.
              </div>
            ) : (
              devisGroupes.map((groupeClient) => (
                <div key={groupeClient.clientNom} className="bg-surface">
                  {/* En-tête Client */}
                  <div className="bg-navy text-white px-6 py-4 flex justify-between items-center flex-wrap gap-2">
                    <h4 className="text-lg font-bold flex items-center gap-2">
                      👤 {groupeClient.clientNom}
                      <span className="text-xs bg-rouge text-white px-2 py-0.5 rounded-full font-semibold">
                        {groupeClient.totalDevis} devis
                      </span>
                    </h4>
                    <span className="font-bold text-rouge-400">
                      Total cumulé : {formatFCFA(groupeClient.totalTTC)}
                    </span>
                  </div>

                  <div className="p-4 space-y-6">
                    {groupeClient.categories.map((cat) => (
                      <div key={cat.type} className="border border-argent rounded-lg overflow-hidden">
                        {/* En-tête Catégorie (Type) */}
                        <div className="bg-navyClair px-4 py-2 flex justify-between items-center border-b border-argent">
                          <span className="font-bold text-navy text-sm uppercase tracking-wider flex items-center gap-2">
                            📂 {cat.type}
                            <span className="text-xs bg-bleu text-white px-2 py-0.5 rounded-full font-semibold">
                              {cat.liste.length}
                            </span>
                          </span>
                          <span className="text-sm font-bold text-rouge">
                            Sous-total : {formatFCFA(cat.totalTTC)}
                          </span>
                        </div>

                        {/* Liste des devis de cette catégorie */}
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm border-collapse">
                            <thead>
                              <tr className="bg-surfaceMuted text-navy font-bold border-b border-argent text-xs">
                                <th className="px-2 py-2 text-left">N° Devis</th>
                                <th className="px-2 py-2 text-left">Date</th>
                                <th className="px-2 py-2 text-left">Objet</th>
                                <th className="px-2 py-2 text-left">Montant TTC</th>
                                <th className="px-2 py-2 text-left">Statut</th>
                                <th className="px-2 py-2 text-left">Établi par</th>
                                <th className="px-2 py-2 text-left sticky right-0 z-10 bg-surfaceMuted shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.12)]">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {cat.liste.map((d, index) => {
                                const configs = {
                                  'BROUILLON': { bg: 'bg-bleu', text: 'text-white', label: 'Brouillon' },
                                  'EN_ATTENTE': { bg: 'bg-rouge', text: 'text-white', label: 'En attente' },
                                  'VALIDE': { bg: 'bg-vert', text: 'text-white', label: 'Validé' },
                                  'FACTURE': { bg: 'bg-rouge', text: 'text-white', label: 'Facturé' },
                                  'ANNULE': { bg: 'bg-rouge', text: 'text-white', label: 'Annulé' }
                                }
                                const config = configs[d.statut] || { bg: 'bg-argent', text: 'text-gray-700', label: d.statut }

                                return (
                                  <tr key={d.id} className={index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}>
                                    <td className="px-2.5 py-2 font-bold text-navy border-b border-argent whitespace-nowrap">{d.numero}</td>
                                    <td className="px-2.5 py-2 border-b border-argent whitespace-nowrap tabular-nums">{formatDate(d.date)}</td>
                                    <td className="px-2.5 py-2 border-b border-argent max-w-[300px] truncate" title={d.objet}>{d.objet || '—'}</td>
                                    <td className="px-2.5 py-2 font-bold text-rouge border-b border-argent whitespace-nowrap tabular-nums">{formatFCFA(d.ttc || 0)}</td>
                                    <td className="px-2.5 py-2 border-b border-argent">
                                      {d.statut === 'FACTURE' ? (
                                        <span className={`${config.bg} ${config.text} inline-block px-2 py-1 rounded text-xs font-bold whitespace-nowrap`}>
                                          {config.label}
                                        </span>
                                      ) : (
                                        <select
                                          value={d.statut}
                                          onChange={(e) => handleChangerStatut(d, e.target.value)}
                                          aria-label={`Statut du devis ${d.numero}`}
                                          className={`${config.bg} ${config.text} text-xs font-bold px-2 py-1 rounded cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy whitespace-nowrap`}
                                        >
                                          <option value="BROUILLON" className="bg-surface text-navy">📝 Brouillon</option>
                                          <option value="EN_ATTENTE" className="bg-surface text-navy">⏳ En attente</option>
                                          <option value="VALIDE" className="bg-surface text-navy">✅ Validé</option>
                                          <option value="ANNULE" className="bg-surface text-navy">❌ Annulé</option>
                                        </select>
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-b border-argent text-navy text-xs whitespace-nowrap">{d.etabliPar || 'Utilisateur'}</td>
                                    <td className={`px-2 py-2 border-b border-argent sticky right-0 z-10 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.12)] ${index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}`}>
                                      <div className="flex items-center gap-1 flex-nowrap whitespace-nowrap">
                                        <button
                                          onClick={() => handleModifier(d)}
                                          className="w-7 h-7 flex items-center justify-center bg-rouge text-white rounded hover:bg-opacity-90 text-xs"
                                          title="Modifier"
                                        >
                                          📝
                                        </button>
                                        <button
                                          onClick={() => handlePrintDevis(d)}
                                          className="w-7 h-7 flex items-center justify-center bg-navy text-white rounded hover:bg-opacity-90 text-xs"
                                          title="Imprimer"
                                        >
                                          🖨️
                                        </button>
                                        {d.statut !== 'FACTURE' && (
                                          <button
                                            onClick={() => handleConvertirEnFacture(d)}
                                            className="w-7 h-7 flex items-center justify-center bg-rouge text-white rounded hover:bg-opacity-90 text-xs"
                                            title="Convertir en Facture"
                                          >
                                            🔄
                                          </button>
                                        )}
                                        {d.statut === 'BROUILLON' && (
                                          <button
                                            onClick={() => handleChangerStatut(d, 'VALIDE')}
                                            className="w-7 h-7 flex items-center justify-center bg-vert text-white rounded hover:bg-opacity-90 text-xs"
                                            title="Valider"
                                          >
                                            ✓
                                          </button>
                                        )}
                                        {d.statut === 'BROUILLON' && (
                                          <button
                                            onClick={() => handleChangerStatut(d, 'ANNULE')}
                                            className="w-7 h-7 flex items-center justify-center bg-rouge text-white rounded hover:bg-opacity-90 text-xs"
                                            title="Annuler"
                                          >
                                            ✕
                                          </button>
                                        )}
                                        <button
                                          onClick={() => handleSupprimer(d)}
                                          className="w-7 h-7 flex items-center justify-center bg-gray-600 text-white rounded hover:bg-opacity-90 text-xs"
                                          title="Supprimer"
                                        >
                                          🗑️
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="w-full min-w-0 bg-surface">
            <div className="overflow-x-auto w-full">
              <table className="w-full border-collapse">
                <thead>
                  {table.getHeaderGroups().map(headerGroup => (
                    <tr key={headerGroup.id} className="bg-navy text-white text-xs">
                      {headerGroup.headers.map(header => (
                        <th
                          key={header.id}
                          className={`px-2.5 py-2 text-left font-bold cursor-pointer hover:bg-opacity-90 whitespace-nowrap ${header.column.id === 'actions' ? 'sticky right-0 z-10 bg-navy shrink-0 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.2)]' : ''}`}
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          <div className="flex items-center gap-1">
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {header.column.getIsSorted() && (
                              <span>{header.column.getIsSorted() === 'asc' ? '↑' : '↓'}</span>
                            )}
                          </div>
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row, index) => (
                    <tr
                      key={row.id}
                      className={index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}
                    >
                      {row.getVisibleCells().map(cell => (
                        <td
                          key={cell.id}
                          className={`px-2.5 py-2 border-b border-argent ${cell.column.id === 'actions' ? `sticky right-0 z-10 shrink-0 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.12)] ${index % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}` : ''}`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-navyClair px-4 py-3 flex items-center justify-between border-t border-argent">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => table.previousPage()}
                  disabled={!table.getCanPreviousPage()}
                  className="px-3 py-1 bg-bleu text-white rounded disabled:bg-argent disabled:cursor-not-allowed"
                >
                  ← Précédent
                </button>
                <button
                  onClick={() => table.nextPage()}
                  disabled={!table.getCanNextPage()}
                  className="px-3 py-1 bg-bleu text-white rounded disabled:bg-argent disabled:cursor-not-allowed"
                >
                  Suivant →
                </button>
              </div>
              <div className="text-sm text-navy font-semibold">
                Page {table.getState().pagination.pageIndex + 1} sur {table.getPageCount()} | 
                Total: {devisFiltres.length} devis
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Visualisation */}
      {showModalVoir && devisSelectionne && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-sm">
          <div className="absolute inset-0" onClick={() => setShowModalVoir(false)}></div>
          <div className="relative bg-surface rounded-2xl shadow-2xl w-full max-w-5xl flex flex-col max-h-[90dvh] overflow-hidden border border-gray-100">
            
            {/* EN-TÊTE FIXE */}
            <div className="shrink-0 bg-gradient-to-r from-navy to-blue-800 text-white p-6 shadow-md z-10 flex justify-between items-center">
              <div>
                <h2 className="text-2xl font-bold">
                  Détails du Devis {devisSelectionne.numero}
                </h2>
                <p className="text-blue-200 text-sm mt-1">Aperçu complet du devis</p>
              </div>
              <button type="button" onClick={() => setShowModalVoir(false)} className="w-9 h-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/25 text-white text-2xl leading-none transition-colors shrink-0" aria-label="Fermer">&times;</button>
            </div>

            {/* CONTENU DÉFILANT */}
            <div className="flex-1 overflow-y-auto min-h-0 p-6 sm:p-8 space-y-4">

              {/* ══ BANDEAU ENTÊTE ══ */}
              <div className="rounded-lg text-white px-5 py-4 flex justify-between items-start" style={{ background: 'var(--color-primary)' }}>
                <div>
                  <div className="text-2xl font-bold tracking-widest">DEVIS</div>
                  <div className="text-sm font-bold opacity-90 mt-1">{devisSelectionne.numero}</div>
                </div>
                <div className="text-right">
                  {devisSelectionne.typeDevis && (
                    <span className="inline-block px-3 py-1 rounded-full text-xs font-bold mb-1" style={{ background: '#E05A00' }}>
                      {devisSelectionne.typeDevis}
                    </span>
                  )}
                  <div className="text-sm opacity-90">{formatDate(devisSelectionne.date)}</div>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                    devisSelectionne.statut === 'VALIDE' ? 'bg-green-400 text-white' :
                    devisSelectionne.statut === 'FACTURE' ? 'bg-blue-400 text-white' :
                    devisSelectionne.statut === 'ANNULE' ? 'bg-red-400 text-white' :
                    'bg-gray-300 text-gray-800'
                  }`}>{devisSelectionne.statut}</span>
                </div>
              </div>

              {/* ══ CLIENT + INFOS ══ */}
              {(() => {
                const clientComplet = clients.find(c => c.id === devisSelectionne.clientId) || {}
                return (
              <div className="grid grid-cols-2 gap-4">
                <div className="border rounded-lg overflow-hidden">
                  <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white" style={{ background: 'var(--color-primary)' }}>Client</div>
                  <div className="p-3 space-y-1">
                    <p className="text-base font-bold" style={{ color: 'var(--color-primary)' }}>{devisSelectionne.clientNom}</p>
                    {clientComplet.raisonSociale && (
                      <p className="text-xs text-gray-500">{clientComplet.raisonSociale}</p>
                    )}
                    {clientComplet.secteur && (
                      <p className="text-xs text-gray-500">Secteur : <span className="font-semibold">{clientComplet.secteur}</span></p>
                    )}
                    {(clientComplet.adresse || clientComplet.ville) && (
                      <p className="text-xs text-gray-600">
                        📍 {[clientComplet.adresse, clientComplet.ville, clientComplet.pays].filter(Boolean).join(', ')}
                      </p>
                    )}
                    {clientComplet.contactNom && (
                      <p className="text-xs text-gray-600">👤 <span className="font-semibold">{clientComplet.contactNom}</span></p>
                    )}
                    {devisSelectionne.demandePar && devisSelectionne.demandePar !== clientComplet.contactNom && (
                      <p className="text-xs text-gray-600">Contact devis : <span className="font-semibold">{devisSelectionne.demandePar}</span></p>
                    )}
                    {clientComplet.contactTelephone && (
                      <p className="text-xs text-gray-600">📞 {clientComplet.contactTelephone}</p>
                    )}
                    {clientComplet.contactEmail && (
                      <p className="text-xs text-gray-600">✉️ {clientComplet.contactEmail}</p>
                    )}
                    {clientComplet.conditionsPaiement && (
                      <p className="text-xs text-gray-500 mt-1">Conditions paiement : <span className="font-semibold">{clientComplet.conditionsPaiement} jours</span></p>
                    )}
                  </div>
                </div>
                <div className="border rounded-lg overflow-hidden">
                  <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white" style={{ background: 'var(--color-primary)' }}>Informations</div>
                  <div className="p-3 space-y-1">
                    <p className="text-sm"><span className="font-semibold" style={{ color: 'var(--color-primary)' }}>Référence :</span> {devisSelectionne.numero}</p>
                    <p className="text-sm"><span className="font-semibold" style={{ color: 'var(--color-primary)' }}>Date :</span> {formatDate(devisSelectionne.date)}</p>
                    <p className="text-sm"><span className="font-semibold" style={{ color: 'var(--color-primary)' }}>Validité :</span> 30 jours</p>
                    <p className="text-sm">
                      <span className="font-semibold" style={{ color: 'var(--color-primary)' }}>Établi par :</span> {devisSelectionne.etabliPar || 'SIKA INDUSTRIE'}
                    </p>
                    {(() => {
                      const etabliLower = (devisSelectionne.etabliPar || '').toLowerCase();
                      const auteur = utilisateurs.find(u =>
                        (u.nom && u.nom.toLowerCase() === etabliLower) ||
                        (u.login && u.login.toLowerCase() === etabliLower) ||
                        (u.email && u.email.toLowerCase() === etabliLower)
                      );
                      return auteur?.telephone ? (
                        <p className="text-xs text-gray-500 pl-2">📞 {auteur.telephone}</p>
                      ) : null;
                    })()}
                    <hr className="my-1 border-gray-200"/>
                    <p className="text-xs font-bold uppercase tracking-widest mt-1" style={{ color: '#E05A00' }}>Consulté par</p>
                    <p className="text-sm font-bold" style={{ color: 'var(--color-primary)' }}>
                      {utilisateurConnecte?.nom || utilisateurConnecte?.login || 'Utilisateur inconnu'}
                    </p>
                    {utilisateurConnecte?.login && utilisateurConnecte?.nom && (
                      <p className="text-xs text-gray-500">Login : {utilisateurConnecte.login}</p>
                    )}
                    {utilisateurConnecte?.role && (
                      <p className="text-xs text-gray-500">Rôle : {utilisateurConnecte.role}</p>
                    )}
                    {heureOuverture && (
                      <p className="text-xs font-semibold" style={{ color: '#c53030' }}>
                        🕐 {heureOuverture.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} à {heureOuverture.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </p>
                    )}
                  </div>
                </div>
              </div>
                )
              })()}

              {/* ══ OBJET ══ */}
              {devisSelectionne.objet && (
                <div className="border-l-4 rounded-r-lg p-3" style={{ borderColor: 'var(--color-primary)', background: '#f0f4ff' }}>
                  <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: 'var(--color-primary)' }}>Objet</p>
                  <p className="text-sm text-gray-800">{devisSelectionne.objet}</p>
                </div>
              )}

              {/* ══ SPÉCIFICATIONS TECHNIQUES ══ */}
              {devisSelectionne.specifications && Object.keys(devisSelectionne.specifications).length > 0 && devisSelectionne.typeDevis?.toUpperCase() !== 'PLIAGE' && (
                <div className="border rounded-lg overflow-hidden">
                  <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white" style={{ background: 'var(--color-primary)' }}>Spécifications techniques</div>
                  <div className="p-3 grid grid-cols-2 md:grid-cols-4 gap-3">
                    {Object.entries(devisSelectionne.specifications)
                      .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== 0)
                      .map(([k, v]) => {
                        const labels = {
                          typeTole: 'Type de tôle', epaisseur: 'Épaisseur (mm)', nombrePlis: 'Nb plis',
                          unitePrix: 'Unité de prix', typeTuyau: 'Type tuyau', pression: 'Pression',
                          typeSoudure: 'Type soudure', materiau: 'Matériau', forme: 'Forme',
                          volume: 'Volume', typeAcier: 'Type acier', portee: 'Portée',
                          hauteur: 'Hauteur', typeCharpente: 'Type charpente'
                        }
                        return (
                          <div key={k} className="bg-navyClair rounded p-2 text-center">
                            <p className="text-xs font-bold uppercase" style={{ color: '#E05A00' }}>{labels[k] || k}</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: 'var(--color-primary)' }}>{String(v)}</p>
                          </div>
                        )
                      })}
                  </div>
                </div>
              )}

              {/* ══ LIGNES DU DEVIS ══ */}
              {(() => {
                const lignes = devisSelectionne.lignes || devisSelectionne.lignesCommerciales || []
                return lignes.length > 0 ? (
                  <div className="border rounded-lg overflow-hidden">
                    <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white" style={{ background: 'var(--color-primary)' }}>I. Détail des prestations</div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead style={{ background: '#1a4a9b', color: 'white' }}>
                          <tr>
                            <th className="px-3 py-2 text-center w-8">N°</th>
                            <th className="px-3 py-2 text-left">Désignation</th>
                            <th className="px-3 py-2 text-center w-10">U</th>
                            <th className="px-3 py-2 text-center w-14">Qté</th>
                            <th className="px-3 py-2 text-right w-28">P.U.</th>
                            <th className="px-3 py-2 text-right w-32">Montant</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lignes.map((ligne, idx) => {
                            const qte = parseFloat(ligne.qte || ligne.quantite || 0)
                            const pu = parseFloat(ligne.pu || ligne.prixUnitaire || 0)
                            const montant = ligne.montant || (qte * pu) || 0
                            return (
                              <tr key={idx} className={idx % 2 === 0 ? 'bg-surface' : 'bg-navyClair'}>
                                <td className="px-3 py-2 text-center text-gray-500">{idx + 1}</td>
                                <td className="px-3 py-2">
                                  <span className="font-medium">{ligne.designation || '-'}</span>
                                  {ligne.ml ? <span className="text-xs text-blue-500 ml-1 font-semibold">· ML: {ligne.ml}</span> : null}
                                  {ligne.pt ? <span className="text-xs text-blue-500 ml-1 font-semibold">· PT: {ligne.pt}</span> : null}
                                  {ligne.epaisseur ? <span className="text-xs text-blue-500 ml-1">· Ép. {ligne.epaisseur}mm</span> : null}
                                  {ligne.typeTole ? <span className="text-xs text-blue-500 ml-1">· {ligne.typeTole}</span> : null}
                                  {ligne.typeTuyau ? <span className="text-xs text-blue-500 ml-1">· {ligne.typeTuyau}</span> : null}
                                </td>
                                <td className="px-3 py-2 text-center text-gray-600">{ligne.unite || '-'}</td>
                                <td className="px-3 py-2 text-center font-bold" style={{ color: 'var(--color-primary)' }}>{qte}</td>
                                <td className="px-3 py-2 text-right">{formatNumberPoints(pu)}</td>
                                <td className="px-3 py-2 text-right font-bold" style={{ color: 'var(--color-primary)' }}>{formatNumberPoints(montant)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null
              })()}

              {/* ══ RÉCAPITULATIF FINANCIER ══ */}
              <div className="border rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white flex items-center justify-between" style={{ background: 'var(--color-primary)' }}>
                  <span>Récapitulatif financier</span>
                  <span className="text-xs opacity-70 font-normal">Devise : FCFA</span>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {devisSelectionne.montantBrut > 0 && devisSelectionne.remise > 0 && (<>
                      <tr className="border-b border-gray-100" style={{ background: '#f8f9ff' }}>
                        <td className="px-4 py-2 text-gray-500">📋 Sous-total des prestations (avant remise)</td>
                        <td className="px-4 py-2 text-right font-semibold text-gray-700 w-44">{formatNumberPoints(devisSelectionne.montantBrut)}</td>
                      </tr>
                      <tr className="border-b border-red-100" style={{ background: '#fff5f5' }}>
                        <td className="px-4 py-2 text-red-600">🏷️ Remise commerciale accordée</td>
                        <td className="px-4 py-2 text-right font-semibold text-red-600 w-44">− {formatNumberPoints(devisSelectionne.remise)}</td>
                      </tr>
                    </>)}
                    <tr className="border-b border-blue-100" style={{ background: '#dce6f1' }}>
                      <td className="px-4 py-2 font-semibold" style={{ color: 'var(--color-primary)' }}>
                        💼 Montant Hors Taxes (HT)
                      </td>
                      <td className="px-4 py-2 text-right font-bold w-44" style={{ color: 'var(--color-primary)' }}>{formatNumberPoints(devisSelectionne.montantHT)}</td>
                    </tr>
                    {devisSelectionne.montantTVA > 0 && (
                      <tr className="border-b border-rouge-100" style={{ background: '#fff8f0' }}>
                        <td className="px-4 py-2 text-rouge-700">
                          🧾 TVA appliquée (taux 18%)
                        </td>
                        <td className="px-4 py-2 text-right font-bold text-rouge-700 w-44">{formatNumberPoints(devisSelectionne.montantTVA)}</td>
                      </tr>
                    )}
                    <tr className="text-white" style={{ background: 'var(--color-primary)' }}>
                      <td className="px-4 py-3 font-bold text-base">
                        ✅ MONTANT TOTAL À PAYER (TTC)
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-lg w-44">{formatFCFA(devisSelectionne.montantTTC)}</td>
                    </tr>
                  </tbody>
                </table>

              </div>

              {/* ══ NOTES / OBSERVATIONS ══ */}
              {devisSelectionne.notes && (
                <div className="border rounded-lg overflow-hidden" style={{ borderColor: '#f0c060' }}>
                  <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest" style={{ background: '#fffbf0', color: '#E05A00', borderBottom: '1px solid #f0c060' }}>Notes / Observations</div>
                  <div className="p-3 text-sm text-gray-700 leading-relaxed" style={{ background: '#fffbf0' }}>{devisSelectionne.notes}</div>
                </div>
              )}

              {/* ══ CONDITIONS ══ */}
              <div className="border rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white" style={{ background: 'var(--color-primary)' }}>II. Conditions &amp; Validité</div>
                <div className="p-3 text-xs text-gray-600 leading-loose" style={{ background: '#f8f9ff' }}>
                  • Ce devis est valable <strong>trente (30) jours</strong> à compter de sa date d'émission.<br/>
                  • Pour acceptation, retourner ce document <strong>signé et cacheté</strong>.
                </div>
              </div>

              {/* ══ SIGNATURES ══ */}
              <div className="border rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-white" style={{ background: 'var(--color-primary)' }}>III. Signatures</div>
                <div className="grid grid-cols-2 gap-0">
                  <div className="p-4 text-center border-r">
                    <p className="text-xs font-bold uppercase mb-1" style={{ color: 'var(--color-primary)' }}>Lu et approuvé — Le Client</p>
                    <p className="text-xs text-gray-500 mb-2">Nom &amp; Fonction : ___________________</p>
                    <div className="h-12 border-b-2 mx-4 mb-2" style={{ borderColor: 'var(--color-primary)' }}></div>
                    <p className="text-xs text-gray-400">Date : ___ / ___ / _______</p>
                    <p className="text-xs text-gray-400">Cachet &amp; Signature</p>
                  </div>
                  <div className="p-4 text-center" style={{ background: '#f0f4ff' }}>
                    <p className="text-xs font-bold uppercase text-white mb-1 -mx-4 -mt-4 px-4 py-1.5" style={{ background: 'var(--color-primary)' }}>Pour SIKA INDUSTRIE — Le Gérant</p>
                    <p className="text-sm font-bold mt-1 mb-2" style={{ color: 'var(--color-primary)' }}>KOMLAN AMEMATCHRON</p>
                    <div className="h-12 border-b-2 mx-4 mb-2" style={{ borderColor: 'var(--color-primary)' }}></div>
                    <p className="text-xs text-gray-400">Date : ___ / ___ / _______</p>
                    <p className="text-xs text-gray-400">Cachet &amp; Signature</p>
                  </div>
                </div>
              </div>

            </div>

              {/* Boutons d'action fixes */}
              <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 px-6 py-3 border-t border-border bg-surface">
                {isDevisEnAttente(devisSelectionne.statut) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangerStatut(devisSelectionne, 'VALIDE')
                      setShowModalVoir(false)
                    }}
                    className="shrink-0 px-4 py-2 rounded font-semibold text-white opacity-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                    style={{ backgroundColor: 'var(--color-success)' }}
                  >
                    ✅ Valider
                  </button>
                )}
                {isDevisEnAttente(devisSelectionne.statut) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangerStatut(devisSelectionne, 'ANNULE')
                      setShowModalVoir(false)
                    }}
                    className="shrink-0 px-4 py-2 rounded font-semibold text-white opacity-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                    style={{ backgroundColor: '#DC2626' }}
                  >
                    ❌ Annuler
                  </button>
                )}
                {devisSelectionne.statut !== 'FACTURE' && devisSelectionne.statut !== 'ANNULE' && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowModalVoir(false)
                      handleConvertirEnFacture(devisSelectionne)
                    }}
                    className="shrink-0 px-4 py-2 rounded font-semibold text-white opacity-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                    style={{ backgroundColor: 'var(--color-accent)' }}
                  >
                    🔄 Convertir en Facture
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handlePrintDevis(devisSelectionne)
                  }}
                  className="shrink-0 px-4 py-2 rounded font-semibold text-white opacity-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  style={{ backgroundColor: 'var(--color-primary)' }}
                >
                  🖨️ Imprimer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowModalVoir(false)
                    handleModifier(devisSelectionne)
                  }}
                  className="shrink-0 px-4 py-2 rounded font-semibold text-white opacity-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  style={{ backgroundColor: 'var(--color-secondary)' }}
                >
                  Modifier
                </button>
                <button
                  type="button"
                  onClick={() => setShowModalVoir(false)}
                  className="shrink-0 px-4 py-2 rounded font-semibold border border-slate-300 opacity-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  style={{ backgroundColor: 'var(--color-surface-muted)', color: 'var(--color-primary)' }}
                >
                  Fermer
                </button>
              </div>
          </div>
        </div>
      )}

      {/* Modal de gestion des doublons */}
      {showGestionDoublons && (
        <GestionDoublons 
          onClose={() => setShowGestionDoublons(false)} 
          type="devis"
        />
      )}
          {showSignaturePad && (
        <SignaturePad 
          onSave={handleSignatureSave} 
          onCancel={() => setShowSignaturePad(null)} 
        />
      )}
    </div>
  )
}