// «أماكن العمل» — where employees work, independent of the org structure.
//
// Admin and HR. Each location has a point, an attendance radius and a GPS
// accuracy tolerance (two separate numbers, both 100 m by default), exactly
// one location is the default for new accounts, and a location that still
// has employees can be deactivated only by moving them in the same step.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MapPin, Plus, Pencil, Trash2, Users, Star, Power, PowerOff, Search, X, AlertTriangle, Loader2, UsersRound,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { useToast } from '../components/ui/Toast'
import { formError } from '../components/ui/sideDrawerForm'
import { useAuth } from '../context/AuthContext'
import {
  canAssignWorkLocations, canManageWorkLocations,
} from '../utils/workLocationForm'
import {
  activateWorkLocation, deactivateWorkLocation, deleteWorkLocation, liteWorkLocations, listWorkLocations, makeDefaultWorkLocation,
} from '../components/workLocations/api'
import WorkLocationFormDrawer from '../components/workLocations/WorkLocationFormDrawer'
import BulkAssignDrawer from '../components/workLocations/BulkAssignDrawer'
import LocationEmployeesDrawer from '../components/workLocations/LocationEmployeesDrawer'
import GeoModeCard from '../components/workLocations/GeoModeCard'
import { canManageGeoSettings } from '../utils/attendancePermissions'

const COLS = ['مكان العمل', 'العنوان', 'نطاق الحضور', 'دقة الموقع المقبولة', 'الإحداثيات', 'الموظفون', 'الحالة', '']

const filterInput = {
  height: 38, padding: '0 10px', borderRadius: 4, background: 'var(--c-card)', border: '1px solid var(--c-border)',
  fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, outline: 'none', direction: 'rtl',
}

function Pill({ tone, children }) {
  const tones = {
    ok: ['var(--c-approved)', 'var(--c-approved-bg)'],
    off: ['var(--c-text-3)', 'var(--c-surface-2)'],
    warn: ['var(--c-pending)', 'var(--c-pending-bg)'],
    brand: ['var(--c-primary)', 'var(--c-primary-light)'],
  }
  const [color, bg] = tones[tone] ?? tones.off
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 2,
      fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', color, background: bg,
    }}>
      {children}
    </span>
  )
}

function RowBtn({ title, onClick, danger, disabled, children }) {
  return (
    <button
      title={title} onClick={onClick} disabled={disabled}
      style={{
        width: 30, height: 30, borderRadius: 4, border: '1px solid var(--c-border)', background: 'var(--c-card)',
        color: danger ? 'var(--c-rejected)' : 'var(--c-text-2)', opacity: disabled ? 0.4 : 1,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: disabled ? 'default' : 'pointer',
      }}
    >
      {children}
    </button>
  )
}

/** Confirm a deactivation; with employees still assigned, pick where they go. */
function DeactivateDialog({ location, targets, onClose, onDone }) {
  const toast = useToast()
  const needsTarget = location.users_count > 0
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      const res = await deactivateWorkLocation(location.id, needsTarget ? Number(target) : null)
      toast.success(res.message)
      onDone()
    } catch (e) {
      setError(formError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(14,22,19,0.42)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: 'var(--c-card)', borderRadius: 8, width: 'min(460px, 100%)', padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,.2)' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
          <AlertTriangle size={18} style={{ color: 'var(--c-rejected)' }} />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>إيقاف «{location.name}»</h3>
        </div>
        {needsTarget ? (
          <>
            <p style={{ fontSize: 13, color: 'var(--c-text-2)', lineHeight: 1.7, margin: '0 0 12px' }}>
              يرتبط بهذا المكان {location.users_count} موظفاً. اختر مكان العمل الذي سيُنقلون إليه؛ يُنفَّذ النقل والإيقاف معاً ويُسجَّل في سجل كل موظف.
            </p>
            <select value={target} onChange={e => setTarget(e.target.value)} style={{ ...filterInput, width: '100%', height: 42 }}>
              <option value="">اختر مكان العمل…</option>
              {targets.filter(t => t.is_active && t.id !== location.id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--c-text-2)', lineHeight: 1.7, margin: 0 }}>
            لا يرتبط بهذا المكان أي موظف. يمكن إعادة تفعيله لاحقاً.
          </p>
        )}
        {error && <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--c-rejected)' }}>{error}</div>}
        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <Button variant="danger" onClick={confirm} disabled={busy || (needsTarget && !target)}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            {needsTarget ? 'نقل الموظفين وإيقاف المكان' : 'إيقاف المكان'}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
        </div>
      </div>
    </div>
  )
}

