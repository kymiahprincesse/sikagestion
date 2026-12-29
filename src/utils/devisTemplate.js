// ═══════════════════════════════════════════════════════════════
// SIKA INDUSTRIE — TEMPLATE HTML UNIFIÉ POUR TOUS LES DEVIS
// Aperçu écran / impression / PDF — pages A4 paginées.
// Le pied de page vient du GABARIT UNIQUE (sikaDocument.js) et reste
// collé en bas de CHAQUE feuille A4, avec numérotation « Page 1 / N ».
// ═══════════════════════════════════════════════════════════════
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { useClientsStore } from '../store/useClientsStore';
import { useAuthStore } from '../store/useAuthStore';
import { useParametresStore } from '../store/useParametresStore';
import { useUtilisateursStore } from '../store/useUtilisateursStore';
// Gabarit unique des documents SIKA (en-tête / pied / marges / feuille A4) :
import { LAYOUT, SIKA_PUBLIC, sikaGabaritCSS } from './sikaDocument';

/**
 * Génère le HTML complet d'un devis prêt à imprimer sur A4
 * Entête et pied de page SIKA images, signatures doubles, spécifications par type
 *
 * @param {Object} data
 * @param {string} data.reference      - Numéro de référence
 * @param {string} data.objet          - Objet du devis
 * @param {string} data.type           - Type (CALORIFUGE, PLIAGE, etc.)
 * @param {Object} data.client         - { nom, interlocuteur, site, adresse, telephone }
 * @param {Object} data.infos          - { date, validite, etabliPar, tel, demandePar }
 * @param {Array}  data.lignes         - [{ designation, dn, qte, pu, montant, ...specs }]
 * @param {Object} data.specifications - Spécifications techniques (optionnel)
 * @param {string} data.notes          - Notes / observations (optionnel)
 * @param {string} data.statut         - Statut du devis (BROUILLON, VALIDE, etc.)
 * @param {number} data.montantBrut
 * @param {number} data.remise
 * @param {number} data.montantHT
 * @param {number} data.tva
 * @param {number} data.ttc
 * @returns {string} HTML complet
 */
