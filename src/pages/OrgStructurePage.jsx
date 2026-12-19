import { useState, useEffect, useCallback, useRef } from 'react'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import Button from '../components/ui/Button'
import {
  Network, Building2, Layers, DoorOpen, Crown, ChevronDown, ChevronLeft,
  Pencil, ShieldCheck, Plus, Upload, Stamp, UserRound, Search, Trash2,
} from 'lucide-react'
import { emitSectionsChanged } from '../utils/dataEvents'
import { UNIT_LABELS, unitPath, fetchUnitStampUrl, extractErrorMessage } from '../components/documents/shared'
import { Field, Drawer, ErrorBar } from '../components/ui/SideDrawer'
import { inputStyle, formError } from '../components/ui/sideDrawerForm'

// The structure is General Manager → Department → Section → Office; an office
// may also sit directly under a department, with no section. Every unit
// has one designated manager and its own official stamp: only that manager may
// apply it, and no unit ever borrows a parent's stamp. Each unit also carries
// roles that all its members inherit (e.g. HR sees every employee).

const UNIT_ICONS = { general_management: Crown, department: Building2, section: Layers, office: DoorOpen }
const CHILD_TYPE = { department: 'section', section: 'office' }

// ── Small pieces ──────────────────────────────────────────────────────────────

function Pill({ ok, children, title }) {
  return (
    <span title={title} style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
      padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 700,
      background: ok ? 'var(--c-approved-bg)' : 'var(--c-rejected-bg)',
      color: ok ? 'var(--c-approved)' : 'var(--c-rejected)',
    }}>
      {children}
    </span>
  )
}

