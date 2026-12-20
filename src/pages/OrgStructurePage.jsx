import { useState, useEffect, useCallback, useRef } from 'react'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import {
  Network, Building2, Layers, DoorOpen, Crown, ChevronDown, ChevronLeft,
  Pencil, ShieldCheck, Plus, Upload, Stamp, UserRound, Search, Trash2, X,
} from 'lucide-react'
import { emitSectionsChanged } from '../utils/dataEvents'
import { UNIT_LABELS, unitPath, fetchUnitStampUrl, extractErrorMessage } from '../components/documents/shared'
import { Field, Drawer, ErrorBar } from '../components/ui/SideDrawer'
import { formError } from '../components/ui/sideDrawerForm'
import { MetricCard } from '../components/ui/sunaa'
import {
  Page, PageHeader, FilterSelect, TableCard, PersonCell, SkeletonRows, IconButton, EmptyState,
} from '../components/ui/page'

// The structure is General Manager → Department → Section → Office; an office
// may also sit directly under a department, with no section. Every unit
// has one designated manager and its own official stamp: only that manager may
// apply it, and no unit ever borrows a parent's stamp. Each unit also carries
// roles that all its members inherit (e.g. HR sees every employee).

const UNIT_ICONS = { general_management: Crown, department: Building2, section: Layers, office: DoorOpen }
const UNIT_TONES = { general_management: 'sage', department: 'sky', section: 'sand', office: 'lav' }
const CHILD_TYPE = { department: 'section', section: 'office' }

// ── Manager picker ────────────────────────────────────────────────────────────

/** Search managers and the chief; a unit's manager is the only one who may stamp with it. */
function ManagerPicker({ value, onChange }) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState([])

  useEffect(() => {
    let active = true
    const t = setTimeout(async () => {
      try {
        const res = await api.get('/admin/users', { params: { search: term || undefined, role: 'manager,chief' } })
        if (active) setResults(res.data.users?.data ?? [])
      } catch { if (active) setResults([]) }
    }, 250)
    return () => { active = false; clearTimeout(t) }
  }, [term])

  if (value) {
    return (
      <div className="sn-pickedperson">
        <PersonCell name={value.name} sub={value.email} />
        <button type="button" className="sn-iconbtn" title="إزالة المدير" aria-label="إزالة المدير" onClick={() => onChange(null)}>
          <X size={15} />
        </button>
      </div>
    )
  }

  return (
    <>
      <label className="sn-search" style={{ width: '100%' }}>
        <Search size={15} strokeWidth={1.8} aria-hidden="true" />
        <input
          type="search" value={term} onChange={e => setTerm(e.target.value)}
          placeholder="ابحث عن مدير بالاسم أو البريد..." aria-label="ابحث عن مدير"
        />
      </label>
      <div className="sn-pickerlist">
        {results.length === 0 && <p className="sn-muted" style={{ padding: 12 }}>لا توجد نتائج</p>}
        {results.map(u => (
          <button key={u.id} type="button" onClick={() => onChange(u)}>
            <b>{u.name}</b>
            <small>{u.email}</small>
          </button>
        ))}
      </div>
    </>
  )
}

// ── Stamp field ───────────────────────────────────────────────────────────────

function useUnitStamp(type, id, path) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!path) { setUrl(null); return undefined }
    let active = true
    let objectUrl = null
    fetchUnitStampUrl(type, id)
      .then(u => { if (active) { objectUrl = u; setUrl(u) } else URL.revokeObjectURL(u) })
      .catch(() => { if (active) setUrl(null) })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [type, id, path])
  return url
}