export function generateDevisHTML(data, baseUrl = '') {
  let {
    reference = '',
    objet = '',
    type = '',
    client = {},
    infos = {},
    lignes = [],
    specifications = null,
    notes = '',
    montantHT = 0,
    tva = 0,
    tvaRate = 0.18,
    ttc = 0,
    remise = 0,
    montantBrut = 0,
    afficherSignature = true,
    signatureActive = true
  } = data;

  const montrerSignature = (data.afficherSignature !== false) && (data.signatureActive !== false);

  let companyName = 'SIKA INDUSTRIE';
  let companyTel = '(225) 07 97 25 25 26';

  // Enrichissement automatique du client et de l'utilisateur depuis les stores
  try {
    const params = useParametresStore.getState();
    if (params) {
      companyName = params.nomEntreprise || companyName;
      companyTel = params.telephoneEntreprise || companyTel;
    }

    const clients = useClientsStore.getState().clients;
    const user = useAuthStore.getState().utilisateurConnecte;

    // Rechercher le client pour récupérer ses informations enregistrées complètes
    const dbClient = clients.find(c => c.nom === client.nom || c.id === client.id || c.id === data.clientId);
    if (dbClient) {
      client = {
        ...dbClient,
        ...client,
        telephone: client.telephone || dbClient.contactTelephone || dbClient.telephone || '',
        email: client.email || dbClient.contactEmail || dbClient.email || '',
        adresse: client.adresse || dbClient.adresse || '',
        ville: client.ville || dbClient.ville || '',
        pays: client.pays || dbClient.pays || 'Côte d\'Ivoire',
        raisonSociale: client.raisonSociale || dbClient.raisonSociale || ''
      };
    }

    const usersList = useUtilisateursStore.getState().utilisateurs || [];

    // Récupérer le nom de la personne connectée (qui édite le devis) si générique
    if (!infos.etabliPar || infos.etabliPar === 'SIKA INDUSTRIE' || infos.etabliPar === 'Utilisateur') {
      if (user) {
        infos.etabliPar = user.nom || companyName;
        infos.tel = user.telephone || companyTel;
      } else {
        infos.etabliPar = companyName;
        infos.tel = companyTel;
      }
    }

    // Récupérer les informations de contact à jour de l'utilisateur ayant établi le devis
    if (infos.etabliPar && infos.etabliPar !== 'SIKA INDUSTRIE' && infos.etabliPar !== 'Utilisateur') {
      const etabliLower = infos.etabliPar.toLowerCase();
      const existingUser = usersList.find(u =>
        (u.nom && u.nom.toLowerCase() === etabliLower) ||
        (u.login && u.login.toLowerCase() === etabliLower) ||
        (u.email && u.email.toLowerCase() === etabliLower) ||
        (u.prenomNom && u.prenomNom.toLowerCase() === etabliLower)
      );
      if (existingUser && existingUser.telephone) {
        // L'utilisateur existe et a un numéro, on force son numéro de téléphone
        infos.tel = existingUser.telephone;
      } else if (user && user.telephone && (user.nom === infos.etabliPar || user.prenomNom === infos.etabliPar || user.email === infos.etabliPar)) {
        infos.tel = user.telephone;
      }
      // Ne pas forcer companyTel si le numéro de l'utilisateur était déjà fourni
    }
  } catch {
    // Silencieusement ignoré hors du contexte React (ex: tests unitaires)
  }

  const fmt = (val) => {
    if (!val && val !== 0) return '0';
    return new Intl.NumberFormat('fr-FR').format(Math.round(val));
  };

  const fmtDate = (date) => {
    if (!date) return new Date().toLocaleDateString('fr-FR');
    try { return new Date(date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }); }
    catch { return date; }
  };


  const formattedRef = reference && (reference.startsWith('N°') || reference.startsWith('n°')) ? reference : `N° ${reference}`;

  // ── Watermark brouillon ── (Désactivé à la demande pour l'impression)
  const draftWatermark = '';

  // ── Spécifications techniques (bloc gris) ──
  let specsHTML = '';
  if (specifications && Object.keys(specifications).length > 0 && (!type || type.toUpperCase() !== 'PLIAGE')) {
    const items = Object.entries(specifications)
      .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== 0)
      .map(([k, v]) => {
        const labels = {
          typeTole: 'Type de tôle', epaisseur: 'Épaisseur', nombrePlis: 'Nb plis',
          unitePrix: 'Unité de prix', typeTuyau: 'Type tuyau', pression: 'Pression',
          typeSoudure: 'Type soudure', materiau: 'Matériau', forme: 'Forme',
          volume: 'Volume', typeAcier: 'Type acier', portee: 'Portée',
          hauteur: 'Hauteur', typeCharpente: 'Type charpente'
        };
        return `<td style="padding:8px 14px;border-right:1px solid #dde;vertical-align:top;">
          <div style="font-size:8pt;color:#1A3A8F;font-weight:bold;text-transform:uppercase;margin-bottom:3px;">${labels[k] || k}</div>
          <div style="font-size:12pt;font-weight:bold;color:#1A3A8F;">${v}${k === 'epaisseur' ? ' mm' : ''}</div>
        </td>`;
      }).join('');
    if (items) {
      specsHTML = `
      <table width="100%" style="margin-bottom:10px;border:1px solid #1A3A8F;">
        <tr><td colspan="99" class="section-title">Spécifications techniques</td></tr>
        <tr style="background:#f8f9ff;">${items}</tr>
      </table>`;
    }
  }

  // ── Lignes du tableau ──
  const isCalorifuge = type && type.toUpperCase() === 'CALORIFUGE';
  const hasMlOrPt = isCalorifuge || lignes.some(l =>
    (l.ml !== undefined && l.ml !== null && l.ml !== '' && parseFloat(l.ml) > 0) ||
    (l.pt !== undefined && l.pt !== null && l.pt !== '' && parseFloat(l.pt) > 0)
  );

  const lignesHTML = lignes.length > 0 ? lignes.map((ligne, i) => {
    let desig = ligne.designation || '—';
    const details = [];
    if (ligne.typeTravail) details.push(ligne.typeTravail);
    if (ligne.materiau) details.push(ligne.materiau);
    if (ligne.typeTole) details.push(ligne.typeTole);
    if (ligne.epaisseur) details.push(`Ép. ${ligne.epaisseur}mm`);
    if (ligne.typeTuyau) details.push(ligne.typeTuyau);
    if (ligne.pression) details.push(ligne.pression);
    if (ligne.longueur && ligne.longueur > 0) details.push(`L: ${ligne.longueur}m`);
    if (ligne.surface && ligne.surface > 0) details.push(`${ligne.surface}m²`);

    // We no longer append ML and PT inline if they have their own columns
    if (!hasMlOrPt) {
      const mlPtParts = [];
      if (ligne.ml && parseFloat(ligne.ml) > 0) mlPtParts.push(`ML: ${ligne.ml}`);
      if (ligne.pt && parseFloat(ligne.pt) > 0) mlPtParts.push(`PT: ${ligne.pt}`);
      if (mlPtParts.length > 0) {
        desig += ` (${mlPtParts.join(' · ')})`;
      }
    }

    if (details.length > 0) {
      desig += `<br><span style="font-size:8pt;color:#555;font-style:italic;padding-left:4px;border-left:2px solid #1A3A8F;">${details.join(' · ')}</span>`;
    }
    const bg = i % 2 === 0 ? '#ffffff' : '#f7f7f7';
    const montant = ligne.montant || (ligne.qte * ligne.pu) || 0;

    if (hasMlOrPt) {
      const valMl = (ligne.ml !== undefined && ligne.ml !== null && ligne.ml !== '') ? ligne.ml : '-';
      const valPt = (ligne.pt !== undefined && ligne.pt !== null && ligne.pt !== '') ? ligne.pt : '-';
      return `<tr style="background:${bg};">
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8pt;text-align:center;color:#555;width:24px;">${i + 1}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;">${desig}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:center;font-weight:bold;color:#444;width:38px;">${valMl}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:center;font-weight:bold;color:#444;width:38px;">${valPt}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:center;font-weight:bold;color:#1A3A8F;width:42px;">${fmt(ligne.qte || 0)}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:right;width:90px;">${fmt(ligne.pu || 0)}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:right;font-weight:bold;color:#1A3A8F;width:100px;">${fmt(montant)}</td>
      </tr>`;
    } else {
      return `<tr style="background:${bg};">
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8pt;text-align:center;color:#555;width:24px;">${i + 1}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;">${desig}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:center;font-weight:bold;color:#1A3A8F;width:42px;">${fmt(ligne.qte || 0)}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:right;width:90px;">${fmt(ligne.pu || 0)}</td>
        <td style="padding:3.5px 6px;border:1px solid #e2e8f0;font-size:8.5pt;text-align:right;font-weight:bold;color:#1A3A8F;width:100px;">${fmt(montant)}</td>
      </tr>`;
    }
  }).join('') : `<tr><td colspan="${hasMlOrPt ? 7 : 5}" style="text-align:center;color:#999;padding:12px;font-size:8.5pt;">Aucune ligne</td></tr>`;

  const tableHeaderHTML = hasMlOrPt ? `
      <tr style="background:#1A3A8F;color:white;">
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:24px;text-align:center;">N°</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8.5pt;text-align:left;">DÉSIGNATION</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:38px;text-align:center;">ML</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:38px;text-align:center;">PT</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:42px;text-align:center;">QTÉ</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:90px;text-align:right;">P.U.</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:100px;text-align:right;">MONTANT</th>
      </tr>` : `
      <tr style="background:#1A3A8F;color:white;">
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:24px;text-align:center;">N°</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8.5pt;text-align:left;">DÉSIGNATION</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:42px;text-align:center;">QTÉ</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:90px;text-align:right;">P.U.</th>
        <th style="padding:3.5px 6px;border:1px solid #1A3A8F;font-size:8pt;width:100px;text-align:right;">MONTANT</th>
      </tr>`;

  // ── Sources des images du gabarit (fenêtre d'aperçu) ──
  const HEADER_SRC = `${baseUrl}${SIKA_PUBLIC.entete}`;
  const FOOTER_SRC = `${baseUrl}${SIKA_PUBLIC.pied}`;
  const SIGNATURE_SRC = `${baseUrl}${SIKA_PUBLIC.signature}`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DEVIS ${reference}</title>
  <style>
    /* ── Reset ── */
    *, *::before, *::after { margin:0; padding:0; box-sizing:border-box; }

    /* ── Forcer couleurs impression ── */
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    /* ── Body ── */
    html, body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 8.5pt;
      color: #222;
      background: #fff;
      width: 100%;
    }

    /* ── Page A4, marges 10 mm (géré par la feuille .sika-sheet) ── */
    @page {
      size: A4 portrait;
      margin: 0;
    }

    /* ── GABARIT UNIQUE : feuille A4 + en-tête haut + pied bas + n° page ── */