export default function WorkLocationsPage() {
  const { user } = useAuth()
  const toast = useToast()
  const canManage = canManageWorkLocations(user)
  const canAssign = canAssignWorkLocations(user)

  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('') // '' | '1' | '0'
  const [form, setForm] = useState(null) // { location } | { location: null }
  const [employees, setEmployees] = useState(null)
  const [deactivating, setDeactivating] = useState(null)
  const [bulk, setBulk] = useState(null) // { targetId }
  const [busyId, setBusyId] = useState(null)
  // Every location, whatever the list is filtered to: the targets of a move.
  const [allLocations, setAllLocations] = useState([])
  const reqRef = useRef(0)

  const load = useCallback(async () => {
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const page = await listWorkLocations({
        per_page: 100,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(status !== '' ? { active: status } : {}),
      })
      if (reqId === reqRef.current) setRows(page.data ?? [])
      liteWorkLocations().then(list => { if (reqId === reqRef.current) setAllLocations(list) }).catch(() => {})
    } catch (e) {
      if (reqId === reqRef.current) { setRows([]); setError(formError(e)) }
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [search, status])

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  useEffect(() => {
    window.addEventListener('topbar:refresh', load)
    return () => window.removeEventListener('topbar:refresh', load)
  }, [load])

  async function act(location, fn, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusyId(location.id)
    try {
      const res = await fn(location.id)
      toast.success(res.message)
      load()
    } catch (e) {
      toast.error(formError(e))
    } finally {
      setBusyId(null)
    }
  }

  const unconfigured = rows.filter(r => r.is_active && !r.is_configured).length

  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 28px) 48px', maxWidth: 1240, margin: '0 auto' }}>
      <div style={{ marginBottom: 22, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: '0 0 5px', fontSize: 26, fontWeight: 800, color: 'var(--c-text)', letterSpacing: -0.5 }}>أماكن العمل</h1>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.6, maxWidth: 680 }}>
            الأماكن التي يعمل فيها الموظفون ونطاق الحضور لكل منها. مكان العمل مستقل عن الهيكل التنظيمي: قد يعمل موظفو إدارات مختلفة في المكان نفسه.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {canAssign && (
            <Button variant="ghost" onClick={() => setBulk({ targetId: null })}>
              <UsersRound size={15} /> تعيين جماعي
            </Button>
          )}
          {canManage && (
            <Button onClick={() => setForm({ location: null })}>
              <Plus size={15} /> مكان عمل جديد
            </Button>
          )}
        </div>
      </div>

      {canManageGeoSettings(user) && <GeoModeCard />}

      {unconfigured > 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 16, padding: '12px 14px', borderRadius: 6, background: 'var(--c-pending-bg)', color: 'var(--c-pending)', fontSize: 13, lineHeight: 1.7 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 3 }} />
          <span>
            {unconfigured === 1 ? 'مكان عمل مفعّل واحد غير مكتمل الإعداد' : `${unconfigured} أماكن عمل مفعّلة غير مكتملة الإعداد`} (بلا إحداثيات).
            أدخل موقعها من زر التعديل قبل تفعيل التحقق الجغرافي.
          </span>
        </div>
      )}

      <div style={{ background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, overflow: 'hidden', boxShadow: 'var(--sh-card)' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--c-border)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)', background: 'var(--c-surface-2)', borderRadius: 2, padding: '2px 9px' }}>
            {rows.length} مكاناً
          </span>
          <div style={{ flex: 1 }} />
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', insetInlineStart: 10, top: 12, color: 'var(--c-text-3)' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="بحث بالاسم أو الرمز أو العنوان" style={{ ...filterInput, width: 240, paddingInlineStart: 30 }} />
          </div>
          <select value={status} onChange={e => setStatus(e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">الحالة: الكل</option>
            <option value="1">مفعّل</option>
            <option value="0">موقوف</option>
          </select>
          {(search || status) && (
            <Button variant="ghost" onClick={() => { setSearch(''); setStatus('') }} style={{ height: 38, fontSize: 12 }}>
              <X size={13} /> مسح
            </Button>
          )}
        </div>

        {error && (
          <div style={{ margin: 14, padding: '10px 12px', borderRadius: 4, background: 'var(--c-rejected-bg)', color: 'var(--c-rejected)', fontSize: 12.5, fontWeight: 700 }}>
            {error}
          </div>
        )}

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--c-surface)' }}>
                {COLS.map(c => (
                  <th key={c} style={{ padding: '11px 16px', textAlign: 'right', fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)', borderBottom: '1px solid var(--c-border)', whiteSpace: 'nowrap' }}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 && [0, 1, 2].map(i => (
                <tr key={i}>{COLS.map(c => (
                  <td key={c} style={{ padding: '14px 16px' }}>
                    <div style={{ height: 14, width: 80, borderRadius: 3, background: 'var(--c-surface-2)', animation: 'pulse 1.5s ease-in-out infinite' }} />
                  </td>
                ))}</tr>
              ))}
              {!loading && rows.length === 0 && !error && (
                <tr><td colSpan={COLS.length} style={{ padding: 32, textAlign: 'center', fontSize: 13, color: 'var(--c-text-3)' }}>لا توجد أماكن عمل مطابقة.</td></tr>
              )}
              {rows.map(loc => {
                const busy = busyId === loc.id
                return (
                  <tr key={loc.id} style={{ borderBottom: '1px solid var(--c-border)', opacity: loc.is_active ? 1 : 0.7 }}>
                    <td style={{ padding: '12px 16px', minWidth: 200 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <MapPin size={15} style={{ color: 'var(--c-accent)', flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--c-text)', whiteSpace: 'nowrap' }}>{loc.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', fontFamily: 'var(--font-mono)' }}>{loc.code}</div>
                        </div>
                        {loc.is_default && <Pill tone="brand"><Star size={11} /> الافتراضي</Pill>}
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 12.5, color: 'var(--c-text-2)', maxWidth: 220 }}>{loc.address || '—'}</td>
                    <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>{loc.radius_m} م</td>
                    <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>{loc.max_accuracy_m} م</td>
                    <td style={{ padding: '12px 16px' }}>
                      {loc.is_configured
                        ? <span style={{ fontSize: 11.5, color: 'var(--c-text-2)', fontFamily: 'var(--font-mono)', direction: 'ltr', display: 'inline-block' }}>{Number(loc.latitude).toFixed(5)}, {Number(loc.longitude).toFixed(5)}</span>
                        : <Pill tone="warn">غير مكتمل الإعداد</Pill>}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <button onClick={() => setEmployees(loc)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 13, fontWeight: 800, color: 'var(--c-primary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Users size={13} /> {loc.users_count}
                      </button>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {loc.is_active ? <Pill tone="ok">مفعّل</Pill> : <Pill tone="off">موقوف</Pill>}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        {busy && <Loader2 size={14} className="animate-spin" style={{ alignSelf: 'center' }} />}
                        {canAssign && loc.is_active && (
                          <RowBtn title="تعيين موظفين إلى هذا المكان" onClick={() => setBulk({ targetId: loc.id })}><UsersRound size={14} /></RowBtn>
                        )}
                        {canManage && (
                          <>
                            <RowBtn title="تعديل" onClick={() => setForm({ location: loc })}><Pencil size={14} /></RowBtn>
                            {!loc.is_default && loc.is_active && (
                              <RowBtn title="تعيين كمكان افتراضي" disabled={busy} onClick={() => act(loc, makeDefaultWorkLocation, `جعل «${loc.name}» مكان العمل الافتراضي للحسابات الجديدة؟`)}><Star size={14} /></RowBtn>
                            )}
                            {loc.is_active
                              ? !loc.is_default && <RowBtn title="إيقاف" disabled={busy} onClick={() => setDeactivating(loc)}><PowerOff size={14} /></RowBtn>
                              : <RowBtn title="تفعيل" disabled={busy} onClick={() => act(loc, activateWorkLocation)}><Power size={14} /></RowBtn>}
                            {!loc.is_default && loc.users_count === 0 && (
                              <RowBtn title="حذف" danger disabled={busy} onClick={() => act(loc, deleteWorkLocation, `حذف «${loc.name}»؟`)}><Trash2 size={14} /></RowBtn>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <WorkLocationFormDrawer
          location={form.location}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); load() }}
        />
      )}
      {employees && (
        <LocationEmployeesDrawer
          location={employees}
          targets={allLocations.filter(r => r.is_active)}
          canAssign={canAssign}
          onClose={() => setEmployees(null)}
          onChanged={load}
        />
      )}
      {deactivating && (
        <DeactivateDialog
          location={deactivating}
          targets={allLocations}
          onClose={() => setDeactivating(null)}
          onDone={() => { setDeactivating(null); load() }}
        />
      )}
      {bulk && (
        <BulkAssignDrawer
          locations={allLocations}
          initialTargetId={bulk.targetId}
          onClose={() => setBulk(null)}
          onDone={() => { setBulk(null); load() }}
        />
      )}
    </div>
  )
}
