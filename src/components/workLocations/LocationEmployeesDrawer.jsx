// Who is assigned to one work location; move one person elsewhere and read
// their location history.

import { useCallback, useEffect, useState } from 'react'
import { Search, History, ArrowLeftRight, Loader2 } from 'lucide-react'
import Button from '../ui/Button'
import { Drawer, ErrorBar } from '../ui/SideDrawer'
import { inputStyle, formError } from '../ui/sideDrawerForm'
import { useToast } from '../ui/Toast'
import { assignUserWorkLocation, userWorkLocationHistory, workLocationEmployees } from './api'

function fmtDate(value) {
  if (!value) return ''
  try {
    return new Date(value).toLocaleString('ar-SY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Damascus' })
  } catch {
    return value
  }
}

function HistoryList({ userId }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    userWorkLocationHistory(userId).then(p => setRows(p.data ?? [])).catch(e => setError(formError(e)))
  }, [userId])

  if (error) return <div style={{ fontSize: 12, color: 'var(--c-rejected)', padding: '6px 0' }}>{error}</div>
  if (!rows) return <div style={{ fontSize: 12, color: 'var(--c-text-3)', padding: '6px 0' }}>جارٍ التحميل…</div>
  if (!rows.length) return <div style={{ fontSize: 12, color: 'var(--c-text-3)', padding: '6px 0' }}>لا يوجد سجل.</div>

  return (
    <ol style={{ margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
      {rows.map(r => (
        <li key={r.id} style={{ fontSize: 12, color: 'var(--c-text-2)', lineHeight: 1.7, padding: '6px 10px', borderInlineStart: '2px solid var(--c-border)', marginBottom: 4 }}>
          <strong style={{ color: 'var(--c-text)' }}>{r.work_location?.name}</strong>
          {r.previous_work_location && <> — من {r.previous_work_location.name}</>}
          <div>{r.source_label} · {r.changed_by?.name ?? 'النظام'} · {fmtDate(r.starts_at)}</div>
          {r.note && <div style={{ color: 'var(--c-text-3)' }}>{r.note}</div>}
        </li>
      ))}
    </ol>
  )
}

function EmployeeRow({ person, locationId, targets, canAssign, onMoved }) {
  const toast = useToast()
  const [moving, setMoving] = useState(false)
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [error, setError] = useState('')

  async function move() {
    if (!target) return
    setBusy(true)
    setError('')
    try {
      const res = await assignUserWorkLocation(person.id, Number(target))
      toast.success(res.message)
      onMoved()
    } catch (e) {
      setError(formError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid var(--c-border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--c-text)' }}>{person.name}</div>
          <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>
            {[person.department?.name, person.section?.name, person.office?.name].filter(Boolean).join(' / ') || 'بلا وحدة'}
          </div>
        </div>
        <button onClick={() => setShowHistory(v => !v)} title="سجل أماكن العمل" style={iconBtn}>
          <History size={14} />
        </button>
        {canAssign && (
          <button onClick={() => setMoving(v => !v)} title="نقل إلى مكان آخر" style={iconBtn}>
            <ArrowLeftRight size={14} />
          </button>
        )}
      </div>
      {moving && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <select value={target} onChange={e => setTarget(e.target.value)} style={{ ...inputStyle, height: 36, cursor: 'pointer' }}>
            <option value="">اختر مكان العمل…</option>
            {targets.filter(t => t.id !== locationId).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <Button onClick={move} disabled={!target || busy} style={{ height: 36 }}>
            {busy && <Loader2 size={13} className="animate-spin" />} نقل
          </Button>
        </div>
      )}
      {error && <div style={{ fontSize: 12, color: 'var(--c-rejected)', marginTop: 6 }}>{error}</div>}
      {showHistory && <HistoryList userId={person.id} />}
    </div>
  )
}

const iconBtn = {
  width: 30, height: 30, borderRadius: 4, border: '1px solid var(--c-border)', background: 'var(--c-card)',
  color: 'var(--c-text-2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
}

export default function LocationEmployeesDrawer({ location, targets, canAssign, onClose, onChanged }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setError('')
    workLocationEmployees(location.id, { page, per_page: 25, ...(search.trim() ? { search: search.trim() } : {}) })
      .then(setData)
      .catch(e => setError(formError(e)))
  }, [location.id, page, search])

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  return (
    <Drawer
      eyebrow="أماكن العمل"
      title={`موظفو «${location.name}»`}
      subtitle={data ? `${data.total} موظفاً` : ' '}
      onClose={onClose}
      footer={(
        <>
          <ErrorBar error={error} />
          {data && data.last_page > 1 && (
            <div style={{ display: 'flex', gap: 8, padding: '12px 24px', alignItems: 'center' }}>
              <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ height: 32 }}>السابق</Button>
              <span style={{ fontSize: 12, color: 'var(--c-text-2)' }}>{data.current_page} / {data.last_page}</span>
              <Button variant="ghost" disabled={page >= data.last_page} onClick={() => setPage(p => p + 1)} style={{ height: 32 }}>التالي</Button>
            </div>
          )}
        </>
      )}
    >
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <Search size={14} style={{ position: 'absolute', insetInlineStart: 12, top: 14, color: 'var(--c-text-3)' }} />
        <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="ابحث بالاسم أو البريد" style={{ ...inputStyle, paddingInlineStart: 34 }} />
      </div>
      {!data && !error && <div style={{ fontSize: 12.5, color: 'var(--c-text-3)' }}>جارٍ التحميل…</div>}
      {data?.data?.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--c-text-3)' }}>لا يوجد موظفون في هذا المكان.</div>}
      {data?.data?.map(p => (
        <EmployeeRow
          key={p.id} person={p} locationId={location.id} targets={targets} canAssign={canAssign}
          onMoved={() => { load(); onChanged() }}
        />
      ))}
    </Drawer>
  )
}