${sikaGabaritCSS()}

    /* ── Source de mesure (hors écran, jamais imprimée) ── */
    .sika-source {
      position: absolute;
      left: -10000px;
      top: 0;
      width: 190mm;
    }

    /* ── Tables ── */
    table { border-collapse: collapse; width: 100%; }

    /* ── Titres de section ── */
    .section-title {
      background: #1A3A8F !important;
      color: white !important;
      font-size: 8pt;
      font-weight: bold;
      padding: 3px 8px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    /* ── Sauts de page stricts évités : une ligne de tableau n'est jamais coupée ── */
    tr { page-break-inside: avoid; break-inside: avoid; }
    thead { display: table-header-group; }

    /* ── Watermark brouillon ── */
    .draft-watermark {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-35deg);
      z-index: 1000;
      color: #dc3545;
      font-size: 50pt;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 6px;
      opacity: 0.12;
      pointer-events: none;
      text-align: center;
      white-space: nowrap;
      border: 5px solid #dc3545;
      padding: 15px 40px;
      border-radius: 16px;
    }

    /* ── Aperçu écran : feuilles blanches empilées sur fond gris ── */
    @media screen {
      html, body { background: #555; padding: 20px 0; }
      .sika-sheets {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
      }
      .sika-sheet {
        background: #fff;
        box-shadow: 0 4px 25px rgba(0,0,0,0.3);
      }
    }

    /* ── Impression ── */
    @media print {
      html, body { background: #fff !important; padding: 0 !important; margin: 0 !important; }
      .sika-sheets { display: block; padding: 0; margin: 0; gap: 0; }
      .sika-sheet {
        box-shadow: none !important;
        break-after: page;
        page-break-after: always;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .sika-sheet:last-child {
        break-after: auto;
        page-break-after: auto;
      }
      .no-print-bar { display: none !important; }
      .sika-source { display: none !important; }
    }
  </style>
</head>
<body>

  <!-- ══ BARRE BOUTON (écran seulement) ══ -->
  <div class="no-print-bar" style="position:sticky;top:0;z-index:999;background:#1A3A8F;color:white;padding:8px 18px;display:flex;align-items:center;gap:16px;margin-bottom:12px;box-shadow:0 2px 8px rgba(0,0,0,0.3);">
    <button onclick="imprimerDevis()" style="background:#1A3A8F;color:white;border:none;padding:8px 18px;font-size:10pt;font-weight:bold;border-radius:5px;cursor:pointer;">
      &#128424; Imprimer
    </button>
    <button id="btn-save-pdf" onclick="enregistrerPDF()" style="background:#E60000;color:white;border:none;padding:8px 18px;font-size:10pt;font-weight:bold;border-radius:5px;cursor:pointer;">
      &#128196; Enregistrer en PDF (Email)
    </button>
    <button id="btn-toggle-sig" onclick="toggleSignaturePrint()" style="background:${montrerSignature ? '#008080' : '#6c757d'};color:white;border:none;padding:8px 16px;font-size:9pt;font-weight:bold;border-radius:5px;cursor:pointer;">
      ${montrerSignature ? '✍️ Signature : Activée' : '✍️ Signature : Désactivée'}
    </button>
    <span style="font-size:8.5pt;opacity:0.85;">Raccourci : Ctrl + P</span>
    <span style="margin-left:auto;font-size:8.5pt;opacity:0.8;">DEVIS ${reference} &mdash; ${type || 'SIKA INDUSTRIE'}</span>
  </div>

  ${draftWatermark}

  <!-- ══ FEUILLES A4 GÉNÉRÉES PAR PAGINATION ══ -->
  <div class="sika-sheets" id="sika-sheets"></div>

  <!-- ══ SOURCE (contenu mesuré puis réparti sur les feuilles A4) ══ -->
  <div class="sika-source" id="sika-source" aria-hidden="true">

    <!-- Bandeau DEVIS -->
    <div style="background: #1A3A8F; color: white; margin-bottom: 6px; border-radius: 4px; border-left: 6px solid #E30613; padding: 6px 12px; display: flex; align-items: center; justify-content: space-between;">
      <div style="font-size: 16pt; font-weight: 800; letter-spacing: 1px; text-transform: uppercase;">
        DEVIS ${formattedRef}
      </div>
      <div style="font-size: 8.5pt; font-weight: normal; opacity: 0.95;">
        <span>Abidjan, le ${fmtDate(infos.date)}</span>
        <span style="margin: 0 8px; color: #E30613;">&bull;</span>
        <span>Validit&#233; : ${infos.validite || '30 jours'}</span>
      </div>
    </div>

    <!-- Blocs client + infos -->
    <table width="100%" style="margin-bottom: 5px; border: 1px solid #cbd5e1; font-size: 8pt;">
      <tr>
        <td width="50%" style="vertical-align: top; border-right: 1px solid #cbd5e1; padding: 0;">
          <div class="section-title">Client</div>
          <table width="100%" style="padding: 2px 6px;">
            <tr><td style="padding: 1px 6px; font-size: 9.5pt; font-weight: bold; color: #1A3A8F;">${client.nom || client.entreprise || '-'}</td></tr>
            ${client.raisonSociale && client.raisonSociale !== client.nom ? `<tr><td style="padding: 0.5px 6px; font-size: 7.5pt; color: #666;">${client.raisonSociale}</td></tr>` : ''}
            ${client.secteur ? `<tr><td style="padding: 0.5px 6px; font-size: 7.5pt; color: #777;">Secteur : <b>${client.secteur}</b></td></tr>` : ''}
            ${client.adresse || client.site || client.ville ? `<tr><td style="padding: 1px 6px; font-size: 7.5pt; color: #444;">&#128205; ${[client.adresse || client.site, client.ville, client.pays].filter(Boolean).join(', ')}</td></tr>` : ''}
            ${client.interlocuteur ? `<tr><td style="padding: 1px 6px; font-size: 7.5pt; color: #444;">&#128100; Contact : <b>${client.interlocuteur}</b></td></tr>` : ''}
            ${infos.demandePar ? `<tr><td style="padding: 1px 6px; font-size: 7.5pt; color: #444;">&#128100; &Agrave; la demande de : <b>${infos.demandePar}</b></td></tr>` : ''}
            ${client.telephone ? `<tr><td style="padding: 0.5px 6px; font-size: 7.5pt; color: #444;">&#128222; ${client.telephone}</td></tr>` : ''}
            ${client.email ? `<tr><td style="padding: 0.5px 6px; font-size: 7.5pt; color: #444;">&#9993; ${client.email}</td></tr>` : ''}
          </table>
        </td>
        <td width="50%" style="vertical-align: top; padding: 0;">
          <div class="section-title">Informations du devis</div>
          <table width="100%" style="padding: 2px 6px; font-size: 7.5pt;">
            <tr><td style="padding: 1px 6px;"><b style="color: #1A3A8F; display: inline-block; width: 85px;">R&#233;f&#233;rence :</b> <b>${reference}</b></td></tr>
            <tr><td style="padding: 1px 6px;"><b style="color: #1A3A8F; display: inline-block; width: 85px;">Date :</b> ${fmtDate(infos.date)}</td></tr>
            <tr><td style="padding: 1px 6px;"><b style="color: #1A3A8F; display: inline-block; width: 85px;">Validit&#233; :</b> ${infos.validite || '30 jours'}</td></tr>
            <tr><td style="padding: 1px 6px;"><b style="color: #1A3A8F; display: inline-block; width: 85px;">&#201;tabli par :</b> ${infos.etabliPar || 'SIKA INDUSTRIE'}</td></tr>
            <tr><td style="padding: 1px 6px;"><b style="color: #1A3A8F; display: inline-block; width: 85px;">T&#233;l :</b> ${infos.tel || '(225) 07 97 25 25 26'}</td></tr>
            ${infos.demandePar ? `<tr><td style="padding: 1px 6px;"><b style="color: #1A3A8F; display: inline-block; width: 85px;">&Agrave; la demande :</b> ${infos.demandePar}</td></tr>` : ''}
          </table>
        </td>
      </tr>
    </table>

    <!-- Objet -->
    <div style="margin-bottom: 5px; border-left: 3.5px solid #1A3A8F; background: #f0f4ff; padding: 2.5px 8px;">
      <span style="font-size: 7.5pt; font-weight: bold; color: #1A3A8F; text-transform: uppercase; margin-right: 6px;">Objet :</span>
      <span style="font-size: 8pt; color: #222; font-weight: bold;">${objet || 'Prestations industrielles et métallurgiques'}</span>
    </div>

    <!-- Spécifications techniques -->
    ${specsHTML}

    <!-- Tableau des prestations -->
    <table class="sika-table" id="sika-table" width="100%" style="border: 1px solid #1A3A8F; margin-bottom: 0;">
      <thead>
        ${tableHeaderHTML}
      </thead>
      <tbody>${lignesHTML}</tbody>
    </table>

    <!-- Récapitulatif financier -->
    <table width="100%" style="border: 1px solid #cbd5e1; border-top: none; margin-bottom: 5px; font-size: 8pt;">
      ${montantBrut > 0 && remise > 0 ? `
      <tr style="background: #ffffff;">
        <td style="padding: 2px 8px; border: 1px solid #cbd5e1; color: #555;">Remise commerciale accord&#233;e</td>
        <td style="padding: 2px 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: right; color: #555;">&#8722; ${fmt(remise)}</td>
      </tr>` : ''}
      <tr style="background: #E8ECF4;">
        <td style="padding: 2.5px 8px; border: 1px solid #cbd5e1; font-weight: bold; color: #1A3A8F;">Montant Hors Taxes (HT)</td>
        <td style="padding: 2.5px 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: right; color: #E60000;">${fmt(montantHT)}</td>
      </tr>
      ${tva > 0 ? `
      <tr style="background: #ffffff;">
        <td style="padding: 2px 8px; border: 1px solid #cbd5e1; color: #555;">TVA appliqu&#233;e &#8212; taux ${Math.round(tvaRate * 100)}%</td>
        <td style="padding: 2px 8px; border: 1px solid #cbd5e1; font-weight: bold; text-align: right; color: #E60000;">${fmt(tva)}</td>
      </tr>` : ''}
      <tr style="background: #1A3A8F; color: white;">
        <td style="padding: 3.5px 8px; border: 1px solid #1A3A8F; font-size: 8.5pt; font-weight: bold;">MONTANT TOTAL &#192; PAYER (TTC)</td>
        <td style="padding: 3.5px 8px; border: 1px solid #1A3A8F; font-size: 9.5pt; font-weight: bold; text-align: right;">${fmt(ttc)} FCFA</td>
      </tr>
    </table>

    <!-- Notes / observations -->
    ${notes ? `
    <table width="100%" style="margin-bottom: 5px; border: 1px solid #cbd5e1; background: #fafafa; table-layout: fixed;">
      <tr><td style="padding: 2px 6px; font-size: 7pt; font-weight: bold; color: #1A3A8F; text-transform: uppercase; border-bottom: 1px solid #cbd5e1;">Notes / Observations</td></tr>
      <tr><td style="padding: 2.5px 6px; font-size: 7.5pt; color: #333; line-height: 1.3; white-space: pre-wrap; word-break: break-word;">${notes}</td></tr>
    </table>` : ''}

    <!-- Signature : dessin recadré, ancré en bas à droite de la dernière feuille
         (mise en forme et position définies dans le gabarit sikaDocument.js). -->
    <div class="sika-signature-block" style="display: ${montrerSignature ? 'block' : 'none'};">
      <img src="${SIGNATURE_SRC}" alt="Signature SIKA INDUSTRIE" onerror="this.parentNode.style.display='none'"/>
    </div>

  </div>

  <script>
    (function () {
      var PX_PER_MM = 96 / 25.4;
      var CONTENT_TOP = ${LAYOUT.contentTop};
      var CONTENT_BOTTOM = ${LAYOUT.contentBottom};
      var AVAIL = (CONTENT_BOTTOM - CONTENT_TOP) * PX_PER_MM;
      var TOLERANCE = 2; /* px : petite marge pour éviter de rogner une bordure */
      var HEADER_SRC = ${JSON.stringify(HEADER_SRC)};
      var FOOTER_SRC = ${JSON.stringify(FOOTER_SRC)};

      function outerH(el) {
        if (!el) return 0;
        var cs = getComputedStyle(el);
        var mt = parseFloat(cs.marginTop) || 0;
        var mb = parseFloat(cs.marginBottom) || 0;
        return el.getBoundingClientRect().height + Math.max(0, mt) + Math.max(0, mb);
      }

      function buildSheets() {
        var source = document.getElementById('sika-source');
        var host = document.getElementById('sika-sheets');
        if (!source || !host) return;
        host.innerHTML = '';

        var table = document.getElementById('sika-table');
        if (!table) return;

        // Bloc signature : placé hors flux, ancré en bas de la dernière feuille
        var signatureEl = source.querySelector('.sika-signature-block');

        var preEls = [];
        var tailEls = [];
        var seenTable = false;
        Array.prototype.forEach.call(source.children, function (ch) {
          if (ch === table) { seenTable = true; return; }
          if (signatureEl && ch === signatureEl) return;
          (seenTable ? tailEls : preEls).push(ch);
        });

        var thead = table.tHead ? table.tHead : null;
        var theadH = thead ? thead.getBoundingClientRect().height : 0;
        var rows = table.tBodies[0] ? Array.prototype.slice.call(table.tBodies[0].rows) : [];
        var rowHs = rows.map(function (r) { return r.getBoundingClientRect().height; });

        var sheets = [];
        var cur = null;

        function newSheet() {
          var sheet = document.createElement('div');
          sheet.className = 'sika-sheet';
          var header = document.createElement('img');
          header.className = 'sika-header-img';
          header.src = HEADER_SRC;
          header.alt = 'SIKA INDUSTRIE';
          var content = document.createElement('div');
          content.className = 'sika-content';
          var footer = document.createElement('div');
          footer.className = 'sika-footer';
          var fimg = document.createElement('img');
          fimg.className = 'sika-footer-img';
          fimg.src = FOOTER_SRC;
          fimg.alt = 'SIKA INDUSTRIE';
          var num = document.createElement('div');
          num.className = 'sika-page-num';
          footer.appendChild(fimg);
          footer.appendChild(num);
          sheet.appendChild(header);
          sheet.appendChild(content);
          sheet.appendChild(footer);
          host.appendChild(sheet);
          cur = { el: sheet, content: content, num: num, used: 0, tbody: null };
          sheets.push(cur);
          return cur;
        }

        function fits(extra) { return cur.used + extra <= AVAIL + TOLERANCE; }

        newSheet();

        // 1) Blocs avant le tableau (bandeau, client/infos, objet, specs)
        preEls.forEach(function (el) {
          var h = outerH(el);
          if (cur.used > 0 && !fits(h)) newSheet();
          cur.content.appendChild(el.cloneNode(true));
          cur.used += h;
        });

        // 2) Tableau : chaque ligne est atomique, l'en-tête est répété sur chaque feuille
        rows.forEach(function (tr, i) {
          var rowH = rowHs[i];
          if (cur.tbody) {
            if (!fits(rowH)) newSheet();
          } else if (cur.used > 0 && !fits(rowH + theadH)) {
            newSheet();
          }
          if (!cur.tbody) {
            var t = table.cloneNode(false);
            if (thead) t.appendChild(thead.cloneNode(true));
            var tb = document.createElement('tbody');
            t.appendChild(tb);
            cur.content.appendChild(t);
            cur.tbody = tb;
            cur.used += theadH;
          }
          cur.tbody.appendChild(tr.cloneNode(true));
          cur.used += rowH;
        });

        // 3) Bloc bas (totaux + notes + signature) : restent groupés ensemble
        var tailTotal = tailEls.reduce(function (a, b) { return a + outerH(b); }, 0);
        if (cur.used > 0 && !fits(tailTotal)) newSheet();
        tailEls.forEach(function (el) {
          cur.content.appendChild(el.cloneNode(true));
          cur.used += outerH(el);
        });

        // 4) Numérotation « Page i / N »
        var total = sheets.length;
        sheets.forEach(function (s, i) {
          s.num.textContent = 'Page ' + (i + 1) + ' / ' + total;
        });

        // 5) Signature : ancrée en bas à droite de la DERNIÈRE feuille
        if (signatureEl) {
          var sigClone = signatureEl.cloneNode(true);
          sigClone.removeAttribute('id');
          sheets[sheets.length - 1].el.appendChild(sigClone);
        }

        // Les clones ne doivent pas dupliquer les id
        Array.prototype.forEach.call(host.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
      }

      function toggleSignaturePrint() {
        var first = document.querySelector('.sika-signature-block');
        if (!first) return;
        var willShow = (first.style.display === 'none');
        Array.prototype.forEach.call(document.querySelectorAll('.sika-signature-block'), function (b) {
          b.style.display = willShow ? '' : 'none';
        });
        var btn = document.getElementById('btn-toggle-sig');
        if (btn) {
          btn.innerHTML = willShow ? '✍️ Signature : Activée' : '✍️ Signature : Désactivée';
          btn.style.background = willShow ? '#008080' : '#6c757d';
        }
        buildSheets();
      }

      function imprimerDevis() {
        buildSheets();
        window.print();
      }

      function enregistrerPDF() {
        var btn = document.getElementById('btn-save-pdf');
        if (window.opener && typeof window.opener.__sikaExportDevisPDF === 'function') {
          if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Génération PDF...'; }
          buildSheets();
          window.opener.__sikaExportDevisPDF(document, ${JSON.stringify((reference || 'DEVIS').replace(/[^a-zA-Z0-9_-]/g, '_'))})
            .finally(function () {
              if (btn) { btn.disabled = false; btn.innerHTML = '&#128196; Enregistrer en PDF (Email)'; }
            });
        } else {
          imprimerDevis();
        }
      }

      // Exposition globale (boutons inline + export PDF)
      window.imprimerDevis = imprimerDevis;
      window.enregistrerPDF = enregistrerPDF;
      window.toggleSignaturePrint = toggleSignaturePrint;
      window.sikaPaginate = buildSheets;

      function ready() { buildSheets(); }
      if (document.readyState === 'complete' || document.readyState === 'interactive') {
        ready();
      } else {
        document.addEventListener('DOMContentLoaded', ready);
      }
      window.addEventListener('load', ready);
      if (document.fonts && document.fonts.ready) { document.fonts.ready.then(ready); }
      window.addEventListener('beforeprint', ready);
    })();
  </script>

</body>
</html>`;
}

/**
 * Génère un objet de données devis à partir des données existantes du store
 * pour n'importe quel type de devis
 */
export function prepareDevisData(devisData, clients, utilisateur = {}) {
  const client = clients.find(c => c.id === devisData.clientId) || {};

  // Normaliser les lignes selon le type de devis avec tous les détails
  let lignes = [];
  if (devisData.lignes && Array.isArray(devisData.lignes)) {
    lignes = devisData.lignes.map(l => ({
      designation: l.designation || '',
      unite: l.unite || '',
      qte: parseFloat(l.qte) || 0,
      pu: parseFloat(l.pu) || 0,
      montant: parseFloat(l.montant) || (parseFloat(l.qte) * parseFloat(l.pu)) || 0,
      // Détails spécifiques par type de devis
      typeTravail: l.typeTravail || '',
      materiau: l.materiau || '',
      typeTole: l.typeTole || '',
      epaisseur: l.epaisseur || 0,
      typeTuyau: l.typeTuyau || '',
      pression: l.pression || '',
      longueur: l.longueur || 0,
      ml: l.ml || 0,
      pt: l.pt || 0,
      surface: l.surface || l.dimension || 0
    }));
  } else if (devisData.lignesCommerciales && Array.isArray(devisData.lignesCommerciales)) {
    lignes = devisData.lignesCommerciales.map(l => ({
      designation: l.designation || '',
      unite: l.unite || '—',
      qte: parseFloat(l.qte) || 0,
      pu: parseFloat(l.pu) || 0,
      montant: parseFloat(l.qte) * parseFloat(l.pu) || 0,
      // Détails supplémentaires si présents
      typeTravail: l.typeTravail || '',
      materiau: l.materiau || '',
      epaisseur: l.epaisseur || 0,
      longueur: l.longueur || 0,
      surface: l.surface || 0
    }));
  }

  // Calculer les totaux
  const montantBrut = parseFloat(devisData.montantBrut) ||
    lignes.reduce((sum, l) => sum + (l.montant || 0), 0);
  const tauxRemise = parseFloat(devisData.tauxRemise) || 0;
  const remise = parseFloat(devisData.remise) || (montantBrut * (tauxRemise / 100));
  const montantHT = parseFloat(devisData.montantHT) || (montantBrut - remise);
  const tvaActive = devisData.tvaActive !== false;

  // Récupération dynamique du taux TVA
  let currentTvaRate = 0.18;
  try {
    const params = useParametresStore.getState();
    if (params && params.tvaRate !== undefined) {
      currentTvaRate = params.tvaRate;
    }
  } catch (e) {
    console.error(e);
  }

  const savedTva = devisData.montantTVA !== undefined ? devisData.montantTVA : devisData.tva;
  const tva = (savedTva !== undefined && savedTva !== null && savedTva !== '' && !isNaN(savedTva))
    ? parseFloat(savedTva)
    : (tvaActive ? montantHT * currentTvaRate : 0);

  const savedTtc = devisData.montantTTC !== undefined ? devisData.montantTTC : devisData.ttc;
  const ttc = (savedTtc !== undefined && savedTtc !== null && savedTtc !== '' && !isNaN(savedTtc))
    ? parseFloat(savedTtc)
    : (montantHT + tva);

  return {
    reference: devisData.numero,
    objet: devisData.objet || `Devis ${devisData.type || ''}`,
    type: devisData.type,
    notes: devisData.notes || '',
    statut: devisData.statut || 'BROUILLON',
      signature_client: devisData.signature_client || null,
      date_signature: devisData.date_signature || null,
    client: {
        nom: client.nom || client.entreprise || devisData.clientNom || '',
        interlocuteur: devisData.demandePar || client.contactNom || client.interlocuteur || '',
        adresse: client.adresse || '',
        telephone: client.telephone || client.contactTelephone || '',
        email: client.email || client.contactEmail || '',
        raisonSociale: client.raisonSociale || '',
        secteur: client.secteur || '',
        ville: client.ville || '',
        pays: client.pays || 'Côte d\'Ivoire',
        conditionsPaiement: client.conditionsPaiement || ''
      },
    infos: {
      date: devisData.date,
      validite: '30 jours',
      etabliPar: utilisateur.nom || utilisateur.prenomNom || 'SIKA INDUSTRIE',
      tel: utilisateur.telephone || '(225) 07 97 25 25 26'
    },
    lignes,
    montantBrut,
    remise,
    montantHT,
    tva,
    ttc,
    afficherSignature: devisData.afficherSignature !== false,
    signatureActive: devisData.signatureActive !== false
  };
}

/**
 * Ouvre et imprime un devis HTML via une nouvelle fenêtre — fiable dans tous les navigateurs.
 * L'aperçu écran, l'impression et l'export PDF utilisent les mêmes feuilles A4 paginées.
 */
export function printDevisHTML(data) {
  const baseUrl = window.location.origin;
  const html = generateDevisHTML(data, baseUrl);

  // Exposer l'export PDF direct (multi-pages) sur window pour la fenêtre d'aperçu
  window.__sikaExportDevisPDF = async (targetDoc, filePrefix = 'DEVIS') => {
    try {
      const view = targetDoc.defaultView;
      if (view && typeof view.sikaPaginate === 'function') view.sikaPaginate();

      const sheets = targetDoc.querySelectorAll('.sika-sheet');
      if (!sheets.length) return;

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      for (let i = 0; i < sheets.length; i++) {
        const canvas = await html2canvas(sheets[i], {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        if (i > 0) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
      }
      pdf.save(`DEVIS_${filePrefix}.pdf`);
    } catch (err) {
      console.error('Erreur export PDF:', err);
      targetDoc.defaultView?.print();
    }
  };

  // Ouvrir dans une nouvelle fenêtre vide pour éviter d'afficher un lien blob:
  const win = window.open('', '_blank');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
  } else {
    // Fallback si popup bloqué : iframe temporaire
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;border:none;visibility:hidden;z-index:-9999;';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (err) {
        console.error("Erreur lors de l'impression :", err);
      }
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 3000);
    }, 1000);
  }
}

export default {
  generateDevisHTML,
  prepareDevisData,
  printDevisHTML
};
