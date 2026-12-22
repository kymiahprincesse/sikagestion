// ═══════════════════════════════════════════════════════════════
// SIKA INDUSTRIE — UTILITAIRE CENTRAL D'IMPRESSION ET PDF
// ═══════════════════════════════════════════════════════════════
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
// Gabarit unique des documents SIKA (en-tête / pied / marges) :
import { loadSikaImages, drawSikaHeader, drawSikaFooter } from './sikaDocument.js';

// ─── DIMENSIONS PAGE A4 ─────────────────────────────────────
const PAGE_W = 210;   // mm
const PAGE_H = 297;   // mm
const MARGE_G = 10;   // mm gauche
const MARGE_D = 10;   // mm droite
const CONTENT_W = PAGE_W - MARGE_G - MARGE_D;

/**
 * Crée un nouveau document jsPDF A4 portrait avec :
 * - En-tête SIKA officiel en haut
 * - Pied de page SIKA officiel en bas
 * - Numérotation des pages
 * Retourne { doc, startY, endY, ... } où startY = Y de début du contenu
 */
export async function createSikaPDF(titre = '', options = {}) {
  const { showSignature = false } = typeof options === 'boolean' ? { showSignature: options } : options;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Charge les images via le gabarit unique
  const { entete, pied, signature } = await loadSikaImages({ withSignature: showSignature });

  const totalPages = () => doc.internal.getNumberOfPages();

  // Fonction appliquée à CHAQUE page (gabarit unique : en-tête haut + pied bas + n° page)
  function applyHeaderFooter(pageNum) {
    doc.setPage(pageNum);
    drawSikaHeader(doc, entete, titre, pageNum);
    drawSikaFooter(doc, pied, { pageNum, totalPages: totalPages(), signature, showSignature });
  }

  // startY = là où commence le contenu (sous l'en-tête + titre)
  const enteteRatio = entete ? (entete.w / entete.h) : 1;
  const enteteRenderedH = entete ? (CONTENT_W / enteteRatio) : 24;
  const startY = 4 + enteteRenderedH + (titre ? 11 : 4);

  // endY = là où le contenu doit s'arrêter (avant le pied)
  const piedRatio = pied ? (pied.w / pied.h) : 1;
  const piedRenderedH = pied ? (CONTENT_W / piedRatio) : 14;
  const signatureRenderedH = (showSignature && signature) ? (85 / (signature.w / signature.h)) + 2 : 0;
  const endY = PAGE_H - piedRenderedH - signatureRenderedH - 7;

  return {
    doc,
    startY,
    endY,
    applyHeaderFooter,
    MARGE_G,
    MARGE_D,
    PAGE_W,
    PAGE_H,
    CONTENT_W,
    entete,
    pied,
    signature,
    piedRenderedH,
    enteteRenderedH,
    signatureRenderedH,
  };
}

/**
 * Ajoute un filigrane d'identification en bas de chaque page PDF
 * Format : "Imprimé par [NOM] ([ROLE]) — le DD/MM/YYYY à HH:MM:SS"
 */
export function addDocumentStamp(doc, user, pageNum, totalPages) {
  const now = new Date();
  const dateStr = now.toLocaleDateString('fr-FR', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
  const heureStr = now.toLocaleTimeString('fr-FR', {
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });

  const stampText = `📄 Imprimé par : ${user.nom} (${user.role})  —  Le ${dateStr} à ${heureStr}  —  Page ${pageNum}/${totalPages}`;

  doc.setPage(pageNum);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(150, 150, 160);

  doc.setFillColor(248, 248, 252);
  doc.rect(14, 272, 182, 5, 'F');

  doc.text(stampText, 105, 275.5, { align: 'center' });

  doc.setTextColor(27, 42, 74);
}

/**
 * Ajoute un filigrane diagonal semi-transparent (documents sensibles)
 * À utiliser sur factures et documents financiers
 */
export function addDiagonalWatermark(doc, user) {
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.saveGraphicsState();
    doc.setGState(new doc.GState({ opacity: 0.04 }));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(27, 42, 74);
    doc.text(
      user.nom.toUpperCase(),
      105, 148,
      { align: 'center', angle: 45 }
    );
    doc.restoreGraphicsState();
  }
}