function IconBtn({ onClick, title, children }) {
  return (
    <button
      onClick={onClick} title={title}
      style={{
        width: 30, height: 30, borderRadius: 4, border: '1px solid var(--c-border)',
        background: 'var(--c-card)', color: 'var(--c-text-2)', cursor: 'pointer',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}
    >
      {children}
    </button>
  )
}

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

  return (
    <div>
      {value ? (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 4,
          border: '1.5px solid var(--c-primary)', background: 'var(--c-surface)',
        }}>
          <UserRound size={16} style={{ color: 'var(--c-primary)' }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{value.name}</div>
            <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>{value.email}</div>
          </div>
          <button onClick={() => onChange(null)} style={{ border: 0, background: 'transparent', color: 'var(--c-text-3)', cursor: 'pointer', fontFamily: 'var(--font-sans)', fontSize: 12 }}>
            إزالة
          </button>
        </div>
      ) : (
        <>
          <div style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Search size={14} style={{ color: 'var(--c-text-3)' }} />
            <input
              value={term} onChange={e => setTerm(e.target.value)} placeholder="ابحث عن مدير بالاسم أو البريد..."
              style={{ flex: 1, border: 0, outline: 0, background: 'transparent', fontFamily: 'var(--font-sans)', fontSize: 13, textAlign: 'right' }}
            />
          </div>
          <div style={{ maxHeight: 200, overflowY: 'auto', marginTop: 6, border: '1px solid var(--c-border)', borderRadius: 4 }}>
            {results.length === 0 && <div style={{ padding: 12, fontSize: 12, color: 'var(--c-text-3)' }}>لا توجد نتائج</div>}
            {results.map(u => (
              <button
                key={u.id} onClick={() => onChange(u)}
                style={{
                  display: 'block', width: '100%', textAlign: 'right', padding: '9px 12px', border: 0,
                  borderBottom: '1px solid var(--c-border)', background: 'var(--c-card)', cursor: 'pointer', fontFamily: 'var(--font-sans)',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--c-text)' }}>{u.name}</span>
                <span style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginRight: 8 }}>{u.email}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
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

function StampField({ unit, file, onFile, onDeleted }) {
  const inputRef = useRef()
  const existing = useUnitStamp(unit?.unit_type, unit?.id, unit?.stamp)
  const [deleting, setDeleting] = useState(false)
  const preview = file ? URL.createObjectURL(file) : existing

  const remove = async () => {
    if (!window.confirm('سيُحذف الختم، ولن يتمكن مدير هذه الوحدة من اعتماد المستندات أو رفضها حتى يُرفع ختم جديد. هل تريد المتابعة؟')) return
    setDeleting(true)
    try {
      await api.delete(`${unitPath(unit.unit_type, unit.id)}/stamp`)
      onDeleted()
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <div
        onClick={() => inputRef.current?.click()}
        style={{
          height: 120, borderRadius: 8, cursor: 'pointer', border: '2px dashed var(--c-border)',
          background: 'var(--c-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexDirection: 'column', gap: 6,
        }}
      >
        {preview
          ? <img src={preview} alt="" style={{ maxHeight: 96, maxWidth: '80%', objectFit: 'contain' }} />
          : <>
              <Upload size={18} style={{ color: 'var(--c-text-3)' }} />
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--c-text-2)' }}>انقر لرفع الختم الرسمي</span>
              <span style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>PNG, JPG, GIF — بحد أقصى 2MB</span>
            </>}
      </div>
      <input
        ref={inputRef} type="file" accept="image/jpeg,image/png,image/jpg,image/gif" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f) }}
      />
      <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
        {file && (
          <button type="button" onClick={() => { if (inputRef.current) inputRef.current.value = ''; onFile(null) }}
            style={{ border: 0, background: 'transparent', fontSize: 12, color: 'var(--c-text-3)', cursor: 'pointer', fontFamily: 'var(--font-sans)' }}>
            × إلغاء الصورة المختارة
          </button>
        )}
        {!file && unit?.stamp && (
          <button type="button" disabled={deleting} onClick={remove}
            style={{ border: 0, background: 'transparent', fontSize: 12, color: 'var(--c-rejected)', cursor: 'pointer', fontFamily: 'var(--font-sans)', display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <Trash2 size={12} /> حذف الختم الحالي
          </button>
        )}
      </div>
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
      eyebrow={isEdit ? `تعديل ${label}` : `إضافة ${label}`}
      title={isEdit ? unit.name : `${label} جديد${type === 'department' ? 'ة' : ''}`}
      subtitle={target.parent ? `تابع لـ: ${target.parent.name}` : 'لكل وحدة مدير معتمد وختم رسمي خاص بها.'}
      onClose={onClose}
      footer={<>
        <ErrorBar error={error} />
        <div style={{ padding: '16px 24px', display: 'flex', gap: 10 }}>
          <Button style={{ flex: 1, height: 44 }} onClick={save}>{saving ? '...' : isEdit ? 'حفظ التعديلات' : 'إنشاء'}</Button>
          <Button variant="ghost" style={{ flex: 1, height: 44 }} onClick={onClose}>إلغاء</Button>
        </div>
      </>}
    >
      <Field label="الاسم">
        <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      {(type === 'department' || type === 'office') && (
        <Field label="الرمز" hint={type === 'department' ? 'رمز فريد للإدارة، يُستخدم في ترقيم المستندات.' : 'اختياري.'}>
          <input style={{ ...inputStyle, direction: 'ltr', textAlign: 'right' }} value={code ?? ''} onChange={e => setCode(e.target.value)} />
        </Field>
      )}
      {isEdit && type === 'office' && (
        <Field label="يتبع لـ" hint="قسم، أو الإدارة مباشرة بلا قسم. ينتقل أعضاء المكتب معه، ويتبع مديره مدير القسم أو مدير الإدارة.">
          <select style={inputStyle} value={placement} onChange={e => setPlacement(e.target.value)}>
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
        <StampField unit={unit} file={stamp} onFile={setStamp} onDeleted={() => onSaved('تم حذف الختم', true)} />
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
      eyebrow={`صلاحيات ${UNIT_LABELS[unit.unit_type]}`}
      title={unit.name}
      subtitle="الأدوار التي يرثها كل أعضاء هذه الوحدة. يمكن تخصيص صلاحيات أي مستخدم بعينه (منح أو حجب) من صفحة الأشخاص والصلاحيات."
      onClose={onClose}
      footer={<>
        <ErrorBar error={error} />
        <div style={{ padding: '16px 24px', display: 'flex', gap: 10 }}>
          <Button style={{ flex: 1, height: 44 }} onClick={save} disabled={!selected}>{saving ? '...' : 'حفظ الصلاحيات'}</Button>
          <Button variant="ghost" style={{ flex: 1, height: 44 }} onClick={onClose}>إلغاء</Button>
        </div>
      </>}
    >
      {!selected ? <p style={{ fontSize: 12.5, color: 'var(--c-text-2)' }}>جارٍ التحميل...</p> : roles.map(role => {
        const entry = selected[role.key]
        return (
          <div key={role.key} style={{
            border: `1.5px solid ${entry ? 'var(--c-primary)' : 'var(--c-border)'}`, borderRadius: 6,
            padding: '12px 14px', marginBottom: 10, background: entry ? 'var(--c-surface)' : 'var(--c-card)',
          }}>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(entry)} onChange={() => toggle(role.key)} style={{ marginTop: 3 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)' }}>{role.name_ar ?? role.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 3, lineHeight: 1.6 }}>
                  {(role.permissions ?? []).map(p => p.key).join(' · ')}
                </div>
              </div>
            </label>
            {entry && (
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10, paddingRight: 24, fontSize: 12 }}>
                {!isGm && (
                  <select value={entry.scope} onChange={e => set(role.key, 'scope', e.target.value)}
                    style={{ ...inputStyle, height: 34, width: 'auto', fontSize: 12 }}>
                    <option value="organization">النطاق: الشركة كاملة</option>
                    <option value="unit">النطاق: هذه الوحدة فقط</option>
                  </select>
                )}
                {unit.unit_type !== 'office' && (
                  <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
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

// ── Tree ──────────────────────────────────────────────────────────────────────

function UnitRow({ unit, depth, expanded, onToggle, hasChildren, onEdit, onRoles, onAdd, onAddOffice }) {
  const Icon = UNIT_ICONS[unit.unit_type]
  const hasStamp = Boolean(unit.stamp)
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
      paddingInlineStart: 14 + depth * 26, borderBottom: '1px solid var(--c-border)',
      background: depth === 0 ? 'var(--c-surface)' : 'var(--c-card)', flexWrap: 'wrap',
    }}>
      <button
        onClick={onToggle} disabled={!hasChildren}
        style={{ width: 22, height: 22, border: 0, background: 'transparent', cursor: hasChildren ? 'pointer' : 'default', color: 'var(--c-text-3)', padding: 0, visibility: hasChildren ? 'visible' : 'hidden' }}
      >
        {expanded ? <ChevronDown size={15} /> : <ChevronLeft size={15} />}
      </button>
      <Icon size={16} style={{ color: 'var(--c-primary)', flexShrink: 0 }} />
      <div style={{ minWidth: 160, flex: 1 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--c-text)' }}>{unit.name}</div>
        <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>{UNIT_LABELS[unit.unit_type]}</div>
      </div>
      <Pill ok={Boolean(unit.manager)} title="المدير المعتمد">
        <UserRound size={11} /> {unit.manager?.name ?? 'بدون مدير معتمد'}
      </Pill>
      <Pill ok={hasStamp} title="الختم الرسمي">
        <Stamp size={11} /> {hasStamp ? 'ختم مرفوع' : 'بدون ختم'}
      </Pill>
      <div style={{ display: 'inline-flex', gap: 6 }}>
        <IconBtn onClick={onEdit} title="تعديل المدير والختم"><Pencil size={13} /></IconBtn>
        <IconBtn onClick={onRoles} title="صلاحيات الوحدة"><ShieldCheck size={13} /></IconBtn>
        {onAdd && <IconBtn onClick={onAdd} title={`إضافة ${UNIT_LABELS[CHILD_TYPE[unit.unit_type]]}`}><Plus size={13} /></IconBtn>}
        {onAddOffice && (
          <IconBtn onClick={onAddOffice} title="إضافة مكتب تابع للإدارة مباشرة">
            <DoorOpen size={13} /><Plus size={10} />
          </IconBtn>
        )}
      </div>
    </div>
  )
}

const withType = (unit, type) => ({ ...unit, unit_type: type })

export default function OrgStructurePage() {
  const toast = useToast()
  const [gm, setGm] = useState(null)
  const [departments, setDepartments] = useState([])
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState({})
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
    const handler = () => setDrawer({ mode: 'create', type: 'department' })
    const refresh = () => load()
    window.addEventListener('topbar:action', handler)
    window.addEventListener('topbar:refresh', refresh)
    return () => {
      window.removeEventListener('topbar:action', handler)
      window.removeEventListener('topbar:refresh', refresh)
    }
  }, [load])

  const saved = (message, keepOpen = false) => {
    toast.success(message)
    if (!keepOpen) { setDrawer(null); setRolesFor(null) }
    load()
    emitSectionsChanged({ movedUsers: 0 })
  }

  const toggle = key => setOpen(o => ({ ...o, [key]: !o[key] }))

  const allUnits = [
    gm, ...departments,
    ...departments.flatMap(d => d.sections ?? []),
    ...departments.flatMap(d => (d.sections ?? []).flatMap(s => s.offices ?? [])),
    ...departments.flatMap(d => d.direct_offices ?? []),
  ].filter(Boolean)
  const counts = {
    units: allUnits.length,
    noStamp: allUnits.filter(u => !u.stamp).length,
    noManager: allUnits.filter(u => !u.manager_id).length,
  }

  const rowProps = (unit, depth, key, children) => ({
    unit, depth, hasChildren: children > 0, expanded: Boolean(open[key]), onToggle: () => toggle(key),
    onEdit: () => setDrawer({ mode: 'edit', unit }),
    onRoles: () => setRolesFor(unit),
    onAdd: CHILD_TYPE[unit.unit_type] ? () => setDrawer({ mode: 'create', type: CHILD_TYPE[unit.unit_type], parent: unit }) : null,
    onAddOffice: unit.unit_type === 'department' ? () => setDrawer({ mode: 'create', type: 'office', parent: unit }) : null,
  })

  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 28px) 48px', maxWidth: 1180, margin: '0 auto' }}>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ margin: '0 0 5px', fontSize: 26, fontWeight: 800, color: 'var(--c-text)' }}>الهيكل التنظيمي</h1>
        <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.7 }}>
          المدير العام ← الإدارة ← القسم ← المكتب، ويمكن أن يتبع المكتب للإدارة مباشرة. لكل وحدة مدير معتمد وختم رسمي لا يستخدمه غيره، وصلاحيات يرثها أعضاؤها.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {[
            { label: 'وحدة تنظيمية', value: counts.units, Icon: Network },
            { label: 'وحدة بدون ختم', value: counts.noStamp, Icon: Stamp },
            { label: 'وحدة بدون مدير معتمد', value: counts.noManager, Icon: UserRound },
          ].map(({ label, value, Icon }) => (
            <div key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 9, background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, padding: '9px 14px' }}>
              <Icon size={15} style={{ color: 'var(--c-primary)' }} />
              <span style={{ fontSize: 17, fontWeight: 800 }}>{loading ? '…' : value}</span>
              <span style={{ fontSize: 12, color: 'var(--c-text-2)', fontWeight: 600 }}>{label}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, overflow: 'hidden', boxShadow: 'var(--sh-card)' }}>
        {loading && <div style={{ padding: 24, fontSize: 13, color: 'var(--c-text-2)' }}>جارٍ التحميل...</div>}
        {!loading && gm && (
          <>
            <UnitRow {...rowProps(gm, 0, 'gm', departments.length)} expanded hasChildren={false} />
            {departments.map(d => {
              const dept = withType(d, 'department')
              const dKey = `d${d.id}`
              return (
                <div key={dKey}>
                  <UnitRow {...rowProps(dept, 1, dKey, (d.sections?.length ?? 0) + (d.direct_offices?.length ?? 0))} />
                  {open[dKey] && (d.direct_offices ?? []).map(o => (
                    <UnitRow key={`o${o.id}`} {...rowProps(withType(o, 'office'), 2, `o${o.id}`, 0)} />
                  ))}
                  {open[dKey] && (d.sections ?? []).map(s => {
                    const sec = withType(s, 'section')
                    const sKey = `s${s.id}`
                    return (
                      <div key={sKey}>
                        <UnitRow {...rowProps(sec, 2, sKey, s.offices?.length ?? 0)} />
                        {open[sKey] && (s.offices ?? []).map(o => (
                          <UnitRow key={`o${o.id}`} {...rowProps(withType(o, 'office'), 3, `o${o.id}`, 0)} />
                        ))}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </>
        )}
      </div>

      {drawer && <UnitDrawer target={drawer} departments={departments} onClose={() => setDrawer(null)} onSaved={saved} />}
      {rolesFor && <RolesDrawer unit={rolesFor} roles={roles} onClose={() => setRolesFor(null)} onSaved={saved} />}
    </div>
  )
}
