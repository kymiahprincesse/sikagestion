import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'

export default function Pagination({ 
  currentPage, 
  totalPages, 
  totalItems, 
  itemsPerPage, 
  onPageChange,
  onItemsPerPageChange 
}) {
  const startItem = (currentPage - 1) * itemsPerPage + 1
  const endItem = Math.min(currentPage * itemsPerPage, totalItems)

  const getPageNumbers = () => {
    const pages = []
    const maxPagesToShow = 5
    
    if (totalPages <= maxPagesToShow) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i)
      }
    } else {
      if (currentPage <= 3) {
        for (let i = 1; i <= 4; i++) pages.push(i)
        pages.push('...')
        pages.push(totalPages)
      } else if (currentPage >= totalPages - 2) {
        pages.push(1)
        pages.push('...')
        for (let i = totalPages - 3; i <= totalPages; i++) pages.push(i)
      } else {
        pages.push(1)
        pages.push('...')
        for (let i = currentPage - 1; i <= currentPage + 1; i++) pages.push(i)
        pages.push('...')
        pages.push(totalPages)
      }
    }
    
    return pages
  }

  if (totalPages <= 1) return null

  return (
    <div className="flex items-center justify-between px-6 py-4 border-t" style={{ borderColor: 'var(--color-border)', backgroundColor: 'white' }}>
      <div className="flex items-center gap-4">
        <span className="text-sm" style={{ color: 'var(--color-primary)' }}>
          Affichage {startItem} à {endItem} sur {totalItems} éléments
        </span>
        
        <select
          value={itemsPerPage}
          onChange={(e) => onItemsPerPageChange(Number(e.target.value))}
          className="px-3 py-1 border rounded-lg text-sm focus:ring-2 focus:ring-rouge focus:border-transparent"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <option value={10}>10 par page</option>
          <option value={25}>25 par page</option>
          <option value={50}>50 par page</option>
          <option value={100}>100 par page</option>
        </select>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          className="p-2 rounded-lg border border-slate-300 bg-white text-navy font-semibold shadow-xs hover:bg-slate-100 hover:border-bleu transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          title="Première page"
        >
          <ChevronsLeft size={18} />
        </button>

        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="p-2 rounded-lg border border-slate-300 bg-white text-navy font-semibold shadow-xs hover:bg-slate-100 hover:border-bleu transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          title="Page précédente"
        >
          <ChevronLeft size={18} />
        </button>

        <div className="flex items-center gap-1">
          {getPageNumbers().map((page, index) => (
            page === '...' ? (
              <span key={`ellipsis-${index}`} className="px-3 py-1 text-slate-400 font-bold">...</span>
            ) : (
              <button
                key={page}
                onClick={() => onPageChange(page)}
                className={`px-3.5 py-1.5 rounded-lg font-bold transition-all shadow-xs ${
                  currentPage === page
                    ? 'bg-rouge text-white border border-rouge shadow-sm'
                    : 'bg-white text-navy border border-slate-300 hover:bg-slate-100 hover:border-bleu'
                }`}
              >
                {page}
              </button>
            )
          ))}
        </div>

        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="p-2 rounded-lg border border-slate-300 bg-white text-navy font-semibold shadow-xs hover:bg-slate-100 hover:border-bleu transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          title="Page suivante"
        >
          <ChevronRight size={18} />
        </button>

        <button
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage === totalPages}
          className="p-2 rounded-lg border border-slate-300 bg-white text-navy font-semibold shadow-xs hover:bg-slate-100 hover:border-bleu transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          title="Dernière page"
        >
          <ChevronsRight size={18} />
        </button>
      </div>
    </div>
  )
}