/**
 * Finalise le PDF : applique en-tête/pied sur TOUTES les pages et télécharge
 */
export async function finalizeSikaPDF(ctx, filename, user = null) {
  const { doc, applyHeaderFooter } = ctx;
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    applyHeaderFooter(i);
    if (user) addDocumentStamp(doc, user, i, n);
  }
  doc.save(filename);
}

/**
 * Génère un tableau autoTable avec style SIKA (calibré pour tenir sur A4)
 */
export function sikaTable(doc, columns, rows, startY, ctx, options = {}) {
  const {
    fitOnePage = false,
    reserveBottom = 0,
    columnStyles = {},
    fontSize: customFontSize,
    cellPadding: customPadding,
  } = options;

  let fontSize = customFontSize ?? 8;
  let cellPadding = customPadding ?? 2;
  let headFontSize = 8.5;

  if (fitOnePage && rows.length > 0) {
    const availH = Math.max(40, ctx.endY - startY - reserveBottom);
    const headerH = 7.5;
    const maxRowH = (availH - headerH) / rows.length;
    if (maxRowH < 6.5) {
      // Adapter dynamiquement la taille de police et le padding pour tenir sur 1 seule page A4
      fontSize = Math.max(5.5, Math.min(8, (maxRowH - 1.2) / 0.42));
      cellPadding = Math.max(0.6, Math.min(2, (maxRowH - fontSize * 0.42) / 2));
      headFontSize = Math.max(6.2, Math.min(8.5, fontSize + 0.5));
    }
  }

  const bottomMargin = ctx.piedRenderedH + (ctx.signatureRenderedH || 0) + 6;

  autoTable(doc, {
    startY,
    margin: { left: ctx.MARGE_G, right: ctx.MARGE_D, bottom: bottomMargin },
    head: [columns],
    body: rows,
    rowPageBreak: 'avoid',
    styles: {
      fontSize,
      cellPadding,
      font: 'helvetica',
      textColor: [27, 42, 74],
      lineColor: [200, 200, 208],
      lineWidth: 0.25,
      overflow: fitOnePage ? 'ellipsize' : 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [27, 42, 74],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: headFontSize,
      cellPadding: Math.max(1.2, cellPadding),
    },
    alternateRowStyles: {
      fillColor: [232, 236, 244],
    },
    columnStyles,
    didDrawPage: () => {
      // Sur chaque nouvelle page créée par autoTable : en-tête + pied
      ctx.applyHeaderFooter(doc.internal.getCurrentPageInfo().pageNumber);
    },
  });
  return doc.lastAutoTable.finalY;
}

/**
 * Ouvre le PDF dans un nouvel onglet pour impression
 */
export async function openPDFForPrint(ctx, user = null) {
  const { doc, applyHeaderFooter } = ctx;
  
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    applyHeaderFooter(i);
    if (user) addDocumentStamp(doc, user, i, n);
  }
  
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.onload = () => {
      win.focus();
      win.print();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    };
  }
}

/**
 * Utilitaire pour formater les montants avec points comme séparateurs
 */
export function formatMontant(montant) {
  if (!montant && montant !== 0) return '0';
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(montant);
  // Remplacer les espaces par des points (format 1.100.000.000)
  return formatted.replace(/\s/g, '.');
}

/**
 * Utilitaire pour formater les dates
 */
export function formatDate(date) {
  if (!date) return '—';
  const d = new Date(date);
  return d.toLocaleDateString('fr-FR');
}

/**
 * Utilitaire pour formater les dates longues
 */
export function formatDateLong(date) {
  if (!date) return '—';
  const d = new Date(date);
  return d.toLocaleDateString('fr-FR', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });
}
