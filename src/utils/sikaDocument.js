// ═══════════════════════════════════════════════════════════════
// SIKA INDUSTRIE — GABARIT UNIQUE DES DOCUMENTS (en-tête + pied de page)
// ───────────────────────────────────────────────────────────────
// SOURCE DE VÉRITÉ réutilisée par TOUS les documents imprimés / exportés :
//   • devisTemplate.js   (HTML → aperçu écran, impression, export PDF) — devis & anciens devis
//   • printUtils.js      (jsPDF → listes, registres, fiches, exports)
//   • pdfTemplate.js     (jsPDF → planification, import/export)
//   • Fournisseurs.jsx   (HTML → impression liste fournisseurs)
//
// Règle d'or : on ne duplique JAMAIS le pied de page. Toute retouche de marge,
// de hauteur ou de position se fait ICI et se propage partout.
// Dimension A4 portrait, marges 10 mm. Le pied est toujours collé en bas de page.
// ═══════════════════════════════════════════════════════════════
import enteteImg from '../assets/ENTETE SIKApng1.png';
import piedImg from '../assets/ENTETE SIKA pied 1.png';
import signatureImg from '../assets/signature.jpg';

// ── Visuels importés (rendu jsPDF / html2canvas) ────────────────
export const SIKA_IMG = {
  entete: enteteImg,
  pied: piedImg,
  signature: signatureImg,
};

// ── Mêmes visuels servis en statique (fenêtre HTML imprimée) ─────
export const SIKA_PUBLIC = {
  entete: '/entete-sika.png',
  pied: '/pied-sika.png',
  signature: '/signature.jpg',
};

// ── Dimensions natives des visuels (px) — mesurées ──────────────
export const SIKA_NATIVE = {
  entete: { w: 1612, h: 391 },
  pied: { w: 3386, h: 360 },
  signature: { w: 1080, h: 414 },
};

// ── A4 portrait + marges 10 mm ─────────────────────────────────
export const A4 = { W: 210, H: 297, MARGIN: 10 };
export const CONTENT_W = A4.W - A4.MARGIN * 2; // 190 mm

// ── Hauteurs rendues à 190 mm de large (mm) ────────────────────
export const RENDERED = {
  entete: CONTENT_W / (SIKA_NATIVE.entete.w / SIKA_NATIVE.entete.h), // ≈ 46,13 mm
  pied: CONTENT_W / (SIKA_NATIVE.pied.w / SIKA_NATIVE.pied.h), // ≈ 20,20 mm
};

// Signature : largeur fixe 85 mm (comme à l'identique dans le design actuel)
export const SIGNATURE_W = 85;
export const SIGNATURE_H = SIGNATURE_W / (SIKA_NATIVE.signature.w / SIKA_NATIVE.signature.h); // ≈ 32,58 mm

// ── Positions verticales de référence (mm) ─────────────────────
export const LAYOUT = {
  enteteTop: 4,
  piedBottom: 4,
  headerBottom: 4 + RENDERED.entete,
  contentTop: 4 + RENDERED.entete + 2,
  contentBottom: A4.H - 4 - RENDERED.pied - 2,
};

// ═══════════════════════════════════════════════════════════════
//  BLOC SIGNATURE (aperçu / impression HTML — devis)
// ───────────────────────────────────────────────────────────────
// Dans l'image native signature.jpg (1080×414), le dessin utile
// (Le Gérant / signature + cachet / nom « KOMLAN… ») n'occupe que
// la zone x[622..948] y[65..327] : le reste est du blanc.
// On recadre ce blanc (boîte à débordement masqué) pour que le dessin
// soit net et bien visible, sans jamais le déformer (ratio conservé).
export const SIGNATURE_CROP = { x: 622, y: 65, w: 327, h: 263 }; // px mesurés
export const SIGNATURE_DRAW_W = 55; // largeur du DESSIN visible (mm)
const SIG_SCALE = SIGNATURE_DRAW_W / SIGNATURE_CROP.w; // mm par px natif
export const SIGNATURE_BOX = {
  width: SIGNATURE_DRAW_W,
  height: SIGNATURE_CROP.h * SIG_SCALE, // ≈ 44,23 mm
  imgWidth: SIKA_NATIVE.signature.w * SIG_SCALE, // ≈ 181,65 mm
  imgLeft: -SIGNATURE_CROP.x * SIG_SCALE, // ≈ -104,62 mm
  imgTop: -SIGNATURE_CROP.y * SIG_SCALE, // ≈ -10,93 mm
};
// Le nom « KOMLAN… » doit rester ~3 mm au-dessus des barres du pied (sans les toucher).
const PIED_BARS_PX = 30; // hauteur des barres dans l'image pied (px mesurés)
const PIED_BARS_Y = A4.H - LAYOUT.piedBottom - RENDERED.pied
  + (PIED_BARS_PX / SIKA_NATIVE.pied.h) * RENDERED.pied; // ≈ 274,48 mm
