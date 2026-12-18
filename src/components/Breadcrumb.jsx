import { Link } from 'react-router-dom'

export default function Breadcrumb({ items }) {
  return (
    <nav className="bg-surface px-[var(--gutter)] py-2 border border-border rounded-t-[var(--radius-ui)] border-b-0">
      <ol className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
        {items.map((item, index) => (
          <li key={index} className="flex items-center gap-2">
            {index > 0 && <span className="text-rouge font-bold">›</span>}
            {item.path ? (
              <Link to={item.path} className="text-bleu hover:text-rouge transition-colors">
                {item.label}
              </Link>
            ) : (
              <span className="text-navy font-bold">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
