// Import des devis 1063, 1067, 1068, 1070, 1071 (dossier Bureau/DEVIS000) dans Supabase.
// Usage : VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/import-devis-1063-1071.mjs
// Le script est idempotent : un devis déjà présent (même numéro) est ignoré.
import { randomUUID } from 'node:crypto';

const URL_BASE = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_ANON_KEY;
if (!URL_BASE || !KEY) {
  console.error('Variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY requises.');
  process.exit(1);
}

async function api(path, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: KEY,
    Authorization: `Bearer ${KEY}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const CLIENTS = [
  { nom: 'SOLIBRA' },
  {
    nom: 'MILLENIUM INDUSTRIE',
    pays: "Côte d'Ivoire",
    ville: 'Zone Industrielle de Bonoua',
    contact_nom: 'M. DERCY',
    type: 'Entreprise',
    is_actif: true,
    conditions_paiement: 30,
  },
  { nom: 'C2CI' },
  { nom: 'SDTM CI' },
];

const DEVIS = [
  {
    seq: 1063,
    client: 'MILLENIUM INDUSTRIE',
    contact: 'M. DERCY',
    site: 'Zone Industrielle de Bonoua',
    date: '2026-12-21',
    etabliPar: 'Mme KOUASSI (07 13 13 43 45)',
    type: 'TUYAUTERIE',
    objet: "FOURNITURE DE TOLE GALVA DE 2MM - FABRICATION ET POSE DE GAINE D'EVACUATION D'AIR CHAUD DE 13M DE LONG ET DE DIAMETRE 650MM",
    notes: "Site d'intervention : Zone Industrielle de Bonoua | Interlocuteur : M. DERCY | Établi par : Mme KOUASSI (07 13 13 43 45) | Validité : 30 jours | Paiement : 50% au démarrage, 50% à la réception | Planning : atelier 7 jrs, montage 4 jrs, nettoyage/réception 1 jr",
    lignes: [
      { description: "FOURNITURE DE TOLE GALVA DE 2MM - FABRICATION ET POSE DE GAINE D'EVACUATION D'AIR CHAUD DE 13M DE LONG ET DE DIAMETRE 650MM", quantite: 1, prix_unitaire: 1596000, montant_total: 1596000 },
      { description: "MISE A DISPOSITION D'UN (01) SUPERVISEUR IRATA 3 ET DE DEUX (02) TECHNICIENS IRATA 1 + LEURS EQUIPEMENTS (4 jours)", quantite: 4, prix_unitaire: 345000, montant_total: 1380000 },
    ],
    montant_ht: 2976000, tva: 535680, montant_ttc: 3511680,
  },
  {
    seq: 1067,
    client: 'C2CI',
    contact: 'M. Serge',
    site: 'ZI de Yopougon',
    date: '2026-12-22',
    etabliPar: 'Mme Kouassi (07 13 13 43 45)',
    type: 'RESERVOIR',
    objet: "FOURNITURE-FABRICATION ET POSE D'UNE CUVE DE 150L",
    notes: "Site d'intervention : ZI de Yopougon | Interlocuteur : M. Serge | Établi par : Mme Kouassi (07 13 13 43 45) | Validité : 30 jours | Cuve sur plateau",
    lignes: [
      { description: "FOURNITURE-FABRICATION ET POSE D'UNE CUVE DE 150L SUR UN PLATEAU", quantite: 1, prix_unitaire: 948000, montant_total: 948000 },
    ],
    montant_ht: 948000, tva: 170640, montant_ttc: 1118640,
  },
  {
    seq: 1068,
    client: 'C2CI',
    contact: 'M. Serge',
    site: 'ZI de Yopougon',
    date: '2026-12-22',
    etabliPar: 'Mme Kouassi (07 13 13 43 45)',
    type: 'RESERVOIR',
    objet: "FOURNITURE-FABRICATION ET POSE D'UNE CUVE DE 100L",
    notes: "Site d'intervention : ZI de Yopougon | Interlocuteur : M. Serge | Établi par : Mme Kouassi (07 13 13 43 45) | Validité : 30 jours | Cuve sur plateau | TVA corrigée à 149 040 (le PDF indique 149 000 par erreur d'arrondi)",
    lignes: [
      { description: "FOURNITURE-FABRICATION ET POSE D'UNE CUVE DE 100L SUR UN PLATEAU", quantite: 1, prix_unitaire: 828000, montant_total: 828000 },
    ],
    montant_ht: 828000, tva: 149040, montant_ttc: 977040,
  },
  {
    seq: 1070,
    client: 'SOLIBRA',
    contact: 'M. ABOYA',
    site: 'Treichville',
    date: '2026-12-29',
    etabliPar: 'Mme KOUASSI (07 13 13 43 45)',
    type: 'CHAUDRONNERIE',
    objet: 'MISE A DISPOSITION DE TECHNICIENS POUR LA FABRICATION ET POSE DE GARDE CORPS',
    notes: "Site d'intervention : Treichville | Interlocuteur : M. ABOYA | Établi par : Mme KOUASSI (07 13 13 43 45) | Validité : 30 jours | Durée : 5 jours",
    lignes: [
      { description: '1 CHAUDRONNIER — 5 jours', quantite: 5, prix_unitaire: 38400, montant_total: 192000 },
      { description: '2 SOUDEURS — 5 jours', quantite: 5, prix_unitaire: 38400, montant_total: 192000 },
      { description: '2 AIDES — 5 jours', quantite: 5, prix_unitaire: 10000, montant_total: 50000 },
      { description: '1 HSE — 5 jours', quantite: 5, prix_unitaire: 12000, montant_total: 60000 },
    ],
    montant_ht: 494000, tva: 88920, montant_ttc: 582920,
  },
  {
    seq: 1071,
    client: 'SDTM CI',
    contact: 'M. WALID',
    site: 'Zone Ind de Bonoua',
    date: '2026-12-29',
    etabliPar: 'Mme KOUASSI (07 13 13 43 45)',
    type: 'TUYAUTERIE',
    objet: "FOURNITURE-FABRICATION ET POSE DE GAINE D'EVACUATION D'AIR CHAUD",
    notes: "Site d'intervention : Zone Ind de Bonoua | Interlocuteur : M. WALID | Établi par : Mme KOUASSI (07 13 13 43 45) | Validité : 30 jours | Matériel : extracteur mono, panneaux sandwich, tôle alu de 7/10",
    lignes: [
      { description: 'FOURNITURE DE MATERIEL (extracteur mono, panneaux sandwich, tôle alu de 7/10)', quantite: 1, prix_unitaire: 340000, montant_total: 340000 },
      { description: "MAIN D'OEUVRE", quantite: 1, prix_unitaire: 150000, montant_total: 150000 },
    ],
    montant_ht: 490000, tva: 88200, montant_ttc: 578200,
  },
];

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  // 1. Clients présents ou créés
  const clientIds = {};
  for (const c of CLIENTS) {
    const found = await api(`clients?select=id,nom&nom=ilike.${encodeURIComponent(c.nom)}`);
    const exact = (found || []).find((r) => r.nom.toLowerCase() === c.nom.toLowerCase());
    if (exact) {
      clientIds[c.nom] = exact.id;
      console.log(`CLIENT OK      ${c.nom} (${exact.id})`);
    } else {
      const toInsert = { id: randomUUID(), ...c };
      const inserted = await api('clients', { method: 'POST', body: toInsert, prefer: 'return=representation' });
      clientIds[c.nom] = inserted[0].id;
      console.log(`CLIENT CREE    ${c.nom} (${inserted[0].id})`);
    }
  }

  // 2. Devis + lignes
  for (const d of DEVIS) {
    const numero = `N°${d.seq}/SIKA/2026`;
    const existing = await api(`devis?select=id,numero,reference&or=(numero.eq.${encodeURIComponent(numero)},reference.eq.${encodeURIComponent(numero)})`);
    if (existing && existing.length > 0) {
      console.log(`DEVIS EXISTE   ${numero} (${existing[0].id}) — ignoré`);
      continue;
    }

    const sommeLignes = d.lignes.reduce((s, l) => s + l.montant_total, 0);
    if (sommeLignes !== d.montant_ht) {
      throw new Error(`Somme des lignes (${sommeLignes}) != HT (${d.montant_ht}) pour ${numero}`);
    }
    if (Math.round(d.montant_ht * 0.18) !== d.tva || d.montant_ht + d.tva !== d.montant_ttc) {
      throw new Error(`Calcul TVA/TTC incohérent pour ${numero}`);
    }

    const devisId = randomUUID();
    const row = {
      id: devisId,
      reference: numero,
      numero,
      client_id: clientIds[d.client],
      client_nom: d.client,
      type: d.type,
      type_devis: d.type,
      objet: d.objet,
      montant_ht: d.montant_ht,
      tva: d.tva,
      montant_ttc: d.montant_ttc,
      montant_total: d.montant_ttc,
      statut: 'BROUILLON',
      date_devis: d.date,
      date_validite: addDays(d.date, 30),
      notes: d.notes,
    };
    await api('devis', { method: 'POST', body: row, prefer: 'return=representation' });

    const lignes = d.lignes.map((l) => ({
      id: randomUUID(),
      devis_id: devisId,
      description: l.description,
      quantite: l.quantite,
      prix_unitaire: l.prix_unitaire,
      montant_total: l.montant_total,
    }));
    await api('lignes_devis', { method: 'POST', body: lignes, prefer: 'return=representation' });
    console.log(`DEVIS CREE     ${numero} — ${d.client} — HT ${d.montant_ht} / TVA ${d.tva} / TTC ${d.montant_ttc} — ${lignes.length} ligne(s)`);
  }

  // 3. Contrôle final
  console.log('\n--- CONTRÔLE ---');
  for (const d of DEVIS) {
    const numero = `N°${d.seq}/SIKA/2026`;
    const rows = await api(`devis?select=id,numero,client_nom,montant_ht,tva,montant_ttc,statut&numero=eq.${encodeURIComponent(numero)}`);
    if (!rows || rows.length !== 1) { console.log(`ERREUR ${numero}: ${rows ? rows.length : 0} ligne(s)`); continue; }
    const dev = rows[0];
    const lignes = await api(`lignes_devis?select=quantite,prix_unitaire,montant_total&devis_id=eq.${dev.id}`);
    const totalLignes = lignes.reduce((s, l) => s + Number(l.montant_total), 0);
    console.log(`${dev.numero} | ${dev.client_nom} | ${dev.statut} | HT ${dev.montant_ht} | TVA ${dev.tva} | TTC ${dev.montant_ttc} | ${lignes.length} ligne(s), total lignes ${totalLignes} ${totalLignes === Number(dev.montant_ht) ? 'OK' : 'INCOHERENT'}`);
  }
}

main().catch((err) => {
  console.error('ECHEC:', err.message);
  process.exit(1);
});