export const SIGNATURE_GAP = 1.8; // mm avant barres (≈ 3 mm visibles une fois le blanc de l'image retiré)
export const SIGNATURE_BOTTOM = A4.H - PIED_BARS_Y + SIGNATURE_GAP; // ≈ 25,52 mm depuis le bas de page

/** Libellé de numérotation de page : « Page 1 / 2 » */
export function pageLabel(page, total) {
  return `Page ${page} / ${total}`;
}

// ═══════════════════════════════════════════════════════════════
//  CHARGEMENT D'IMAGES (jsPDF) — partagé
// ═══════════════════════════════════════════════════════════════
export function loadImageAsBase64(imgSrc) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      resolve({ data: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => reject(new Error('Impossible de charger l\'image SIKA'));
    img.src = imgSrc;
  });
}

/** Charge les images SIKA (en-tête + pied, + signature optionnelle) pour jsPDF. */
export async function loadSikaImages({ withSignature = false } = {}) {
  try {
    const [entete, pied, signature] = await Promise.all([
      loadImageAsBase64(SIKA_IMG.entete),
      loadImageAsBase64(SIKA_IMG.pied),
      withSignature ? loadImageAsBase64(SIKA_IMG.signature).catch(() => null) : Promise.resolve(null),
    ]);
    return { entete, pied, signature };
  } catch {
    return { entete: null, pied: null, signature: null };
  }
}

// ═══════════════════════════════════════════════════════════════
//  RENDU jsPDF — en-tête + pied (positions identiques au design actuel)
// ═══════════════════════════════════════════════════════════════

/**
 * Dessine l'en-tête SIKA sur la page courante du document jsPDF.
 * @param {jsPDF} doc
 * @param {{data,w,h}|null} entete  image base64 (null → bandeau navy de secours)
 * @param {string} titre            titre du document (affiché sous l'en-tête, page 1 uniquement)
 * @param {number} pageNum
 * @param {{showSignature:boolean, pied:any, signature:any}} opts
 */
export function drawSikaHeader(doc, entete, titre = '', pageNum = 1) {
  if (entete) {
    const enteteH = CONTENT_W / (entete.w / entete.h);
    doc.addImage(entete.data, 'PNG', A4.MARGIN, LAYOUT.enteteTop, CONTENT_W, enteteH);
    doc.setDrawColor(27, 42, 74);
    doc.setLineWidth(0.6);
    doc.line(A4.MARGIN, LAYOUT.enteteTop + enteteH + 1, A4.W - A4.MARGIN, LAYOUT.enteteTop + enteteH + 1);
  } else {
    doc.setFillColor(27, 42, 74);
    doc.rect(0, 0, A4.W, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.setFont('helvetica', 'bold');
    doc.text('SIKA INDUSTRIE', A4.W / 2, 14, { align: 'center' });
  }

  if (titre && pageNum === 1) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(27, 42, 74);
    doc.text(titre.toUpperCase(), A4.W / 2, LAYOUT.contentTop + 4.5, { align: 'center' });
  }
}

/**
 * Dessine le pied de page SIKA collé en bas de la page courante + numérotation.
 */
