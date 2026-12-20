// Move many employees to one work location: by filter (department, section,
// office, current location) or by picking people. Always previewed first —
// the server counts them without moving anyone — then confirmed.

import { useEffect, useMemo, useState } from 'react'
import { Loader2, Search, Filter, UserCheck } from 'lucide-react'
import Button from '../ui/Button'
import { Drawer, ErrorBar } from '../ui/SideDrawer'
import { inputStyle, formError } from '../ui/sideDrawerForm'
import { useToast } from '../ui/Toast'
import { buildBulkAssignment } from '../../utils/workLocationForm'
import { assignmentCandidates, bulkAssign, workLocationFilterOptions } from './api'

const selectStyle = { ...inputStyle, cursor: 'pointer' }

function Label({ children }) {
  return <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--c-text)', marginBottom: 7 }}>{children}</label>
}

function UnitFilters({ options, value, onChange, locations }) {
  const sections = useMemo(
    () => (options?.sections ?? []).filter(s => !value.department_id || String(s.department_id) === String(value.department_id)),
    [options, value.department_id],
  )
  const offices = useMemo(
    () => (options?.offices ?? []).filter(o =>
      (!value.department_id || String(o.department_id) === String(value.department_id))
      && (!value.section_id || String(o.section_id) === String(value.section_id))),
    [options, value.department_id, value.section_id],
  )
  const set = (key, v) => {
    const next = { ...value, [key]: v }
    if (key === 'department_id') { next.section_id = ''; next.office_id = '' }
    if (key === 'section_id') next.office_id = ''
    onChange(next)
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
      <div>
        <Label>الإدارة</Label>
        <select value={value.department_id} onChange={e => set('department_id', e.target.value)} style={selectStyle}>
          <option value="">الكل</option>
          {(options?.departments ?? []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
      <div>
        <Label>القسم</Label>
        <select value={value.section_id} onChange={e => set('section_id', e.target.value)} style={selectStyle}>
          <option value="">الكل</option>
          {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div>
        <Label>المكتب</Label>
        <select value={value.office_id} onChange={e => set('office_id', e.target.value)} style={selectStyle}>
          <option value="">الكل</option>
          {offices.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>
      <div>
        <Label>مكان العمل الحالي</Label>
        <select value={value.work_location_id} onChange={e => set('work_location_id', e.target.value)} style={selectStyle}>
          <option value="">الكل</option>
          {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
    </div>
  )
}

const NO_FILTERS = { department_id: '', section_id: '', office_id: '', work_location_id: '' }

const asFilterLists = f => ({
  department_ids: f.department_id ? [f.department_id] : [],
  section_ids: f.section_id ? [f.section_id] : [],
  office_ids: f.office_id ? [f.office_id] : [],
  work_location_ids: f.work_location_id ? [f.work_location_id] : [],
})

export default function BulkAssignDrawer({ locations, initialTargetId, onClose, onDone }) {
  const toast = useToast()
  const active = locations.filter(l => l.is_active)
  const [target, setTarget] = useState(initialTargetId ? String(initialTargetId) : '')
  const [mode, setMode] = useState('filters') // filters | pick
  const [filters, setFilters] = useState(NO_FILTERS)
  const [options, setOptions] = useState(null)
  const [search, setSearch] = useState('')
  const [candidates, setCandidates] = useState([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [picked, setPicked] = useState(() => new Map())
  const [note, setNote] = useState('')
  // A preview answers for one exact selection; it is kept with that
  // selection's key and simply not shown once anything changes.
  const [previewed, setPreviewed] = useState(null) // { key, result }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    workLocationFilterOptions().then(setOptions).catch(e => setError(formError(e)))
  }, [])

  // The picker lists people with the same unit filters plus a name search.
  useEffect(() => {
    if (mode !== 'pick') return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      setLoadingCandidates(true)
      const params = { per_page: 50, ...(search.trim() ? { search: search.trim() } : {}) }
      for (const [k, v] of Object.entries(filters)) if (v) params[k] = v
      assignmentCandidates(params)
        .then(page => { if (!cancelled) setCandidates(page.data ?? []) })
        .catch(e => { if (!cancelled) setError(formError(e)) })
        .finally(() => { if (!cancelled) setLoadingCandidates(false) })
    }, 250)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [mode, search, filters])

  const selection = mode === 'pick' ? { userIds: [...picked.keys()] } : { filters: asFilterLists(filters) }
  const selectionKey = JSON.stringify([target, selection])
  const preview = previewed?.key === selectionKey ? previewed.result : null

  function toggle(person) {
    setPicked(prev => {
      const next = new Map(prev)
      if (next.has(person.id)) next.delete(person.id)
      else next.set(person.id, person)
      return next
    })
  }

  async function run(dryRun) {
    setError('')
    const body = buildBulkAssignment(target, selection, { dryRun, note })
    if (!body) {
      setError(!target ? 'اختر مكان العمل الذي سيُنقل إليه الموظفون.' : 'اختر موظفين أو حدّد عامل تصفية واحداً على الأقل.')
      return
    }
    setBusy(true)
    try {
      const res = await bulkAssign(body)
      if (dryRun) {
        setPreviewed({ key: selectionKey, result: res })
      } else {
        toast.success(res.message)
        onDone(res)
      }
    } catch (e) {
      setError(formError(e))
    } finally {
      setBusy(false)
    }
  }

  const targetName = active.find(l => String(l.id) === target)?.name

  return (
    <Drawer
      eyebrow="أماكن العمل"
      title="تعيين جماعي"
      subtitle="انقل مجموعة من الموظفين إلى مكان عمل واحد. يُعرض عدد من سيُنقلون قبل التنفيذ، ويُسجَّل كل تغيير في سجل الموظف."
      onClose={onClose}
      footer={(
        <>
          <ErrorBar error={error} />
          {preview && (
            <div style={{ padding: '10px 24px', background: 'var(--c-surface)', fontSize: 12.5, color: 'var(--c-text)', lineHeight: 1.7 }}>
              <strong>{preview.message}</strong>
              {preview.count > 0 && preview.sample?.length > 0 && (
                <div style={{ color: 'var(--c-text-2)', marginTop: 4 }}>
                  {preview.sample.slice(0, 8).map(s => s.name).join('، ')}
                  {preview.count > 8 ? ` و${preview.count - 8} آخرون` : ''}
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, padding: '14px 24px' }}>
            {preview && preview.count > 0 ? (
              <Button onClick={() => run(false)} disabled={busy}>
                {busy && <Loader2 size={14} className="animate-spin" />}
                تأكيد نقل {preview.count} موظفاً
              </Button>
            ) : (
              <Button onClick={() => run(true)} disabled={busy}>
                {busy && <Loader2 size={14} className="animate-spin" />}
                معاينة
              </Button>
            )}
            <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
          </div>
        </>
      )}
    >
      <div style={{ marginBottom: 16 }}>
        <Label>نقل إلى</Label>
        <select value={target} onChange={e => setTarget(e.target.value)} style={selectStyle}>
          <option value="">اختر مكان العمل…</option>
          {active.map(l => <option key={l.id} value={l.id}>{l.name}{l.is_default ? ' (الافتراضي)' : ''}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {[
          { key: 'filters', label: 'حسب التصفية', icon: Filter },
          { key: 'pick', label: 'اختيار موظفين', icon: UserCheck },
        ].map(t => {
          const Icon = t.icon
          const on = mode === t.key
          return (
            <button key={t.key} onClick={() => setMode(t.key)} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, height: 34, padding: '0 12px', borderRadius: 4,
              border: on ? 'none' : '1px solid var(--c-border)', background: on ? 'var(--c-primary)' : 'var(--c-card)',
              color: on ? 'var(--c-on-primary)' : 'var(--c-text-2)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
            }}>
              <Icon size={13} /> {t.label}
            </button>
          )
        })}
      </div>

      <UnitFilters options={options} value={filters} onChange={setFilters} locations={locations} />

      {mode === 'filters' && (
        <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--c-text-3)', lineHeight: 1.7 }}>
          يُنقل كل من تنطبق عليه جميع عوامل التصفية المحددة معاً{targetName ? ` إلى «${targetName}»` : ''}. من هو في المكان المختار أصلاً لا يتأثر.
        </p>
      )}

      {mode === 'pick' && (
        <>
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={14} style={{ position: 'absolute', insetInlineStart: 12, top: 14, color: 'var(--c-text-3)' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث بالاسم أو البريد" style={{ ...inputStyle, paddingInlineStart: 34 }} />
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)', marginBottom: 6 }}>
            المختارون: {picked.size}
          </div>
          <div style={{ border: '1px solid var(--c-border)', borderRadius: 4, maxHeight: 300, overflowY: 'auto' }}>
            {loadingCandidates && <div style={{ padding: 14, fontSize: 12.5, color: 'var(--c-text-3)' }}>جارٍ التحميل…</div>}
            {!loadingCandidates && candidates.length === 0 && <div style={{ padding: 14, fontSize: 12.5, color: 'var(--c-text-3)' }}>لا يوجد موظفون مطابقون.</div>}
            {!loadingCandidates && candidates.map(p => (
              <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderBottom: '1px solid var(--c-border)', cursor: 'pointer' }}>
                <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p)} style={{ accentColor: 'var(--c-primary)', width: 15, height: 15 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--c-text)' }}>{p.name}</span>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--c-text-3)' }}>
                    {[p.department?.name, p.section?.name, p.office?.name].filter(Boolean).join(' / ') || 'بلا وحدة'}
                  </span>
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--c-text-2)', whiteSpace: 'nowrap' }}>{p.work_location?.name ?? '—'}</span>
              </label>
            ))}
          </div>
        </>
      )}

      <div style={{ marginTop: 16 }}>
        <Label>ملاحظة (اختياري)</Label>
        <input value={note} onChange={e => setNote(e.target.value)} maxLength={255} style={inputStyle} placeholder="سبب النقل، يظهر في سجل كل موظف" />
      </div>
    </Drawer>
  )
}
