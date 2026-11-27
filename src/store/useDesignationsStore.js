import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Suggestions initiales riches orientées industrie / tuyauterie / soudure / chaudronnerie / charpente / calorifuge
const SUGGESTIONS_INITIALES = [
  // Calorifuge & Isolation
  'CONDUITE HUILE ROUGE',
  'CONDUITE VAPEUR ET HUILE ROUGE',
  'CONDUITE VAPEUR',
  'ROBINETTERIE',
  'ACCESSOIRES',
  'BRIDE',
  'COUDE',
  'MANCHON',
  'TEE',
  'VANNE',
  'ISOLATION LAINE DE ROCHE EP 50MM',
  'ISOLATION LAINE DE ROCHE EP 100MM',
  'MATELAS ISOLANT THERMIQUE DEMONTABLE',
  'REVETEMENT TOLE ALUMINIUM ISOBAR',
  'REVETEMENT TOLE INOX',
  'MANCHON COUDE CALORIFUGE',

  // Chaudronnerie & Tôlerie
  'TOLE NOIRE E24 EP 2MM',
  'TOLE NOIRE E24 EP 3MM',
  'TOLE NOIRE E24 EP 4MM',
  'TOLE NOIRE E24 EP 5MM',
  'TOLE NOIRE E24 EP 6MM',
  'TOLE NOIRE E24 EP 8MM',
  'TOLE NOIRE E24 EP 10MM',
  'TOLE INOX 304L EP 2MM',
  'TOLE INOX 316L EP 3MM',
  'VIROLE ROULEE ET SOUDEE',
  'FOND BOMBE GRC',
  'FOND BOMBE PRC',
  'CHASSIS METALLIQUE SOUDE',
  'TREMIE D ALIMENTATION EN TOLE',
  'PIQUAGE CYLINDRIQUE AVEC BRIDE',
  'TROU D HOMME DN500 AVEC BRIDE ET JOINT',

  // Tuyauterie
  'TUBE ACIER SANS SOUDURE SCH40 1/2"',
  'TUBE ACIER SANS SOUDURE SCH40 3/4"',
  'TUBE ACIER SANS SOUDURE SCH40 1"',
  'TUBE ACIER SANS SOUDURE SCH40 1"1/2',
  'TUBE ACIER SANS SOUDURE SCH40 2"',
  'TUBE ACIER SANS SOUDURE SCH40 2"1/2',
  'TUBE ACIER SANS SOUDURE SCH40 3"',
  'TUBE ACIER SANS SOUDURE SCH40 4"',
  'TUBE ACIER SANS SOUDURE SCH40 6"',
  'TUBE ACIER SANS SOUDURE SCH40 8"',
  'COUDE 90 DEGRES 3D SCH40',
  'COUDE 45 DEGRES 3D SCH40',
  'TEE EGAL SCH40',
  'REDUCTION CONCENTRIQUE SCH40',
  'BRIDE A COLLERETTE WN PN16',
  'BRIDE PLATE A SOUDER PN16',
  'BRIDE PLEINE PN16',
  'VANNE PAPILLON WAFER DN50',
  'VANNE PAPILLON WAFER DN80',
  'VANNE PAPILLON WAFER DN100',
  'VANNE A PASSAGE DIRECT DN50',
  'CLAPET ANTI-RETOUR A BATTANT',
  'JOINT SPIROMETALLIQUE GRAPHITE',
  'BOULONNERIE CLASSE 8.8 GALVANISEE',

  // Soudure & Assemblage
  'SOUDURE TIG TUBE ACIER',
  'SOUDURE TIG ACIER INOXYDABLE',
  'SOUDURE ARC ELECTRODE ENROBEE',
  'SOUDURE SEMI-AUTOMATIQUE MIG/MAG',
  'RECHARGEMENT DUR ANTI-USURE',
  'MEULAGE ET FINITION DES CORDONS',
  'CONTROLE NON DESTRUCTIF PAR RESSUAGE',
  'EPREUVE HYDRAULIQUE ET TEST D ETANCHEITE',

  // Charpente & Métallerie
  'PROFIL IPE 100',
  'PROFIL IPE 140',
  'PROFIL IPE 160',
  'PROFIL IPE 180',
  'PROFIL IPE 200',
  'PROFIL IPE 220',
  'PROFIL IPE 240',
  'PROFIL UPN 80',
  'PROFIL UPN 100',
  'PROFIL UPN 120',
  'PROFIL UPN 140',
  'PROFIL HEA 100',
  'PROFIL HEA 140',
  'PROFIL HEB 160',
  'CORNIERE EGALE 50x50x5',
  'CORNIERE EGALE 60x60x6',
  'CORNIERE EGALE 80x80x8',
  'PLATINE D ANCRAGE AVEC TIGES',
  'GOUSSET D ASSEMBLAGE EN TOLE',
  'PANNE EN Z GALVANISEE',

  // Pliage & Réservoirs
  'PLIAGE TOLE FORME U',
  'PLIAGE TOLE FORME Z',
  'BAC DE RETENTION EN TOLE SOUDEE',
  'CUVE CYLINDRIQUE VERTICALE',
  'RESERVOIR SOUS PRESSION AVEC MANOMÈTRE',
  'PIED SUPPORT RESERVOIR EN PROFIL HEA'
];