export function drawSikaFooter(doc, pied, { pageNum = 1, totalPages = 1, signature = null, showSignature = false } = {}) {
  if (pied) {
    const piedH = CONTENT_W / (pied.w / pied.h);
    const piedY = A4.H - 4 - piedH;

    if (showSignature && signature) {
      const sigH = SIGNATURE_W / (signature.w / signature.h);
      doc.addImage(signature.data, 'JPEG', A4.W - A4.MARGIN - SIGNATURE_W, piedY - sigH - 2, SIGNATURE_W, sigH);
    }
    doc.addImage(pied.data, 'PNG', A4.MARGIN, piedY, CONTENT_W, piedH);
  } else {
    const piedY = A4.H - 14;
    doc.setDrawColor(230, 0, 0);
    doc.setLineWidth(0.5);
    doc.line(A4.MARGIN, piedY, A4.W - A4.MARGIN, piedY);
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text('SIKA INDUSTRIE — Confidentiel', A4.MARGIN, piedY + 5);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text(pageLabel(pageNum, totalPages), A4.W - A4.MARGIN, A4.H - 2.5, { align: 'right' });
}

// ═══════════════════════════════════════════════════════════════
//  RENDU HTML — en-tête + pied (fenêtre d'aperçu / impression)
// ═══════════════════════════════════════════════════════════════

/** Markup de l'image d'en-tête SIKA (posée en haut de chaque feuille A4). */
export function sikaHeaderHTML(baseUrl = '', extraClass = '') {
  return `<img class="sika-header-img ${extraClass}" src="${baseUrl}${SIKA_PUBLIC.entete}" alt="SIKA INDUSTRIE" onerror="this.style.display='none'"/>`;
}

/**
 * Markup du pied de page SIKA (image + numérotation) — GABARIT UNIQUE.
 * À poser en bas de CHAQUE feuille A4.
 * @param {{baseUrl?:string, page?:number, total?:number, showNumber?:boolean}} opts
 */
export function sikaFooterHTML({ baseUrl = '', page = 1, total = 1, showNumber = true } = {}) {
  return `<div class="sika-footer">
      <img class="sika-footer-img" src="${baseUrl}${SIKA_PUBLIC.pied}" alt="SIKA INDUSTRIE" onerror="this.style.display='none'"/>
      ${showNumber ? `<div class="sika-page-num">${pageLabel(page, total)}</div>` : ''}
    </div>`;
}

/**
 * CSS commun du gabarit (feuille A4 + en-tête/pied collés en haut/bas).
 * Injecté par les templates HTML pour garantir une mise en page identique.
 */
export function sikaGabaritCSS() {
  return `
    .sika-sheet {
      position: relative;
      width: 210mm;
      height: 297mm;
      box-sizing: border-box;
      background: #fff;
      overflow: hidden;
    }
    .sika-header-img {
      position: absolute;
      top: 4mm;
      left: 10mm;
      width: 190mm;
      height: auto;
      display: block;
    }
    .sika-footer {
      position: absolute;
      left: 10mm;
      bottom: 4mm;
      width: 190mm;
    }
    .sika-footer-img { width: 190mm; height: auto; display: block; }
    .sika-page-num {
      position: absolute;
      right: 0;
      bottom: -3.2mm;
      font: normal 7.5pt Arial, Helvetica, sans-serif;
      color: #666;
    }
    .sika-content {
      position: absolute;
      top: ${LAYOUT.contentTop}mm;
      left: 10mm;
      width: 190mm;
      height: ${LAYOUT.contentBottom - LAYOUT.contentTop}mm;
      overflow: hidden;
    }
    /* Bloc signature : dessin signature.jpg recadré du blanc, ancré en bas à
       droite de la feuille, nom juste au-dessus des barres du pied de page. */
    .sika-signature-block {
      position: absolute;
      right: ${A4.MARGIN}mm;
      bottom: ${SIGNATURE_BOTTOM.toFixed(2)}mm;
      width: ${SIGNATURE_BOX.width}mm;
      height: ${SIGNATURE_BOX.height.toFixed(2)}mm;
      overflow: hidden;
    }
    .sika-signature-block img {
      position: absolute;
      left: ${SIGNATURE_BOX.imgLeft.toFixed(2)}mm;
      top: ${SIGNATURE_BOX.imgTop.toFixed(2)}mm;
      width: ${SIGNATURE_BOX.imgWidth.toFixed(2)}mm;
      height: auto;
      display: block;
    }
  `;
}

export default {
  A4,
  CONTENT_W,
  RENDERED,
  LAYOUT,
  SIKA_IMG,
  SIKA_PUBLIC,
  SIGNATURE_W,
  SIGNATURE_H,
  pageLabel,
  loadImageAsBase64,
  loadSikaImages,
  drawSikaHeader,
  drawSikaFooter,
  sikaHeaderHTML,
  sikaFooterHTML,
  sikaGabaritCSS,
};
