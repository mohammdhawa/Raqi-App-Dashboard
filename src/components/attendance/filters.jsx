// Shared attendance filter controls, reused by the attendance list
// (AttendancePage) and the daily report (AttendanceReportPage). Section options
// are dependent on the chosen department (the backend returns 422 if a
// section_id doesn't belong to the department_id) — see useDeptSections.
//
// They render the SUNAA filter pills (`.sn-filter` / `.sn-search` in index.css).

import { useState, useEffect } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import { liteWorkLocations } from '../workLocations/api'

function Pill({ value, onChange, label, disabled, title, minWidth = 150, children }) {
  return (
    <span
      className={`sn-filter ${value ? 'is-set' : ''} ${disabled ? 'is-disabled' : ''}`}
      style={{ minWidth }} title={title}
    >
      <select value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-label={label}>
        {children}
      </select>
      <ChevronDown size={15} aria-hidden="true" />
    </span>
  )
}

export function DepartmentSelect({ departments, value, onChange }) {
  return (
    <Pill value={value} onChange={onChange} label="الإدارة">
      <option value="">كل الإدارات</option>
      {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
    </Pill>
  )
}

// «مكان العمل» — for viewers who may read work locations (admin / HR). The
// list loads itself; render it only when the viewer has that permission.
export function WorkLocationSelect({ value, onChange }) {
  const [locations, setLocations] = useState([])
  useEffect(() => {
    let alive = true
    liteWorkLocations().then(list => { if (alive) setLocations(list ?? []) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return (
    <Pill value={value} onChange={onChange} label="مكان العمل">
      <option value="">كل أماكن العمل</option>
      {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
    </Pill>
  )
}

// Dependent on a selected department; disabled (and greyed) until one is chosen.
export function SectionSelect({ sections, value, onChange, disabled }) {
  return (
    <Pill
      value={value} onChange={onChange} label="القسم" disabled={disabled}
      title={disabled ? 'اختر الإدارة أولاً' : undefined}
    >
      <option value="">كل الأقسام</option>
      {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </Pill>
  )
}

// Name/email search box with built-in debounce, so callers can wire the
// committed value straight into their fetch dependencies. `onChange` is expected
// to be a stable state setter (it's only invoked from the debounce timer/clear).
export function SearchInput({ value, onChange, placeholder = 'بحث بالاسم أو البريد...', delay = 350, width = 240 }) {
  const [text, setText] = useState(value ?? '')
  // Follow the committed value when it is cleared or replaced from outside.
  const [seen, setSeen] = useState(value ?? '')
  if ((value ?? '') !== seen) {
    setSeen(value ?? '')
    setText(value ?? '')
  }

  useEffect(() => {
    if (text === (value ?? '')) return undefined
    const t = setTimeout(() => { onChange(text) }, delay)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, delay])

  return (
    <label className="sn-search" style={{ minWidth: width }}>
      <Search size={15} strokeWidth={1.8} aria-hidden="true" />
      <input
        type="search" value={text} onChange={e => setText(e.target.value)}
        placeholder={placeholder} aria-label={placeholder} maxLength={255}
      />
      {text && (
        <button type="button" className="sn-search-clear" onClick={() => setText('')} aria-label="مسح البحث">
          <X size={13} />
        </button>
      )}
    </label>
  )
}