export const useDesignationsStore = create()(
  persist(
    (set, get) => ({
      // Liste des désignations apprises par l'utilisateur (historique dynamique)
      designationsPersonnalisees: [],
      // Compteur d'utilisation pour trier les suggestions par popularité
      frequenceUtilisation: {},

      // Enregistre automatiquement toute désignation saisie
      apprendreDesignation: (terme) => {
        if (!terme || typeof terme !== 'string') return;
        const propre = terme.trim();
        if (propre.length < 2) return;

        const { designationsPersonnalisees, frequenceUtilisation } = get();
        const upper = propre.toUpperCase();

        const nouvelleFrequence = {
          ...frequenceUtilisation,
          [upper]: (frequenceUtilisation[upper] || 0) + 1
        };

        const existeDeja = designationsPersonnalisees.some(
          d => d.toUpperCase() === upper
        );

        if (!existeDeja) {
          set({
            designationsPersonnalisees: [propre, ...designationsPersonnalisees].slice(0, 500),
            frequenceUtilisation: nouvelleFrequence
          });
        } else {
          set({ frequenceUtilisation: nouvelleFrequence });
        }
      },

      // Synchronise et extrait automatiquement toutes les désignations depuis les devis existants
      synchroniserDepuisDevis: (devisList) => {
        if (!Array.isArray(devisList) || devisList.length === 0) return;
        const actuelles = new Set(get().designationsPersonnalisees.map(d => d.toUpperCase()));
        const aAjouter = [];

        devisList.forEach(devis => {
          if (Array.isArray(devis?.lignes)) {
            devis.lignes.forEach(ligne => {
              const des = (ligne.designation || ligne.description || '').trim();
              if (des.length >= 2 && !actuelles.has(des.toUpperCase())) {
                actuelles.add(des.toUpperCase());
                aAjouter.push(des);
              }
            });
          }
        });

        if (aAjouter.length > 0) {
          set((state) => ({
            designationsPersonnalisees: [...aAjouter, ...state.designationsPersonnalisees].slice(0, 800)
          }));
        }
      },

      // Renvoie les suggestions ordonnées selon la saisie
      obtenirSuggestions: (recherche = '', limite = 10) => {
        const { designationsPersonnalisees, frequenceUtilisation } = get();
        const query = (recherche || '').trim().toLowerCase();

        // Fusionner sans doublons (Personnalisées en priorité, puis Initiales)
        const tous = Array.from(new Set([
          ...designationsPersonnalisees,
          ...SUGGESTIONS_INITIALES
        ]));

        if (!query) {
          // Si aucune recherche, renvoyer les plus fréquentes / personnalisées
          return tous
            .sort((a, b) => {
              const freqA = frequenceUtilisation[a.toUpperCase()] || 0;
              const freqB = frequenceUtilisation[b.toUpperCase()] || 0;
              return freqB - freqA;
            })
            .slice(0, limite);
        }

        return tous
          .filter(d => d.toLowerCase().includes(query))
          .sort((a, b) => {
            const aStarts = a.toLowerCase().startsWith(query);
            const bStarts = b.toLowerCase().startsWith(query);
            if (aStarts && !bStarts) return -1;
            if (!aStarts && bStarts) return 1;
            const freqA = frequenceUtilisation[a.toUpperCase()] || 0;
            const freqB = frequenceUtilisation[b.toUpperCase()] || 0;
            return freqB - freqA;
          })
          .slice(0, limite);
      }
    }),
    {
      name: 'sika_designations_store'
    }
  )
);
