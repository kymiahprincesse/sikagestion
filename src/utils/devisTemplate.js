// ═══════════════════════════════════════════════════════════════
// SIKA INDUSTRIE — TEMPLATE HTML UNIFIÉ POUR TOUS LES DEVIS
// ═══════════════════════════════════════════════════════════════
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { useClientsStore } from '../store/useClientsStore';
import { useAuthStore } from '../store/useAuthStore';
import { useParametresStore } from '../store/useParametresStore';
import { useUtilisateursStore } from '../store/useUtilisateursStore';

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
      const existingUser = usersList.find(u => 
        (u.nom && u.nom.toLowerCase() === infos.etabliPar.toLowerCase()) ||
        (u.login && u.login.toLowerCase() === infos.etabliPar.toLowerCase()) ||
        (u.prenomNom && u.prenomNom.toLowerCase() === infos.etabliPar.toLowerCase())
      );
      if (existingUser && existingUser.telephone) {
        // L'utilisateur existe et a un numéro, on force son numéro de téléphone
        infos.tel = existingUser.telephone;
      } else if (user && user.telephone && (user.nom === infos.etabliPar || user.prenomNom === infos.etabliPar)) {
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

    /* ── Page A4 ── */
    @page {
      size: A4 portrait;
      margin: 0;
    }

    /* ── Conteneur ── */
    .page {
      width: 100%;
      max-width: 190mm;
      margin: 0 auto;
      background: #fff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    /* ── Conteneur du contenu (mis à l'échelle pour tenir sur 1 page) ── */
    .print-scale {
      width: 100%;
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
    }

    /* ── Aperçu écran : feuille blanche sur fond gris ── */
    @media screen {
      html, body { background: #555; min-height: 100vh; padding: 20px 0; }
      .page {
        background: #fff;
        box-shadow: 0 4px 25px rgba(0,0,0,0.3);
        padding: 8mm 10mm 6mm 10mm;
        margin: 0 auto;
        min-height: 282mm;
        max-width: 205mm;
      }
      .no-print-bar {
        position: sticky;
        top: 0;
        z-index: 999;
        background: #1A3A8F;
        color: white;
        padding: 8px 18px;
        display: flex;
        align-items: center;
        gap: 16px;
        margin-bottom: 12px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.3);
      }
    }

    /* ── Impression : en-tête fixe en haut et pied de page fixe en bas de chaque feuille A4 ── */
    @media print {
      @page {
        size: A4 portrait;
        margin: 0;
      }
      html, body {
        background: #fff !important;
        padding: 0 !important;
        margin: 0 !important;
        width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
      }
      .page {
        display: block !important;
        box-shadow: none !important;
        /* Réserve la place de l'en-tête (haut) et du pied de page (bas) */
        padding: 55mm 10mm 29mm 10mm !important;
        margin: 0 !important;
        width: 100% !important;
        max-width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
      .print-scale {
        display: block !important;
        flex: none !important;
        width: 100% !important;
      }
      .signature-wrap {
        margin-top: 0 !important;
      }
      /* En-tête figé en haut de chaque page */
      .header-img {
        position: fixed !important;
        top: 6mm !important;
        left: 10mm !important;
        width: 190mm !important;
        max-width: 190mm !important;
        height: auto !important;
        margin: 0 !important;
        display: block !important;
        z-index: 100 !important;
      }
      /* Pied de page figé en bas de chaque page */
      .footer-img {
        position: fixed !important;
        bottom: 6mm !important;
        left: 10mm !important;
        width: 190mm !important;
        max-width: 190mm !important;
        height: auto !important;
        margin: 0 !important;
        display: block !important;
        z-index: 100 !important;
      }
      .no-print-bar { display: none !important; }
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

    /* ── Sauts de page stricts évités ── */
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

    /* ── Numéros de page ── */
    .page-number::after { content: counter(page); }
    .page-number-total::after { content: counter(pages); }

    /* ── Pied de page (Écran & Impression) ── */
    .page-footer {
      width: 100%;
      margin-top: auto;
    }
    
    .footer-img {
      width: 100%;
      display: block;
      margin: 0 auto;
    }

    /* ── Image entête ── */
    .header-img {
      width: 100%;
      display: block;
      margin: 0 auto 5px auto;
    }
  </style>
</head>
<body>

  <!-- ══ BARRE BOUTON (écran seulement) ══ -->
  <div class="no-print-bar">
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

  <script>
    function fitSinglePageA4() {
      var page = document.querySelector('.page');
      var scale = document.querySelector('.print-scale');
      var header = document.querySelector('.header-img');
      var footer = document.querySelector('.footer-img');
      var sigImg = document.querySelector('#sika-signature-block img');
      if (!page || !scale) return;
      scale.style.zoom = '1';
      if (sigImg) sigImg.style.height = '185px';
      var headerH = header ? header.getBoundingClientRect().height : 0;
      var footerH = footer ? footer.getBoundingClientRect().height : 0;
      /* Hauteur utile A4 (297 mm) moins l'en-tête, le pied de page et les marges */
      var maxA4Px = 1040;
      var avail = Math.max(300, maxA4Px - headerH - footerH - 40);
      var h = scale.scrollHeight;
      if (h > avail && sigImg) {
        sigImg.style.height = '115px';
        h = scale.scrollHeight;
      }
      if (h > avail) {
        var ratio = Math.max(0.4, (avail - 6) / h);
        scale.style.zoom = ratio.toFixed(3);
      }
    }
    window.addEventListener('beforeprint', fitSinglePageA4);
    function imprimerDevis() {
      fitSinglePageA4();
      window.print();
    }
    function enregistrerPDF() {
      var btn = document.getElementById('btn-save-pdf');
      if (window.opener && typeof window.opener.__sikaExportDevisPDF === 'function') {
        if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Génération PDF...'; }
        fitSinglePageA4();
        window.opener.__sikaExportDevisPDF(document, '${(reference || 'DEVIS').replace(/[^a-zA-Z0-9_-]/g, '_')}')
          .finally(function() {
            if (btn) { btn.disabled = false; btn.innerHTML = '&#128196; Enregistrer en PDF (Email)'; }
          });
      } else {
        imprimerDevis();
      }
    }
    function toggleSignaturePrint() {
      var sig = document.getElementById('sika-signature-block');
      var btn = document.getElementById('btn-toggle-sig');
      if (!sig) return;
      if (sig.style.display === 'none' || sig.style.display === '') {
        sig.style.display = 'block';
        if (btn) {
          btn.innerHTML = '✍️ Signature : Activée';
          btn.style.background = '#008080';
        }
      } else {
        sig.style.display = 'none';
        if (btn) {
          btn.innerHTML = '✍️ Signature : Désactivée';
          btn.style.background = '#6c757d';
        }
      }
      fitSinglePageA4();
    }
  </script>

${draftWatermark}

<div class="page">
  <!-- ══ ENTÊTE IMAGE SIKA : fixé en haut à l'impression ══ -->
  <img class="header-img" src="${baseUrl}/entete-sika.png" alt="SIKA INDUSTRIE" onerror="this.style.display='none'"/>

  <div class="print-scale">
  <div class="content-flow">
    <!-- ══ BANDEAU DEVIS COMPACT ══ -->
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

    <!-- ══ BLOCS CLIENT + INFOS COMPACTS ══ -->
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

    <!-- ══ OBJET COMPACT ══ -->
    <div style="margin-bottom: 5px; border-left: 3.5px solid #1A3A8F; background: #f0f4ff; padding: 2.5px 8px;">
      <span style="font-size: 7.5pt; font-weight: bold; color: #1A3A8F; text-transform: uppercase; margin-right: 6px;">Objet :</span>
      <span style="font-size: 8pt; color: #222; font-weight: bold;">${objet || 'Prestations industrielles et métallurgiques'}</span>
    </div>

    <!-- ══ SPÉCIFICATIONS TECHNIQUES ══ -->
    ${specsHTML}

    <!-- ══ TABLEAU DES PRESTATIONS ══ -->
    <table width="100%" style="border: 1px solid #1A3A8F; margin-bottom: 0;">
      <thead>
        ${tableHeaderHTML}
      </thead>
      <tbody>${lignesHTML}</tbody>
    </table>

    <!-- ══ RÉCAPITULATIF FINANCIER COMPACT ══ -->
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

    <!-- ══ NOTES / OBSERVATIONS ══ -->
    ${notes ? `
    <table width="100%" style="margin-bottom: 5px; border: 1px solid #cbd5e1; background: #fafafa; table-layout: fixed;">
      <tr><td style="padding: 2px 6px; font-size: 7pt; font-weight: bold; color: #1A3A8F; text-transform: uppercase; border-bottom: 1px solid #cbd5e1;">Notes / Observations</td></tr>
      <tr><td style="padding: 2.5px 6px; font-size: 7.5pt; color: #333; line-height: 1.3; white-space: pre-wrap; word-break: break-word;">${notes}</td></tr>
    </table>` : ''}
  </div>

  <!-- ══ BLOC BAS : SIGNATURE ══ -->
  <div class="signature-wrap" style="margin-top: auto; padding-top: 4px;">
    <!-- ══ SIGNATURE DIRECTION AGRANDIE ET BIEN VISIBLE ══ -->
    <div id="sika-signature-block" style="text-align: right; padding-right: 35px; margin-bottom: 4px; display: ${montrerSignature ? 'block' : 'none'};">
      <img src="${baseUrl}/signature.jpg" alt="Signature SIKA INDUSTRIE" style="height: 185px; max-height: 195px; width: auto; object-fit: contain; display: inline-block;" onerror="this.style.display='none'"/>
    </div>
  </div>
  </div>

  <!-- ══ PIED DE PAGE SIKA : fixé en bas à l'impression ══ -->
  <img class="footer-img" src="${baseUrl}/pied-sika.png" alt="SIKA INDUSTRIE" onerror="this.style.display='none'"/>

</div>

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
 * Ouvre et imprime un devis HTML via blob URL — fiable dans tous les navigateurs
 * Pas de problème de popup, pas de chemin relatif cassé
 */
export function printDevisHTML(data) {
  const baseUrl = window.location.origin;
  const html = generateDevisHTML(data, baseUrl);

  // Exposer l'export PDF direct sur window pour la fenêtre d'aperçu
  window.__sikaExportDevisPDF = async (targetDoc, filePrefix = 'DEVIS') => {
    try {
      const pageEl = targetDoc.querySelector('.page');
      if (!pageEl) return;
      const canvas = await html2canvas(pageEl, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const margin = 6;
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      let renderW = maxW;
      let renderH = (canvas.height * renderW) / canvas.width;
      if (renderH > maxH) {
        renderH = maxH;
        renderW = (canvas.width * renderH) / canvas.height;
      }
      const x = (pageW - renderW) / 2;
      pdf.addImage(imgData, 'JPEG', x, margin, renderW, renderH);
      pdf.save(`DEVIS_${filePrefix}.pdf`);
    } catch (err) {
      console.error('Erreur export PDF:', err);
      targetDoc.defaultView?.print();
    }
  };
  
  // Ouvrir dans une nouvelle fenêtre vide (sans URL blob) pour éviter d'afficher le lien blob:https://...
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
