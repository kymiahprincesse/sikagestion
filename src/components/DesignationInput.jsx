import React, { useState, useRef, useEffect } from 'react';
import { useDesignationsStore } from '../store/useDesignationsStore';
import { Sparkles, History, ChevronRight } from 'lucide-react';

export default function DesignationInput({
  value = '',
  onChange,
  placeholder = 'Désignation (ex: TUBE ACIER, BRIDE...)',
  className = '',
  disabled = false,
  autoFocus = false,
  name
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  const apprendreDesignation = useDesignationsStore(state => state.apprendreDesignation);
  const obtenirSuggestions = useDesignationsStore(state => state.obtenirSuggestions);
  const designationsPersonnalisees = useDesignationsStore(state => state.designationsPersonnalisees);

  const suggestions = obtenirSuggestions(value, 8);

  // Fermer le dropdown lors d'un clic extérieur
  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
        // Mémoriser la saisie actuelle quand on quitte le champ
        if (value && value.trim().length >= 2) {
          apprendreDesignation(value.trim());
        }
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [value, apprendreDesignation]);

  const handleSelect = (item) => {
    onChange && onChange(item);
    apprendreDesignation(item);
    setIsOpen(false);
    setSelectedIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === 'ArrowDown' && suggestions.length > 0) {
        setIsOpen(true);
        setSelectedIndex(0);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
        e.preventDefault();
        handleSelect(suggestions[selectedIndex]);
      } else {
        // Enregistrer la saisie courante
        if (value && value.trim().length >= 2) {
          apprendreDesignation(value.trim());
        }
        setIsOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setSelectedIndex(-1);
    }
  };

  const handleBlur = () => {
    // Petit timeout pour laisser le clic sur une suggestion s'exécuter
    setTimeout(() => {
      if (value && value.trim().length >= 2) {
        apprendreDesignation(value.trim());
      }
    }, 200);
  };

  // Helper pour mettre en valeur les lettres correspondantes
  const highlightMatch = (text, query) => {
    if (!query) return text;
    const index = text.toLowerCase().indexOf(query.toLowerCase());
    if (index === -1) return text;
    const before = text.substring(0, index);
    const match = text.substring(index, index + query.length);
    const after = text.substring(index + query.length);
    return (
      <span>
        {before}
        <strong className="font-extrabold text-rouge underline">{match}</strong>
        {after}
      </span>
    );
  };

  const isCustom = (text) => {
    return designationsPersonnalisees.some(d => d.toUpperCase() === text.toUpperCase());
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <input
        ref={inputRef}
        type="text"
        name={name}
        value={value || ''}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => {
          onChange && onChange(e.target.value);
          setIsOpen(true);
          setSelectedIndex(-1);
        }}
        onFocus={() => {
          if (suggestions.length > 0) setIsOpen(true);
        }}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={className || "w-full px-2 py-1.5 text-sm border border-argent rounded focus:outline-none focus:border-rouge bg-white text-navy font-medium transition-colors"}
        autoComplete="off"
      />

      {isOpen && suggestions.length > 0 && (
        <div className="absolute left-0 top-full mt-1 w-full min-w-[280px] max-w-[420px] bg-white border border-argent/80 rounded-lg shadow-xl z-50 overflow-hidden divide-y divide-gray-100 animate-in fade-in duration-100">
          <div className="px-2.5 py-1.5 bg-gray-50 flex items-center justify-between text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Suggestions intelligentes
            </span>
            <span className="text-[10px] text-gray-400">↑↓ Naviguer • Entrée</span>
          </div>

          <div className="max-h-56 overflow-y-auto">
            {suggestions.map((item, index) => {
              const custom = isCustom(item);
              const isSelected = index === selectedIndex;
              return (
                <div
                  key={`${item}-${index}`}
                  onMouseDown={(e) => {
                    e.preventDefault(); // Empêche le blur prématuré
                    handleSelect(item);
                  }}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`px-3 py-2 cursor-pointer flex items-center justify-between text-xs transition-colors ${
                    isSelected
                      ? 'bg-rouge/10 text-rouge font-semibold'
                      : 'text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    {custom ? (
                      <History className="w-3.5 h-3.5 text-bleu shrink-0" title="Déjà utilisé par vous" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" title="Standard SIKA" />
                    )}
                    <span className="truncate">
                      {highlightMatch(item, value)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    {custom && (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-blue-100 text-bleu">
                        Historique
                      </span>
                    )}
                    <ChevronRight className="w-3 h-3 text-gray-400 opacity-60" />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-2.5 py-1 bg-gray-50 text-[10px] text-gray-400 italic text-right">
            Chaque nouvelle saisie est automatiquement mémorisée
          </div>
        </div>
      )}
    </div>
  );
}
