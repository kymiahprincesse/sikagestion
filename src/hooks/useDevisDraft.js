import { useEffect, useRef, useState, useCallback } from 'react'

/**
 * Hook pour la sauvegarde automatique et résiliente des brouillons de devis
 * Évite toute perte de données lors d'un rafraîchissement, d'un changement d'onglet
 * ou d'une déconnexion inattendue.
 */
export function useDevisDraft(typeDevis, devisData, setDevisData, isEditing = false) {
  const storageKey = `sika_draft_devis_${(typeDevis || 'general').toLowerCase()}`
  const [brouillonRestaure, setBrouillonRestaure] = useState(false)
  const isInitialMount = useRef(true)
  const timerRef = useRef(null)

  // 1. Restauration au montage si on n'édite pas un devis existant
  useEffect(() => {
    if (isEditing) return

    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        // Vérifier si le brouillon contient des données utiles
        const aDesLignes = parsed.lignes && parsed.lignes.some(l => l.designation || l.qte > 0 || l.pu > 0 || l.ml > 0 || l.pt > 0)
        const aDesInfos = parsed.clientId || parsed.objet || (parsed.notes && parsed.notes.trim() !== '')

        if (aDesLignes || aDesInfos) {
          setDevisData(prev => ({
            ...prev,
            ...parsed,
            // Garder la date du jour si non spécifiée
            date: parsed.date || prev.date
          }))
          setBrouillonRestaure(true)
        }
      }
    } catch (e) {
      console.warn('Impossible de charger le brouillon de devis:', e)
    }
  }, [storageKey, isEditing, setDevisData])

  // 2. Sauvegarde automatique avec anti-rebond (debounce)
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false
      return
    }

    if (isEditing) return

    if (timerRef.current) clearTimeout(timerRef.current)

    timerRef.current = setTimeout(() => {
      try {
        if (!devisData) return
        const aDesLignes = devisData.lignes && devisData.lignes.some(l => l.designation || l.qte > 0 || l.pu > 0 || l.ml > 0 || l.pt > 0)
        const aDesInfos = devisData.clientId || devisData.objet || (devisData.notes && devisData.notes.trim() !== '')

        if (aDesLignes || aDesInfos) {
          localStorage.setItem(storageKey, JSON.stringify(devisData))
        }
      } catch (e) {
        console.warn('Erreur lors de la sauvegarde du brouillon:', e)
      }
    }, 400)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [devisData, storageKey, isEditing])

  // 3. Effacer le brouillon (appelé lors de l'enregistrement final ou réinitialisation)
  const effacerBrouillon = useCallback(() => {
    try {
      localStorage.removeItem(storageKey)
      setBrouillonRestaure(false)
    } catch (e) {
      console.warn('Erreur effacement brouillon:', e)
    }
  }, [storageKey])

  return {
    brouillonRestaure,
    setBrouillonRestaure,
    effacerBrouillon
  }
}