function StampField({ unit, file, onFile, onDeleted, onConfirming }) {
  const inputRef = useRef()
  const existing = useUnitStamp(unit?.unit_type, unit?.id, unit?.stamp)
  const [confirming, setConfirming] = useState(false)
  const preview = file ? URL.createObjectURL(file) : existing

  // The drawer under the dialog stays put while it is open: Escape and the
  // backdrop then close only the dialog.
  const openConfirm = open => { setConfirming(open); onConfirming(open) }

  const remove = async () => {
    try {
      await api.delete(`${unitPath(unit.unit_type, unit.id)}/stamp`)
    } catch (e) {
      throw new Error(extractErrorMessage(e, 'تعذّر حذف الختم. يرجى المحاولة مرة أخرى.'), { cause: e })
    }
    openConfirm(false)
    onDeleted()
  }

  return (
    <div>
      <div
        role="button" tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
        className="sn-dropzone" style={{ height: 120 }}
      >
        {preview
          ? <img src={preview} alt="" style={{ maxHeight: 96, maxWidth: '80%', objectFit: 'contain' }} />
          : <>
              <span className="sn-tile sn-tone-muted" aria-hidden="true"><Upload size={16} /></span>
              <b style={{ fontSize: 12.5, color: 'var(--c-text-2)' }}>انقر لرفع الختم الرسمي</b>
              <small className="sn-muted">PNG, JPG, GIF — بحد أقصى 2MB</small>
            </>}
      </div>
      <input
        ref={inputRef} type="file" accept="image/jpeg,image/png,image/jpg,image/gif" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f) }}
      />
      <div style={{ display: 'flex', gap: 14 }}>
        {file && (
          <button type="button" className="sn-linkbtn" onClick={() => { if (inputRef.current) inputRef.current.value = ''; onFile(null) }}>
            × إلغاء الصورة المختارة
          </button>
        )}
        {!file && unit?.stamp && (
          <button type="button" className="sn-linkbtn is-danger" onClick={() => openConfirm(true)}>
            <Trash2 size={12} /> حذف الختم الحالي
          </button>
        )}
      </div>
      {confirming && (
        <ConfirmDialog
          icon={Trash2} title="حذف الختم؟" confirmLabel="حذف الختم"
          onConfirm={remove} onClose={() => openConfirm(false)}
        >
          سيُحذف الختم، ولن يتمكن مدير هذه الوحدة من اعتماد المستندات أو رفضها حتى يُرفع ختم جديد.
        </ConfirmDialog>
      )}
    </div>
  )
}

// ── Unit drawer (create + edit) ───────────────────────────────────────────────

// Where an office sits: in a section (`s:<id>`) or directly under a
// department (`d:<id>`).
const officePlacement = o => (o.section_id ? `s:${o.section_id}` : `d:${o.department_id}`)

