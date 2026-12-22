// ═══════════════════════════════════════════════════════════════
// SIKA INDUSTRIE — GABARIT DOCUMENT (API jsPDF alternative)
// En-tête + pied de page SIKA — proviennent du GABARIT UNIQUE sikaDocument.js.
// ═══════════════════════════════════════════════════════════════
import { jsPDF } from 'jspdf'
import {
  A4, CONTENT_W, LAYOUT, RENDERED,
  SIGNATURE_W, SIGNATURE_H, SIKA_IMG, pageLabel,
} from './sikaDocument.js'

/**
 * Ajoute l'en-tête SIKA (gabarit unique) à la page courante.
 * @param {jsPDF} doc
 */
export const addSikaHeader = (doc) => {
  const headerBottom = LAYOUT.enteteTop + RENDERED.entete
  try {
    doc.addImage(SIKA_IMG.entete, 'PNG', A4.MARGIN, LAYOUT.enteteTop, CONTENT_W, RENDERED.entete)
    // Ligne de séparation sous l'en-tête
    doc.setDrawColor(27, 42, 74)
    doc.setLineWidth(0.6)
    doc.line(A4.MARGIN, headerBottom + 1, A4.W - A4.MARGIN, headerBottom + 1)
  } catch (e) {
    console.error('Erreur chargement en-tête:', e)
    doc.setFillColor(27, 42, 74)
    doc.rect(0, 0, A4.W, 24, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(15)
    doc.setFont(undefined, 'bold')
    doc.text('SIKA INDUSTRIE', A4.W / 2, 14, { align: 'center' })
  }
}

/**
 * Ajoute le pied de page SIKA (gabarit unique) collé en bas de la page courante,
 * avec la numérotation de page.
 * @param {jsPDF} doc
 * @param {number} pageNumber
 * @param {number} totalPages
 */
export const addSikaFooter = (doc, pageNumber = 1, totalPages = 1) => {
  const piedY = A4.H - 4 - RENDERED.pied

  // Signature électronique (alignée à droite, au-dessus du pied)
  const sigX = A4.W - A4.MARGIN - SIGNATURE_W
  const sigY = piedY - SIGNATURE_H - 2
  try {
    doc.addImage(SIKA_IMG.signature, 'JPEG', sigX, sigY, SIGNATURE_W, SIGNATURE_H)
  } catch (e) {
    console.error('Erreur chargement signature:', e)
  }

  // Pied de page SIKA (image + ligne de séparation incluses)
  try {
    doc.addImage(SIKA_IMG.pied, 'PNG', A4.MARGIN, piedY, CONTENT_W, RENDERED.pied)
  } catch (e) {
    console.error('Erreur chargement pied de page:', e)
    doc.setDrawColor(230, 0, 0)
    doc.setLineWidth(0.5)
    doc.line(A4.MARGIN, piedY, A4.W - A4.MARGIN, piedY)
    doc.setFillColor(245, 245, 245)
    doc.rect(A4.MARGIN, piedY, CONTENT_W, RENDERED.pied, 'F')
    doc.setTextColor(0, 0, 0)
    doc.setFontSize(8)
    doc.setFont(undefined, 'normal')
    doc.text('SIKA INDUSTRIE — Confidentiel', A4.MARGIN, piedY + 8)
    doc.text('www.sika-industrie.com', A4.W / 2, piedY + 8, { align: 'center' })
  }

  // Numérotation de page
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(100, 100, 100)
  doc.text(pageLabel(pageNumber, totalPages), A4.W - A4.MARGIN, A4.H - 2.5, { align: 'right' })
}

/**
 * Ajoute en-tête et pied de page à toutes les pages d'un document
 * @param {jsPDF} doc
 * @param {number} totalPages - optionnel (calculé automatiquement sinon)
 */
export const addSikaHeaderFooterToAllPages = (doc, totalPages = null) => {
  const pages = totalPages || doc.internal.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    addSikaHeader(doc)
    addSikaFooter(doc, i, pages)
  }
}

/**
 * Crée un nouveau document PDF A4 avec en-tête et pied de page du gabarit unique.
 * @param {string} orientation - 'portrait' ou 'landscape'
 * @returns {jsPDF}
 */
export const createSikaPDF = (orientation = 'portrait') => {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })
  addSikaHeader(doc)
  addSikaFooter(doc, 1, 1)
  return doc
}

/**
 * Marges de contenu recommandées, alignées sur le gabarit unique
 * (marges latérales 10 mm, contenu entre en-tête et pied).
 */
export const getSikaContentMargins = () => ({
  top: LAYOUT.contentTop,
  bottom: A4.H - LAYOUT.contentBottom,
  left: A4.MARGIN,
  right: A4.MARGIN,
})

/** Hauteur disponible pour le contenu sur une page (mm). */
export const getSikaContentHeight = () => LAYOUT.contentBottom - LAYOUT.contentTop

/**
 * Ajoute une nouvelle page avec en-tête et pied de page.
 * @param {jsPDF} doc
 * @returns {number} Numéro de la nouvelle page
 */
export const addSikaPage = (doc) => {
  doc.addPage()
  const pageNumber = doc.internal.getNumberOfPages()
  addSikaHeader(doc, pageNumber)
  addSikaFooter(doc, pageNumber, pageNumber) // Sera mis à jour à la fin
  return pageNumber
}
