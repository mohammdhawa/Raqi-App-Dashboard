// Shared controls for the attendance/leave listing pages: the Excel export
// button, sortable table headers, page-size picker, multi-select filters and
// boolean filter chips, in the SUNAA filter-pill style (see filters.jsx).
// Query-param helpers live in utils/attendanceQuery (this module only exports
// components — react-refresh).

import { useState, useEffect, useRef } from 'react'
import {
  Loader2, Download, ArrowUp, ArrowDown, ArrowUpDown,
  ChevronDown, Search, X,
} from 'lucide-react'
import { useToast } from '../ui/Toast'
import { downloadXlsx, readApiError } from '../../utils/attendanceQuery'

// "تصدير Excel" — re-issues the current view's exact request with format=xlsx.
// Exports render the complete filtered set (not one page) so they can take a
// few seconds; the button shows a spinner meanwhile. Errors (422 with Arabic
// messages) surface through the standard toast pattern.
export function ExportButton({ url, params, filename, disabled }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (busy || disabled) return
    setBusy(true)
    try {
      await downloadXlsx(url, params, filename)
    } catch (err) {
      toast.error(readApiError(err, 'تعذّر تصدير الملف، حاول مرة أخرى'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button" className="sn-outbtn" onClick={run} disabled={busy || disabled}
      title="تنزيل النتائج الحالية بنفس الفلاتر والترتيب كملف Excel"
    >
      {busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
      {busy ? 'جارٍ التصدير...' : 'تصدير التقرير'}
    </button>
  )
}

// Table header cell. With a `field`, it is clickable and cycles
// asc → desc → default (null = the endpoint's documented default order);
// without one it renders the plain header used across the dashboard. Only
// pass `field` for values in the endpoint's sort whitelist.
export function SortableTh({ label, field, sort, onSort, align = 'right', title }) {
  const active = Boolean(field) && sort?.field === field
  // Padding, size and colour come from `.sn-table th`.
  const baseStyle = {
    textAlign: align === 'right' ? 'start' : align === 'left' ? 'end' : align,
    color: active ? 'var(--c-active)' : undefined,
  }
  // `title` explains what a column counts — needed where the label alone could
  // be misread (e.g. balance days that are NOT part of the allocation).
  if (!field) {
    return (
      <th style={title ? { ...baseStyle, cursor: 'help' } : baseStyle} title={title}>
        {label}
      </th>
    )
  }

  const next = !active ? { field, dir: 'asc' } : sort.dir === 'asc' ? { field, dir: 'desc' } : null
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <th
      onClick={() => onSort(next)} title={title ?? 'ترتيب حسب هذا العمود'}
      style={{ ...baseStyle, cursor: 'pointer', userSelect: 'none' }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        {label}
        <Icon size={12} style={{ color: active ? 'var(--c-active)' : 'var(--c-text-3)', opacity: active ? 1 : 0.55, flexShrink: 0 }} />
      </span>
    </th>
  )
}

// Page-size picker (the API caps per_page at 100).
export function PerPageSelect({ value, onChange }) {
  return (
    <span className="sn-filter is-compact" title="عدد الصفوف في الصفحة">
      <select value={value} onChange={e => onChange(Number(e.target.value))} aria-label="عدد الصفوف في الصفحة">
        {[25, 50, 100].map(n => <option key={n} value={n}>{n} / صفحة</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  )
}

// Boolean filter chip — active sends the filter (1), inactive omits it.
export function ToggleChip({ label, active, onChange, icon: Icon, title }) {
  return (
    <button
      type="button" className="sn-chip" aria-pressed={active}
      onClick={() => onChange(!active)} title={title}
    >
      {Icon && <Icon size={13} />}
      {label}
    </button>
  )
}

// Checkbox-dropdown multi-select for department_ids / section_ids / user_ids.
// `values` is an array of string ids; options are { id, name, email? }.
export function MultiSelect({ icon: Icon, label, options, values, onChange, disabled, disabledTitle }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    // Reset the local search on every close path so the panel reopens clean.
    const close = () => { setOpen(false); setQuery('') }
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) close() }
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = id => {
    const key = String(id)
    onChange(values.includes(key) ? values.filter(v => v !== key) : [...values, key])
  }

  const q = query.trim().toLowerCase()
  const shown = q
    ? options.filter(o => `${o.name ?? ''} ${o.email ?? ''}`.toLowerCase().includes(q))
    : options

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button" disabled={disabled} aria-expanded={open}
        className={`sn-filter is-button ${values.length ? 'is-set' : ''} ${disabled ? 'is-disabled' : ''}`}
        onClick={() => { setOpen(o => !o); setQuery('') }}
        title={disabled ? disabledTitle : undefined}
      >
        {Icon && <Icon size={14} style={{ position: 'static', color: 'var(--c-text-3)', flexShrink: 0 }} />}
        <span>{values.length ? `${label} (${values.length})` : `${label}: الكل`}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>

      {open && !disabled && (
        <div className="sn-menu">
          {options.length > 8 && (
            <div className="sn-search" style={{ height: 34, margin: '2px 2px 6px' }}>
              <Search size={12} style={{ color: 'var(--c-text-3)', flexShrink: 0 }} />
              <input
                value={query} onChange={e => setQuery(e.target.value)} placeholder="بحث..."
                autoFocus aria-label="بحث في الخيارات"
              />
            </div>
          )}

          {values.length > 0 && (
            <button type="button" className="sn-menuclear" onClick={() => onChange([])}>
              <X size={12} />
              مسح التحديد
            </button>
          )}

          {shown.map(o => (
            <label key={o.id} className="sn-menuopt">
              <input
                type="checkbox" checked={values.includes(String(o.id))} onChange={() => toggle(o.id)}
              />
              <span style={{ minWidth: 0, flex: 1 }}>
                {o.name}
                {o.email && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--c-text-3)', marginTop: 1 }}>{o.email}</span>}
              </span>
            </label>
          ))}

          {shown.length === 0 && (
            <div style={{ padding: '14px 10px', fontSize: 12, color: 'var(--c-text-3)', textAlign: 'center' }}>
              لا توجد نتائج
            </div>
          )}
        </div>
      )}
    </div>
  )
}