function UnitDrawer({ target, departments, onClose, onSaved }) {
  // target: { mode: 'edit', unit } | { mode: 'create', type, parent }
  const isEdit = target.mode === 'edit'
  const type = isEdit ? target.unit.unit_type : target.type
  const unit = isEdit ? target.unit : null
  const label = UNIT_LABELS[type]

  const [name, setName] = useState(unit?.name ?? '')
  const [code, setCode] = useState(unit?.code ?? '')
  const [manager, setManager] = useState(unit?.manager ?? null)
  const [stamp, setStamp] = useState(null)
  const [placement, setPlacement] = useState(isEdit && type === 'office' ? officePlacement(unit) : '')
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('name', name)
      if (type === 'department' || type === 'office') fd.append('code', code)
      fd.append('manager_id', manager?.id ?? '')
      if (stamp) fd.append('stamp', stamp)

      if (isEdit) {
        // Laravel does not parse multipart PATCH bodies; spoof the method.
        fd.append('_method', 'PATCH')
        if (type === 'office' && placement !== officePlacement(unit)) {
          const [kind, id] = placement.split(':')
          if (kind === 's') fd.append('section_id', id)
          else { fd.append('section_id', ''); fd.append('department_id', id) }
        }
        await api.post(unitPath(type, unit.id), fd)
      } else {
        if (type === 'section') fd.append('department_id', target.parent.id)
        if (type === 'office') {
          fd.append(target.parent.unit_type === 'department' ? 'department_id' : 'section_id', target.parent.id)
        }
        const base = { department: '/admin/departments', section: '/admin/sections', office: '/admin/offices' }[type]
        await api.post(base, fd)
      }
      onSaved(isEdit ? `تم تعديل ${label}` : `تم إنشاء ${label}`)
    } catch (e) {
      setError(formError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      busy={saving || confirming}
      eyebrow={isEdit ? `تعديل ${label}` : `إضافة ${label}`}
      title={isEdit ? unit.name : `${label} جديد${type === 'department' ? 'ة' : ''}`}
      subtitle={target.parent ? `تابع لـ: ${target.parent.name}` : 'لكل وحدة مدير معتمد وختم رسمي خاص بها.'}
      onClose={onClose}
      footer={<>
        <ErrorBar error={error} />
        <div className="sn-drawer-actions">
          <Button onClick={save} disabled={saving}>{saving ? '...' : isEdit ? 'حفظ التعديلات' : <><Plus size={15} /> إنشاء</>}</Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
        </div>
      </>}
    >
      <Field label="الاسم">
        <input className="sn-input" value={name} onChange={e => setName(e.target.value)} />
      </Field>
      {(type === 'department' || type === 'office') && (
        <Field label="الرمز" hint={type === 'department' ? 'رمز فريد للإدارة، يُستخدم في ترقيم المستندات.' : 'اختياري.'}>
          <input className="sn-input" dir="ltr" style={{ textAlign: 'right' }} value={code ?? ''} onChange={e => setCode(e.target.value)} />
        </Field>
      )}
      {isEdit && type === 'office' && (
        <Field label="يتبع لـ" hint="قسم، أو الإدارة مباشرة بلا قسم. ينتقل أعضاء المكتب معه، ويتبع مديره مدير القسم أو مدير الإدارة.">
          <select className="sn-input" value={placement} onChange={e => setPlacement(e.target.value)}>
            {departments.map(d => (
              <optgroup key={d.id} label={d.name}>
                <option value={`d:${d.id}`}>{d.name} — مباشرة، بلا قسم</option>
                {(d.sections ?? []).map(s => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
      )}
      <Field
        label="المدير المعتمد"
        hint="المدير المعتمد وحده يستطيع اعتماد المستندات بختم هذه الوحدة. لا يمكن أن يدير الشخص أكثر من وحدة واحدة."
      >
        <ManagerPicker value={manager} onChange={setManager} />
      </Field>
      <Field
        label="الختم الرسمي"
        hint="إذا لم يُرفع ختم، لن يتمكن مدير الوحدة من الاعتماد — ولا يُستخدم ختم الوحدة الأعلى بدلاً منه."
      >
        <StampField
          unit={unit} file={stamp} onFile={setStamp} onConfirming={setConfirming}
          onDeleted={() => onSaved('تم حذف الختم', true)}
        />
      </Field>
    </Drawer>
  )
}

// ── Unit roles drawer ─────────────────────────────────────────────────────────

function RolesDrawer({ unit, roles, onClose, onSaved }) {
  const [selected, setSelected] = useState(null) // { [roleKey]: { scope, include_sub_units } }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get(`/admin/units/${unit.unit_type}/${unit.id}/roles`)
      .then(res => setSelected(Object.fromEntries((res.data.roles ?? []).map(r => [r.role, r]))))
      .catch(e => { setError(extractErrorMessage(e)); setSelected({}) })
  }, [unit])

  const toggle = key => setSelected(s => {
    const next = { ...s }
    if (next[key]) delete next[key]
    else next[key] = { role: key, scope: 'organization', include_sub_units: true }
    return next
  })
  const set = (key, field, value) => setSelected(s => ({ ...s, [key]: { ...s[key], [field]: value } }))

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      await api.put(`/admin/units/${unit.unit_type}/${unit.id}/roles`, { roles: Object.values(selected) })
      onSaved('تم حفظ صلاحيات الوحدة')
    } catch (e) {
      setError(formError(e))
    } finally {
      setSaving(false)
    }
  }

  const isGm = unit.unit_type === 'general_management'

  return (
    <Drawer
      busy={saving}
      eyebrow={`صلاحيات ${UNIT_LABELS[unit.unit_type]}`}
      title={unit.name}
      subtitle="الأدوار التي يرثها كل أعضاء هذه الوحدة. يمكن تخصيص صلاحيات أي مستخدم بعينه (منح أو حجب) من صفحة الأشخاص والصلاحيات."
      onClose={onClose}
      footer={<>
        <ErrorBar error={error} />
        <div className="sn-drawer-actions">
          <Button onClick={save} disabled={!selected || saving}>{saving ? '...' : 'حفظ الصلاحيات'}</Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
        </div>
      </>}
    >
      {!selected ? <p className="sn-muted">جارٍ التحميل...</p> : roles.map(role => {
        const entry = selected[role.key]
        return (
          <div key={role.key} className={`sn-rolecard ${entry ? 'is-on' : ''}`}>
            <label>
              <input type="checkbox" checked={Boolean(entry)} onChange={() => toggle(role.key)} />
              <span>
                <b>{role.name_ar ?? role.name}</b>
                <small>{(role.permissions ?? []).map(p => p.key).join(' · ')}</small>
              </span>
            </label>
            {entry && (
              <div className="sn-rolecard-opts">
                {!isGm && (
                  <select className="sn-input" value={entry.scope} onChange={e => set(role.key, 'scope', e.target.value)}
                    style={{ height: 34, width: 'auto', fontSize: 12 }}>
                    <option value="organization">النطاق: الشركة كاملة</option>
                    <option value="unit">النطاق: هذه الوحدة فقط</option>
                  </select>
                )}
                {unit.unit_type !== 'office' && (
                  <label>
                    <input type="checkbox" checked={entry.include_sub_units !== false}
                      onChange={e => set(role.key, 'include_sub_units', e.target.checked)} />
                    تشمل أعضاء الوحدات التابعة
                  </label>
                )}
              </div>
            )}
          </div>
        )
      })}
    </Drawer>
  )
}

// ── Chart + table ─────────────────────────────────────────────────────────────

/** The top of the tree: the general management and its departments, each one a way into the table below. */
function OrgChart({ gm, departments, focus, onFocus }) {
  return (
    <div className="sn-orgchart">
      <div className="sn-orgunit is-root"><Crown size={15} aria-hidden="true" /> {gm.name}</div>
      {departments.length > 0 && (
        <>
          <div className="sn-orgline" aria-hidden="true" />
          <div className="sn-orgbar" aria-hidden="true" />
          <div className="sn-orgkids">
            {departments.map(d => (
              <button
                key={d.id} type="button" className="sn-orgunit" aria-pressed={String(d.id) === focus}
                title={`${(d.sections_count ?? d.sections?.length ?? 0)} أقسام`}
                onClick={() => onFocus(String(d.id) === focus ? '' : String(d.id))}
              >
                <Building2 size={14} aria-hidden="true" /> {d.name}
                <small className="sn-orgcount">{(d.sections_count ?? d.sections?.length ?? 0).toLocaleString('ar-EG')}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function UnitRow({ unit, parent, depth, expanded, onToggle, hasChildren, onEdit, onRoles, onAdd, onAddOffice }) {
  const Icon = UNIT_ICONS[unit.unit_type]
  const hasStamp = Boolean(unit.stamp)
  return (
    <tr>
      <td>
        <div className="sn-person" style={{ paddingInlineStart: depth * 22 }}>
          <button
            type="button" className="sn-treetoggle" onClick={onToggle} disabled={!hasChildren}
            aria-expanded={hasChildren ? expanded : undefined}
            aria-label={expanded ? 'طيّ الوحدات التابعة' : 'عرض الوحدات التابعة'}
            style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
          >
            {expanded ? <ChevronDown size={15} /> : <ChevronLeft size={15} />}
          </button>
          <span className={`sn-tile sn-tone-${UNIT_TONES[unit.unit_type]}`} style={{ width: 32, height: 32, borderRadius: 9 }} aria-hidden="true">
            <Icon size={15} />
          </span>
          <div className="sn-titlecell is-nowrap">
            <b>{unit.name}</b>
            {unit.code && <small className="mono">{unit.code}</small>}
          </div>
        </div>
      </td>
      <td><span className={`sn-pill sn-pill-icon sn-tone-${UNIT_TONES[unit.unit_type]}`}>{UNIT_LABELS[unit.unit_type]}</span></td>
      <td>{parent ? <span style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{parent}</span> : <span className="sn-muted">—</span>}</td>
      <td>
        {unit.manager
          ? <PersonCell name={unit.manager.name} sub={unit.manager.email} />
          : <span className="sn-pill sn-pill-icon sn-tone-rose"><UserRound size={11} aria-hidden="true" /> بدون مدير معتمد</span>}
      </td>
      <td>
        <span className={`sn-pill sn-pill-icon ${hasStamp ? 'sn-tone-sage' : 'sn-tone-rose'}`}>
          <Stamp size={11} aria-hidden="true" /> {hasStamp ? 'ختم مرفوع' : 'بدون ختم'}
        </span>
      </td>
      <td>
        <div className="sn-rowactions">
          <IconButton label="تعديل المدير والختم" onClick={onEdit}><Pencil size={15} /></IconButton>
          <IconButton label="صلاحيات الوحدة" onClick={onRoles}><ShieldCheck size={15} /></IconButton>
          {onAdd && <IconButton label={`إضافة ${UNIT_LABELS[CHILD_TYPE[unit.unit_type]]}`} onClick={onAdd}><Plus size={15} /></IconButton>}
          {onAddOffice && (
            <IconButton label="إضافة مكتب تابع للإدارة مباشرة" onClick={onAddOffice}><DoorOpen size={15} /></IconButton>
          )}
        </div>
      </td>
    </tr>
  )
}

const COLS = ['الوحدة', 'المستوى', 'يتبع لـ', 'المسؤول', 'الختم', '']
const withType = (unit, type) => ({ ...unit, unit_type: type })

export default function OrgStructurePage() {
  const toast = useToast()
  const [gm, setGm] = useState(null)
  const [departments, setDepartments] = useState([])
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState({})
  const [focus, setFocus] = useState('') // a department id, or '' for the whole company
  const [drawer, setDrawer] = useState(null)
  const [rolesFor, setRolesFor] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // One round trip for everything, then any further department pages
      // together: each request waits its turn on a single-process server.
      const [gmRes, rolesRes, firstPage] = await Promise.all([
        api.get('/admin/general-management'),
        api.get('/admin/roles'),
        api.get('/admin/departments', { params: { page: 1 } }),
      ])
      setGm(withType(gmRes.data.general_management, 'general_management'))
      setRoles(rolesRes.data.roles ?? [])

      const last = firstPage.data.departments?.last_page ?? 1
      const rest = await Promise.all(
        Array.from({ length: last - 1 }, (_, i) => api.get('/admin/departments', { params: { page: i + 2 } })),
      )
      const all = [firstPage, ...rest].flatMap(res => res.data.departments?.data ?? [])
      all.sort((a, b) => a.name.localeCompare(b.name, 'ar'))
      setDepartments(all)
    } catch (e) {
      toast.error(extractErrorMessage(e, 'تعذّر تحميل الهيكل التنظيمي.'))
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const refresh = () => load()
    window.addEventListener('topbar:refresh', refresh)
    return () => window.removeEventListener('topbar:refresh', refresh)
  }, [load])

  const saved = (message, keepOpen = false) => {
    toast.success(message)
    if (!keepOpen) { setDrawer(null); setRolesFor(null) }
    load()
    emitSectionsChanged({ movedUsers: 0 })
  }

  const toggle = key => setOpen(o => ({ ...o, [key]: !o[key] }))

  const allSections = departments.flatMap(d => d.sections ?? [])
  const allUnits = [
    gm, ...departments, ...allSections,
    ...allSections.flatMap(s => s.offices ?? []),
    ...departments.flatMap(d => d.direct_offices ?? []),
  ].filter(Boolean)
  const counts = {
    units: allUnits.length,
    noStamp: allUnits.filter(u => !u.stamp).length,
    noManager: allUnits.filter(u => !u.manager_id).length,
  }

  const focused = focus ? departments.find(d => String(d.id) === focus) : null
  // A chosen department opens all the way down; the whole company keeps the
  // rows the admin opened.
  const isOpen = key => Boolean(focused) || Boolean(open[key])

  const rowProps = (unit, parent, depth, key, children) => ({
    unit, parent, depth, hasChildren: children > 0 && !focused, expanded: isOpen(key), onToggle: () => toggle(key),
    onEdit: () => setDrawer({ mode: 'edit', unit }),
    onRoles: () => setRolesFor(unit),
    onAdd: CHILD_TYPE[unit.unit_type] ? () => setDrawer({ mode: 'create', type: CHILD_TYPE[unit.unit_type], parent: unit }) : null,
    onAddOffice: unit.unit_type === 'department' ? () => setDrawer({ mode: 'create', type: 'office', parent: unit }) : null,
  })

  const deptRows = d => {
    const dept = withType(d, 'department')
    const dKey = `d${d.id}`
    const depth = focused ? 0 : 1
    const rows = [
      <UnitRow key={dKey} {...rowProps(dept, gm?.name, depth, dKey, (d.sections?.length ?? 0) + (d.direct_offices?.length ?? 0))} />,
    ]
    if (!isOpen(dKey)) return rows
    for (const o of d.direct_offices ?? []) {
      rows.push(<UnitRow key={`o${o.id}`} {...rowProps(withType(o, 'office'), d.name, depth + 1, `o${o.id}`, 0)} />)
    }
    for (const s of d.sections ?? []) {
      const sKey = `s${s.id}`
      rows.push(<UnitRow key={sKey} {...rowProps(withType(s, 'section'), d.name, depth + 1, sKey, s.offices?.length ?? 0)} />)
      if (isOpen(sKey)) {
        for (const o of s.offices ?? []) {
          rows.push(<UnitRow key={`o${o.id}`} {...rowProps(withType(o, 'office'), s.name, depth + 2, `o${o.id}`, 0)} />)
        }
      }
    }
    return rows
  }

  const n = v => String(v).padStart(2, '0')
  const ar = v => v.toLocaleString('ar-EG')
  const focusedOffices = focused
    ? (focused.direct_offices?.length ?? 0) + (focused.sections ?? []).reduce((c, s) => c + (s.offices?.length ?? 0), 0)
    : 0

  return (
    <Page>
      <PageHeader
        title="الهيكل التنظيمي"
        subtitle="المدير العام ← الإدارة ← القسم ← المكتب، ويمكن أن يتبع المكتب للإدارة مباشرة. لكل وحدة مدير معتمد وختم رسمي لا يستخدمه غيره، وصلاحيات يرثها أعضاؤها."
        actions={<Button onClick={() => setDrawer({ mode: 'create', type: 'department' })}><Plus size={15} /> إضافة إدارة</Button>}
      />

      <div className="sn-metricgrid">
        <MetricCard icon={Network} tone="sage" label="الوحدات التنظيمية" loading={loading} value={n(counts.units)} />
        <MetricCard icon={Building2} tone="sky" label="الإدارات" loading={loading} value={n(departments.length)} sub={`${ar(allSections.length)} قسماً`} />
        <MetricCard icon={Stamp} tone="rose" label="وحدات بدون ختم" loading={loading} value={n(counts.noStamp)} />
        <MetricCard icon={UserRound} tone="sand" label="وحدات بدون مدير معتمد" loading={loading} value={n(counts.noManager)} />
      </div>

      <div style={{ display: 'grid', gap: 14 }}>
        <TableCard
          title="الهيكل التنظيمي"
          subtitle={loading ? ' ' : `${ar(departments.length)} إدارات · ${ar(allSections.length)} قسماً`}
          action={(
            <FilterSelect label="الإدارة" value={focus} onChange={setFocus}>
              <option value="">كل الإدارات</option>
              {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </FilterSelect>
          )}
        >
          {loading || !gm
            ? <div className="sn-orgchart"><p className="sn-muted">{loading ? 'جارٍ التحميل...' : 'تعذّر تحميل الهيكل التنظيمي.'}</p></div>
            : <OrgChart gm={gm} departments={departments} focus={focus} onFocus={setFocus} />}
        </TableCard>

        <TableCard
          title={focused ? `وحدات ${focused.name}` : 'كل الوحدات'}
          subtitle={focused
            ? `${ar(focused.sections?.length ?? 0)} أقسام · ${ar(focusedOffices)} مكاتب`
            : 'افتح الإدارة لعرض أقسامها ومكاتبها، أو اخترها من المخطط أعلاه.'}
        >
          {!loading && !gm ? (
            <EmptyState icon={Network} title="تعذّر تحميل الهيكل التنظيمي" />
          ) : (
            <table className="sn-table">
              <thead><tr>{COLS.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
              <tbody>
                {loading ? <SkeletonRows cols={COLS.length} /> : (
                  <>
                    {!focused && <UnitRow {...rowProps(gm, null, 0, 'gm', 0)} />}
                    {(focused ? [focused] : departments).flatMap(deptRows)}
                  </>
                )}
              </tbody>
            </table>
          )}
        </TableCard>
      </div>

      {drawer && <UnitDrawer target={drawer} departments={departments} onClose={() => setDrawer(null)} onSaved={saved} />}
      {rolesFor && <RolesDrawer unit={rolesFor} roles={roles} onClose={() => setRolesFor(null)} onSaved={saved} />}
    </Page>
  )
}
