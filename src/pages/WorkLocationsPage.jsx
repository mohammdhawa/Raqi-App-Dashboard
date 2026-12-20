// «أماكن العمل» — where employees work, independent of the org structure.
//
// Admin and HR. Each location has a point, an attendance radius and a GPS
// accuracy tolerance (two separate numbers, both 100 m by default), exactly
// one location is the default for new accounts, and a location that still
// has employees can be deactivated only by moving them in the same step.
//
// Laid out as the design's master–detail: the selected location on a real
// map with its figures and actions, beside the list of every location.

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  MapPin, Plus, Pencil, Trash2, Users, Star, Power, PowerOff, X, AlertTriangle, Loader2, UsersRound, ChevronLeft,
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
import { Card, MapArt } from '../components/ui/sunaa'
import {
  Page, PageHeader, Toolbar, SearchField, FilterSelect, EmptyState,
} from '../components/ui/page'

const LocationMap = lazy(() => import('../components/workLocations/LocationMap'))

const LIST_TONES = ['sage', 'sand', 'sky', 'lav', 'rose']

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
    <div className="sn-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="sn-dialog" role="alertdialog" aria-modal="true" aria-labelledby="wl-deactivate-title" style={{ width: 'min(460px, 100%)' }}>
        <div style={{ padding: '24px 24px 18px' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
            <span className="sn-tile sn-tone-rose"><AlertTriangle size={18} /></span>
            <h3 id="wl-deactivate-title" style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--c-ink)' }}>إيقاف «{location.name}»</h3>
          </div>
          {needsTarget ? (
            <>
              <p style={{ fontSize: 13, color: 'var(--c-text-2)', lineHeight: 1.8, margin: '0 0 12px' }}>
                يرتبط بهذا المكان {location.users_count} موظفاً. اختر مكان العمل الذي سيُنقلون إليه؛ يُنفَّذ النقل والإيقاف معاً ويُسجَّل في سجل كل موظف.
              </p>
              <FilterSelect label="مكان العمل الجديد" value={target} onChange={setTarget} minWidth="100%">
                <option value="">اختر مكان العمل…</option>
                {targets.filter(t => t.is_active && t.id !== location.id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </FilterSelect>
            </>
          ) : (
            <p style={{ fontSize: 13, color: 'var(--c-text-2)', lineHeight: 1.8, margin: 0 }}>
              لا يرتبط بهذا المكان أي موظف. يمكن إعادة تفعيله لاحقاً.
            </p>
          )}
          {error && <div className="sn-note is-error" role="alert" style={{ marginTop: 12, marginBottom: 0 }}><AlertTriangle size={14} /><span>{error}</span></div>}
        </div>
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--c-border)', display: 'flex', gap: 10 }}>
          <Button variant="solidDanger" onClick={confirm} disabled={busy || (needsTarget && !target)} style={{ flex: 1, height: 42 }}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            {needsTarget ? 'نقل الموظفين وإيقاف المكان' : 'إيقاف المكان'}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy} style={{ flex: 1, height: 42 }}>إلغاء</Button>
        </div>
      </div>
    </div>
  )
}

