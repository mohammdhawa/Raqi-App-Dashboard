import { Link } from 'react-router-dom'
import { Search, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Avatar } from './sunaa'
import { toneFor } from './sunaaMeta'

/**
 * Page-level SUNAA pieces: the page header, the filter row above a table,
 * the table card with its tabs and footer, and the cells most tables share.
 * Styling lives in index.css (`.sn-*`).
 */

export function Page({ children, width = 1360 }) {
  return (
    <div className="px-4 py-6 sm:px-7" style={{ maxWidth: width, margin: '0 auto', paddingBottom: 48 }}>
      {children}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, aside }) {
  return (
    <div className="sn-intro">
      <div style={{ minWidth: 0 }}>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {(actions || aside) && <div className="sn-intro-actions">{aside}{actions}</div>}
    </div>
  )
}

export function Toolbar({ children }) {
  return <div className="sn-toolbar">{children}</div>
}

export function SearchField({ value, onChange, placeholder, label, width = 260 }) {
  return (
    <label className="sn-search" style={{ minWidth: width }}>
      <Search size={15} strokeWidth={1.8} aria-hidden="true" />
      <input
        type="search" value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} aria-label={label ?? placeholder} maxLength={255}
      />
    </label>
  )
}

/** A native <select> dressed as the design's filter pill. */
export function FilterSelect({ value, onChange, label, children, minWidth = 140 }) {
  return (
    <span className={`sn-filter ${value ? 'is-set' : ''}`} style={{ minWidth }}>
      <select value={value} onChange={e => onChange(e.target.value)} aria-label={label}>
        {children}
      </select>
      <ChevronDown size={15} aria-hidden="true" />
    </span>
  )
}

export function Tabs({ items, value, onChange, label }) {
  return (
    <div className="sn-tabs" role="tablist" aria-label={label}>
      {items.map(item => (
        <button
          key={item.value} type="button" role="tab"
          aria-selected={value === item.value}
          disabled={item.disabled} title={item.title}
          onClick={() => onChange(item.value)}
        >
          {item.icon && <item.icon size={14} aria-hidden="true" />}
          {item.label}
          {item.count != null && <span className="sn-tab-count">{item.count}</span>}
        </button>
      ))}
    </div>
  )
}

/** The card around a table: a header row (title, tabs), the table, a footer. */
export function TableCard({ title, subtitle, action, banner, children, footer }) {
  return (
    <section className="sn-card">
      {(title || action) && (
        <div className="sn-cardtop">
          <div className="sn-cardhead">
            <div style={{ minWidth: 0 }}>
              {title && <h2>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            {action}
          </div>
        </div>
      )}
      {banner}
      <div style={{ overflowX: 'auto' }}>{children}</div>
      {footer}
    </section>
  )
}

function pageWindow(page, last) {
  const pages = new Set([1, last, page - 1, page, page + 1])
  const list = [...pages].filter(p => p >= 1 && p <= last).sort((a, b) => a - b)
  const out = []
  list.forEach((p, i) => {
    if (i > 0 && p - list[i - 1] > 1) out.push(`gap-${p}`)
    out.push(p)
  })
  return out
}

export function Pagination({ page, lastPage, onChange }) {
  if (!lastPage || lastPage <= 1) {
    return <span className="sn-pg is-on" aria-current="page">{(1).toLocaleString('ar-EG')}</span>
  }
  return (
    <nav className="sn-pager" aria-label="الصفحات">
      <button type="button" className="sn-pg" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="الصفحة السابقة">
        <ChevronRight size={15} />
      </button>
      {pageWindow(page, lastPage).map(p => (typeof p === 'string'
        ? <span key={p} className="sn-pg-gap">…</span>
        : (
          <button
            key={p} type="button" className={`sn-pg ${p === page ? 'is-on' : ''}`}
            aria-current={p === page ? 'page' : undefined} onClick={() => onChange(p)}
          >
            {p.toLocaleString('ar-EG')}
          </button>
        )))}
      <button type="button" className="sn-pg" disabled={page >= lastPage} onClick={() => onChange(page + 1)} aria-label="الصفحة التالية">
        <ChevronLeft size={15} />
      </button>
    </nav>
  )
}

/** "Showing N of M" on the right, the pager on the left. */
export function TableFoot({ shown, total, page, lastPage, onPage }) {
  const n = (shown ?? 0).toLocaleString('ar-EG')
  return (
    <div className="sn-tablefoot">
      <span>
        {total != null && total !== shown
          ? `عرض ${n} من ${total.toLocaleString('ar-EG')}`
          : `عرض ${n} ${shown === 1 ? 'سجل' : 'سجلات'}`}
      </span>
      <Pagination page={page} lastPage={lastPage} onChange={onPage} />
    </div>
  )
}

export function EmptyState({ icon: Icon, title, hint, children }) {
  return (
    <div className="sn-empty">
      {Icon && <Icon size={30} strokeWidth={1.6} aria-hidden="true" />}
      <p>{title}</p>
      {hint && <small>{hint}</small>}
      {children}
    </div>
  )
}

export function TitleCell({ title, sub, to, latinSub = true }) {
  return (
    <div className="sn-titlecell">
      <b>
        {to
          ? <Link to={to} className="sn-rowlink" onClick={e => e.stopPropagation()}>{title || '—'}</Link>
          : (title || '—')}
      </b>
      {sub && <small className={latinSub ? 'num' : undefined} style={latinSub ? { textAlign: 'right' } : undefined}>{sub}</small>}
    </div>
  )
}

export function PersonCell({ name, sub, badge }) {
  if (!name) return <span style={{ color: 'var(--c-text-3)' }}>—</span>
  return (
    <div className="sn-person">
      <Avatar name={name} tone={toneFor(name)} />
      <div className="sn-titlecell">
        {badge ? <b className="sn-namebadge">{name}{badge}</b> : <b>{name}</b>}
        {sub && <small>{sub}</small>}
      </div>
    </div>
  )
}

export function SkeletonRows({ cols, rows = 5 }) {
  return Array.from({ length: rows }, (_, r) => (
    <tr key={r}>
      {Array.from({ length: cols }, (_, c) => (
        <td key={c}>
          <span className="sn-skel" style={{ height: c === 0 ? 30 : 14, width: c === 0 ? '70%' : '60%', animationDelay: `${c * 0.08}s` }} />
        </td>
      ))}
    </tr>
  ))
}

/** Small square icon button for row actions. */
export function IconButton({ children, label, onClick, tone, disabled }) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}
      className={`sn-iconbtn ${tone === 'danger' ? 'is-danger' : ''}`}
    >
      {children}
    </button>
  )
}
