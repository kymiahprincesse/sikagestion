import React from 'react'

export default function BrouillonAlerte({ visible, onReset, type = 'devis' }) {
  if (!visible) return null

  return (
    <div className="mb-4 p-3 bg-amber-50 border border-amber-300 rounded-lg flex items-center justify-between text-amber-900 shadow-sm animate-fadeIn">
      <div className="flex items-center gap-2">
        <span className="text-lg">💾</span>
        <div>
          <span className="font-semibold text-sm">Brouillon restauré automatiquement :</span>
          <span className="text-xs ml-1 text-amber-800">Votre saisie précédente a été récupérée pour ne rien perdre.</span>
        </div>
      </div>
      <button
        type="button"
        onClick={onReset}
        className="px-2.5 py-1 text-xs font-medium text-amber-800 hover:text-red-700 bg-white hover:bg-red-50 border border-amber-200 rounded transition-colors shadow-2xs"
        title="Effacer ce brouillon et repartir d'un formulaire vierge"
      >
        ✕ Recommencer à zéro
      </button>
    </div>
  )
}