// The selected location: its map, figures and every action the old row had.
function LocationDetail({ loc, busy, canManage, canAssign, onEdit, onEmployees, onAssign, onDefault, onDeactivate, onActivate, onDelete }) {
  return (
    <section className="sn-card sn-locdetail">
      {loc.is_configured ? (
        <Suspense fallback={<div style={{ height: 320, background: 'var(--c-surface)' }} />}>
          <LocationMap
            key={loc.id}
            latitude={Number(loc.latitude)} longitude={Number(loc.longitude)} radius={Number(loc.radius_m)}
            height={320}
          />
        </Suspense>
      ) : (
        <div className="sn-locdetail-unset">
          <MapArt height={320} />
          <div className="sn-locdetail-unsetnote">
            <span className="sn-pill sn-tone-sand">غير مكتمل الإعداد</span>
            <p>لا توجد إحداثيات لهذا المكان بعد. أدخل موقعه من زر التعديل قبل تفعيل التحقق الجغرافي.</p>
          </div>
        </div>
      )}
      <div className="sn-locdetail-body">
        <div className="sn-cardhead">
          <div style={{ minWidth: 0 }}>
            <h2>{loc.name}</h2>
            <p>{loc.address || 'موقع العمل المحدد'} · <span className="mono">{loc.code}</span></p>
          </div>
          <div className="sn-pillrow" style={{ margin: 0 }}>
            {loc.is_default && <span className="sn-pill sn-tone-sky">الافتراضي</span>}
            {loc.is_active
              ? <span className="sn-pill sn-tone-sage">مفعّل</span>
              : <span className="sn-pill sn-tone-muted">موقوف</span>}
          </div>
        </div>
        <dl className="sn-kvgrid">
          <div><dt>نطاق الحضور</dt><dd className="num">{loc.radius_m} م</dd></div>
          <div><dt>دقة الموقع المقبولة</dt><dd className="num">{loc.max_accuracy_m} م</dd></div>
          <div>
            <dt>الموظفون</dt>
            <dd>
              <button type="button" className="sn-link" onClick={onEmployees}>
                <Users size={13} /> {loc.users_count.toLocaleString('ar-EG')} موظفاً
              </button>
            </dd>
          </div>
          <div>
            <dt>الإحداثيات</dt>
            <dd>{loc.is_configured
              ? <span className="mono" dir="ltr">{Number(loc.latitude).toFixed(5)}, {Number(loc.longitude).toFixed(5)}</span>
              : <span className="sn-muted">—</span>}</dd>
          </div>
        </dl>
        <div className="sn-btnrow sn-locactions">
          {busy && <Loader2 size={15} className="animate-spin" style={{ alignSelf: 'center', color: 'var(--c-text-3)' }} />}
          {canManage && <Button variant="ghost" size="sm" onClick={onEdit}><Pencil size={14} /> تعديل</Button>}
          {canAssign && loc.is_active && <Button variant="ghost" size="sm" onClick={onAssign}><UsersRound size={14} /> تعيين موظفين</Button>}
          {canManage && !loc.is_default && loc.is_active && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={onDefault}><Star size={14} /> تعيين كافتراضي</Button>
          )}
          {canManage && (loc.is_active
            ? !loc.is_default && <Button variant="ghost" size="sm" disabled={busy} onClick={onDeactivate}><PowerOff size={14} /> إيقاف</Button>
            : <Button variant="ghost" size="sm" disabled={busy} onClick={onActivate}><Power size={14} /> تفعيل</Button>)}
          {canManage && !loc.is_default && loc.users_count === 0 && (
            <Button variant="ghost" size="sm" className="sn-btn-reject" disabled={busy} onClick={onDelete}><Trash2 size={14} /> حذف</Button>
          )}
        </div>
      </div>
    </section>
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
  // The location shown in the detail panel; the first row until one is picked.
  const [selectedId, setSelectedId] = useState(null)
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
  const selected = rows.find(r => r.id === selectedId) ?? rows[0] ?? null

  return (
    <Page>
      <PageHeader
        title="أماكن العمل"
        subtitle="الأماكن التي يعمل فيها الموظفون ونطاق الحضور لكل منها. مكان العمل مستقل عن الهيكل التنظيمي: قد يعمل موظفو إدارات مختلفة في المكان نفسه."
        actions={canManage && (
          <Button onClick={() => setForm({ location: null })}>
            <Plus size={15} /> مكان عمل جديد
          </Button>
        )}
      />

      <Toolbar>
        <SearchField value={search} onChange={setSearch} placeholder="ابحث بالاسم أو الرمز أو العنوان" label="بحث في أماكن العمل" />
        <FilterSelect label="الحالة" value={status} onChange={setStatus}>
          <option value="">كل الحالات</option>
          <option value="1">مفعّل</option>
          <option value="0">موقوف</option>
        </FilterSelect>
        {(search || status) && (
          <Button variant="ghost" onClick={() => { setSearch(''); setStatus('') }}>
            <X size={14} /> مسح الفلاتر
          </Button>
        )}
      </Toolbar>

      {canManageGeoSettings(user) && <GeoModeCard />}

      {unconfigured > 0 && (
        <div className="sn-note is-warn">
          <AlertTriangle size={15} />
          <span>
            {unconfigured === 1 ? 'مكان عمل مفعّل واحد غير مكتمل الإعداد' : `${unconfigured} أماكن عمل مفعّلة غير مكتملة الإعداد`} (بلا إحداثيات).
            أدخل موقعها من زر التعديل قبل تفعيل التحقق الجغرافي.
          </span>
        </div>
      )}

      {error && <div className="sn-note is-error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}

      <div className="sn-locsplit">
        {selected ? (
          <LocationDetail
            loc={selected} busy={busyId === selected.id}
            canManage={canManage} canAssign={canAssign}
            onEdit={() => setForm({ location: selected })}
            onEmployees={() => setEmployees(selected)}
            onAssign={() => setBulk({ targetId: selected.id })}
            onDefault={() => act(selected, makeDefaultWorkLocation, `جعل «${selected.name}» مكان العمل الافتراضي للحسابات الجديدة؟`)}
            onDeactivate={() => setDeactivating(selected)}
            onActivate={() => act(selected, activateWorkLocation)}
            onDelete={() => act(selected, deleteWorkLocation, `حذف «${selected.name}»؟`)}
          />
        ) : (
          <section className="sn-card">
            {loading
              ? <div className="sn-skel" style={{ height: 420, borderRadius: 'var(--r-lg)' }} />
              : <EmptyState icon={MapPin} title="لا توجد أماكن عمل مطابقة" />}
          </section>
        )}

        <Card title="أماكن العمل" subtitle={`${rows.length.toLocaleString('ar-EG')} مواقع`}>
          {loading && rows.length === 0 ? (
            <div className="sn-skelstack">
              {[0, 1, 2].map(i => <span key={i} className="sn-skel" style={{ height: 52 }} />)}
            </div>
          ) : rows.length === 0 ? (
            <p className="sn-muted">لا توجد أماكن عمل مطابقة.</p>
          ) : (
            <ul className="sn-loclist">
              {rows.map((loc, i) => (
                <li key={loc.id}>
                  <button
                    type="button" aria-pressed={selected?.id === loc.id}
                    className={`${selected?.id === loc.id ? 'is-on' : ''}${loc.is_active ? '' : ' is-off'}`}
                    onClick={() => setSelectedId(loc.id)}
                  >
                    <span className={`sn-tile sn-tone-${loc.is_active ? LIST_TONES[i % LIST_TONES.length] : 'muted'}`} aria-hidden="true">
                      <MapPin size={17} />
                    </span>
                    <span className="sn-titlecell">
                      <b>
                        {loc.name}
                        {loc.is_default && <Star size={11} className="sn-locstar" aria-label="الافتراضي" />}
                      </b>
                      <small>
                        {loc.users_count.toLocaleString('ar-EG')} موظفاً · {loc.radius_m} م
                        {!loc.is_configured && ' · غير مكتمل الإعداد'}
                        {!loc.is_active && ' · موقوف'}
                      </small>
                    </span>
                    <ChevronLeft size={16} className="sn-muted" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canAssign && (
            <div style={{ marginTop: 14 }}>
              <button type="button" className="sn-outbtn" onClick={() => setBulk({ targetId: null })}>
                <UsersRound size={15} /> تعيين جماعي للموظفين
              </button>
            </div>
          )}
        </Card>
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
    </Page>
  )
}
