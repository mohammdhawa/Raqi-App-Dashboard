import { useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'
import api from '../../services/api'
import Button from '../ui/Button'
import { inputStyle } from '../ui/sideDrawerForm'
import { unitGrantLabel } from '../../utils/permissionOverrides'

// The units a permission is granted over, for the permissions the catalog
// marks `unit_scopable` (attendance tracking). A unit reaches everything under
// it: a department its sections and offices, a section its offices. The
// pickers narrow down — department, then optionally a section, then
// optionally an office — and «إضافة» grants the lowest one chosen.

let departmentsRequest = null
function loadDepartments() {
  departmentsRequest ??= api.get('/attendance/departments')
    .then(res => res.data?.departments ?? [])
    .catch(error => { departmentsRequest = null; throw error })
  return departmentsRequest
}

const selectStyle = { ...inputStyle, height: 36, fontSize: 12.5 }

export default function UnitGrantsEditor({ value = [], onChange, label }) {
  const [departments, setDepartments] = useState([])
  const [officesFor, setOfficesFor] = useState({ key: '', list: [] })
  const [departmentId, setDepartmentId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [officeId, setOfficeId] = useState('')

  useEffect(() => {
    loadDepartments().then(setDepartments).catch(() => setDepartments([]))
  }, [])

  // The section's offices, or with no section the offices directly under the
  // department. Kept with the key they were fetched for, so a stale answer
  // never shows under a newer choice.
  const officesKey = departmentId ? (sectionId ? `section:${sectionId}` : `department:${departmentId}`) : ''
  useEffect(() => {
    if (!officesKey) return
    const [level, id] = officesKey.split(':')
    const params = level === 'section' ? { section_id: id } : { department_id: id, direct: 1 }
    let live = true
    api.get('/admin/offices', { params })
      .then(res => { if (live) setOfficesFor({ key: officesKey, list: res.data?.offices?.data ?? res.data?.offices ?? [] }) })
      .catch(() => { if (live) setOfficesFor({ key: officesKey, list: [] }) })
    return () => { live = false }
  }, [officesKey])
  const offices = officesKey && officesFor.key === officesKey ? officesFor.list : []

  const department = departments.find(d => String(d.id) === String(departmentId))
  const sections = department?.sections ?? []

  const chosen = officeId
    ? { scope: 'office', unit_id: Number(officeId), unit: { name: offices.find(o => String(o.id) === String(officeId))?.name } }
    : sectionId
      ? { scope: 'section', unit_id: Number(sectionId), unit: { name: sections.find(s => String(s.id) === String(sectionId))?.name } }
      : departmentId
        ? { scope: 'department', unit_id: Number(departmentId), unit: { name: department?.name } }
        : null
  const duplicate = chosen && value.some(g => g.scope === chosen.scope && Number(g.unit_id) === chosen.unit_id)

  const add = () => {
    if (!chosen || duplicate) return
    onChange([...value, chosen])
    setDepartmentId('')
    setSectionId('')
    setOfficeId('')
  }

  return (
    <div style={{ marginTop: 8, padding: 10, background: 'var(--c-surface)', border: '1px dashed var(--c-border)', borderRadius: 4 }}>
      <div style={{ fontSize: 11.5, color: 'var(--c-text-2)', marginBottom: 8, lineHeight: 1.6 }}>
        منح على وحدات محددة: يتابع حضور كل من فيها وما يتبعها، عرضاً وتصديراً فقط.
      </div>

      {value.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {value.map(g => (
            <span key={`${g.scope}:${g.unit_id}`} style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              fontSize: 11.5, fontWeight: 700, padding: '3px 6px 3px 9px', borderRadius: 999,
              background: 'var(--c-approved-bg)', color: 'var(--c-approved)',
            }}>
              {unitGrantLabel(g)}
              <button
                type="button" aria-label={`إزالة ${unitGrantLabel(g)}`}
                onClick={() => onChange(value.filter(x => x !== g))}
                style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div style={{ display: 'grid', gap: 6 }}>
        <select aria-label={`${label}: الإدارة`} value={departmentId} style={selectStyle}
          onChange={e => { setDepartmentId(e.target.value); setSectionId(''); setOfficeId('') }}>
          <option value="">الإدارة…</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label={`${label}: القسم`} value={sectionId} style={selectStyle}
          disabled={!departmentId || sections.length === 0}
          onChange={e => { setSectionId(e.target.value); setOfficeId('') }}>
          <option value="">{departmentId ? 'الإدارة كاملة' : 'القسم…'}</option>
          {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select aria-label={`${label}: المكتب`} value={officeId} style={selectStyle}
          disabled={!departmentId || offices.length === 0}
          onChange={e => setOfficeId(e.target.value)}>
          <option value="">{sectionId ? 'القسم كاملاً' : departmentId ? '— مكتب —' : 'المكتب…'}</option>
          {offices.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>
            {chosen ? `سيُمنح على ${unitGrantLabel(chosen)}` : 'اختر الإدارة، ثم القسم أو المكتب إن أردت التخصيص.'}
          </span>
          <Button size="sm" variant="ghost" onClick={add} disabled={!chosen || duplicate} title={duplicate ? 'ممنوحة مسبقاً' : undefined}>
            <Plus size={13} /> إضافة
          </Button>
        </div>
      </div>
    </div>
  )
}
