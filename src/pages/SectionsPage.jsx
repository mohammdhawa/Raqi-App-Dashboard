import { useState, useEffect, useCallback, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import {
  Layers, Users, Pencil, Trash2, Upload, Building2, Eye, ImageOff, AlertTriangle, Plus, Stamp,
} from 'lucide-react'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import FormDialog from '../components/ui/FormDialog'
import { Drawer, ErrorBar, Field } from '../components/ui/SideDrawer'
import { MetricCard } from '../components/ui/sunaa'
import { useDebounced } from '../components/ui/usePagedList'
import {
  Page, PageHeader, Toolbar, SearchField, FilterSelect, TableCard, TableFoot, EmptyState, PersonCell,
  SkeletonRows, IconButton,
} from '../components/ui/page'
import { emitSectionsChanged } from '../utils/dataEvents'
import { movedUsersMessage } from '../utils/adminForms'
import { fetchSectionStampUrl, extractErrorMessage } from '../components/documents/shared'

// ── Stamp image ───────────────────────────────────────────────────────────────

/**
 * Loads a section's current stamp. `section.stamp` is a storage path, not an
 * address an <img> can load, so it only tells us whether there is a stamp (and,
 * since every upload gets a new path, when it changed). The image itself comes
 * from the authorized API route.
 */
function useStampImage(section) {
  const id   = section?.id
  const path = section?.stamp ?? null
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!path) return undefined
    let active = true
    let objectUrl = null

    fetchSectionStampUrl(id)
      .then(url => {
        if (!active) { URL.revokeObjectURL(url); return }
        objectUrl = url
        setResult({ path, url })
      })
      .catch(() => { if (active) setResult({ path, failed: true }) })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id, path])

  const current = path && result?.path === path ? result : null
  return {
    url:     current?.url ?? null,
    loading: Boolean(path) && !current,
    failed:  Boolean(current?.failed),
  }
}

// ── Stamp preview modal ───────────────────────────────────────────────────────

function StampPreviewModal({ section, onClose, onReplace, onDeleted }) {
  const hasStamp = Boolean(section.stamp)
  const stamp = useStampImage(section)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting]     = useState(false)
  const [error, setError]           = useState('')

  const handleDelete = async () => {
    if (deleting) return
    setDeleting(true)
    setError('')
    try {
      await api.delete(`/admin/sections/${section.id}/stamp`)
      onDeleted()
    } catch (e) {
      setError(extractErrorMessage(e, 'تعذّر حذف الختم. يرجى المحاولة مرة أخرى.'))
      setDeleting(false)
    }
  }

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <FormDialog
      icon={Stamp} title={`ختم ${section.name}`} onClose={onClose} busy={deleting} width={400}
      footer={confirming ? (
        <>
          <Button variant="solidDanger" disabled={deleting} onClick={handleDelete}>{deleting ? '...' : 'تأكيد الحذف'}</Button>
          <Button variant="ghost" disabled={deleting} onClick={() => setConfirming(false)}>إلغاء</Button>
        </>
      ) : (
        <>
          <Button onClick={onReplace}><Upload size={14} /> {hasStamp ? 'استبدال الختم' : 'رفع ختم'}</Button>
          {hasStamp && <Button variant="ghost" className="sn-btn-reject" onClick={() => setConfirming(true)}><Trash2 size={14} /> حذف الختم</Button>}
        </>
      )}
    >
      <div className="sn-stampview">
        {stamp.url ? (
          <img src={stamp.url} alt={`ختم ${section.name}`} />
        ) : stamp.loading ? (
          <p className="sn-muted">جارٍ تحميل الختم...</p>
        ) : (
          <div style={{ textAlign: 'center', color: 'var(--c-text-3)' }}>
            <ImageOff size={26} style={{ marginBottom: 8 }} />
            <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: 'var(--c-text-2)' }}>
              {stamp.failed ? 'تعذّر تحميل صورة الختم' : 'لم يتم رفع ختم لهذا القسم بعد'}
            </p>
          </div>
        )}
      </div>
      {confirming && (
        <div className="sn-note is-error" style={{ marginTop: 14, fontWeight: 400 }}>
          <AlertTriangle size={14} />
          <span>
            سيُحذف الختم نهائياً، و<strong>لن يتمكن موظفو هذا القسم من اعتماد المستندات أو رفضها</strong> حتى
            يُرفع ختم جديد. كما سيختفي الختم من قرارات القسم السابقة على المستندات التي لم يكتمل اعتمادها بعد.
          </span>
        </div>
      )}
      {error && <div className="sn-note is-error" role="alert" style={{ marginTop: 10 }}><AlertTriangle size={14} /><span>{error}</span></div>}
    </FormDialog>
  )
}

// ── Stamp upload zone ─────────────────────────────────────────────────────────

function StampUpload({ file, existing, onChange }) {
  const inputRef = useRef()
  const [dragOver, setDragOver] = useState(false)
  const preview = file ? URL.createObjectURL(file) : existing.url

  const handleDrop = e => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files?.[0]
    if (f && f.type.startsWith('image/')) onChange(f)
  }

  return (
    <div>
      <div
        role="button" tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`sn-dropzone ${dragOver ? 'is-over' : ''}`}
      >
        {preview ? (
          <img src={preview} alt="" style={{ maxHeight: 76, maxWidth: '80%', objectFit: 'contain' }} />
        ) : (
          <>
            <span className="sn-tile sn-tone-muted" aria-hidden="true"><Upload size={16} /></span>
            <div style={{ textAlign: 'center' }}>
              <b style={{ display: 'block', fontSize: 12.5, color: 'var(--c-text-2)' }}>اسحب وأفلت أو انقر للرفع</b>
              <small className="sn-muted">PNG, JPG, GIF — بحد أقصى 2MB</small>
            </div>
          </>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/jpg,image/gif"
        style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) onChange(f) }}
      />
      {!file && (existing.url || existing.loading || existing.failed) && (
        <div className="sn-field-hint">
          {existing.url ? 'هذا هو الختم الحالي — انقر عليه أو أفلت صورة جديدة لاستبداله.'
            : existing.loading ? 'جارٍ تحميل الختم الحالي...'
              : 'تعذّر تحميل صورة الختم الحالي، ويمكنك رفع صورة بديلة.'}
        </div>
      )}
      {/* Only undoes the new pick. Deleting the saved stamp is in the preview modal. */}
      {file && (
        <button
          type="button" className="sn-linkbtn"
          onClick={() => {
            // Otherwise picking the same file again would not fire onChange.
            if (inputRef.current) inputRef.current.value = ''
            onChange(null)
          }}
        >
          × إلغاء الصورة المختارة
        </button>
      )}
    </div>
  )
}

// ── Section Drawer (create + edit) ────────────────────────────────────────────

function SectionDrawer({ mode, section, departments, onClose, onSave }) {
  const isEdit = mode === 'edit'

  const initialDepartmentId = section?.department?.id ?? ''
  const [form, setForm] = useState({
    department_id: initialDepartmentId,
    name:          section?.name ?? '',
    stamp:         null,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const currentStamp = useStampImage(section)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Moving a section carries its members: PATCH /admin/sections/{section}
  // rewrites `users.department_id` for everyone in it, in one transaction, and
  // reports how many rows it touched. It cascades rather than refusing because
  // the members of a section are by definition in that section's department —
  // but that is not obvious from a department dropdown, so it is spelled out
  // before the save rather than explained afterwards.
  const departmentMoved = isEdit
    && String(form.department_id) !== String(initialDepartmentId)
    && form.department_id !== ''
  const memberCount = section?.users_count ?? 0

  const handleSubmit = async () => {
    if (saving) return
    setError('')
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('department_id', form.department_id)
      fd.append('name', form.name)
      if (form.stamp instanceof File) fd.append('stamp', form.stamp)

      let res
      if (isEdit) {
        // Laravel doesn't parse multipart bodies on PATCH/PUT requests, so the
        // stamp file would be silently dropped — spoof the method via POST instead.
        fd.append('_method', 'PATCH')
        res = await api.post(`/admin/sections/${section.id}`, fd)
      } else {
        res = await api.post('/admin/sections', fd)
      }
      // `moved_users` is 0 for a rename or an unchanged department, which is
      // what keeps a plain edit from reporting itself as a move.
      onSave({ movedUsers: Number(res?.data?.moved_users ?? 0) })
    } catch (e) {
      const errs = e.response?.data?.errors
      setError(errs
        ? Object.values(errs).flat().join(' — ')
        : e.response?.data?.message ?? 'حدث خطأ. يرجى المحاولة مرة أخرى.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      busy={saving}
      eyebrow={isEdit ? 'تعديل قسم' : 'إضافة قسم'}
      title={isEdit ? 'تعديل القسم' : 'إضافة قسم'}
      subtitle={isEdit ? 'عدّل بيانات القسم أو استبدل ختمه الرسمي.' : 'حدّد الإدارة واسم القسم وارفع ختمه الرسمي.'}
      onClose={onClose}
      footer={(
        <>
          <ErrorBar error={error} />
          <div className="sn-drawer-actions">
            <Button onClick={handleSubmit} disabled={saving}>
              {saving ? '...' : isEdit ? 'حفظ التعديلات' : <><Plus size={15} /> إنشاء القسم</>}
            </Button>
            <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
          </div>
        </>
      )}
    >
      <div className="sn-formsection" style={{ marginTop: 0 }}><Building2 size={15} aria-hidden="true" /> بيانات القسم</div>

      <Field label="الإدارة *">
        <select className="sn-input" value={form.department_id} onChange={e => set('department_id', e.target.value)}>
          <option value="">اختر الإدارة</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </Field>

      {departmentMoved && (
        <div className="sn-note is-warn" style={{ marginTop: -4, marginBottom: 15 }}>
          <AlertTriangle size={14} />
          <span>
            سيتم نقل القسم إلى الإدارة الجديدة، وسيُنقل معه <strong>جميع الموظفين المرتبطين به</strong>
            {memberCount > 0 && <> (<strong>{memberCount}</strong> موظفاً حالياً)</>} إلى الإدارة نفسها.
          </span>
        </div>
      )}

      <Field label="اسم القسم *">
        <input
          className="sn-input" placeholder="مثال: الاستشارات القانونية"
          value={form.name} onChange={e => set('name', e.target.value)}
        />
      </Field>

      <div className="sn-formsection"><Upload size={15} aria-hidden="true" /> ختم القسم</div>

      <StampUpload
        file={form.stamp instanceof File ? form.stamp : null}
        existing={currentStamp}
        onChange={f => set('stamp', f)}
      />
    </Drawer>
  )
}

// ── Delete Section Modal ──────────────────────────────────────────────────────

function DeleteSectionModal({ section, onClose, onDeleted }) {
  const [blockedUsers, setBlockedUsers] = useState(null)

  const handleDelete = async () => {
    try {
      await api.delete(`/admin/sections/${section.id}`)
      onDeleted()
    } catch (e) {
      if (e.response?.status === 422) {
        setBlockedUsers(section.users_count ?? 0)
        return
      }
      throw new Error(e.response?.data?.message ?? 'تعذّر حذف القسم، حاول مرة أخرى.', { cause: e })
    }
  }

  const chip = (
    <div style={{ marginTop: 12 }}>
      <span className="sn-pill sn-pill-icon sn-tone-muted"><Layers size={12} aria-hidden="true" /> {section.name}</span>
    </div>
  )

  if (blockedUsers != null) {
    return (
      <ConfirmDialog
        key="blocked" tone="primary" icon={AlertTriangle} title="لا يمكن حذف القسم"
        confirmLabel="حسناً" cancelLabel="إغلاق"
        onConfirm={onClose} onClose={onClose}
      >
        يجب أولاً نقل الموظفين المرتبطين بهذا القسم أو إزالتهم قبل أن تتمكن من حذفه.
        {chip}
        <div style={{ marginTop: 8 }}>
          <span className="sn-pill sn-pill-icon sn-tone-sand"><Users size={11} aria-hidden="true" /> {blockedUsers} موظفاً مرتبطاً</span>
        </div>
      </ConfirmDialog>
    )
  }

  return (
    <ConfirmDialog
      key="confirm" icon={Trash2} title="حذف القسم؟" confirmLabel="حذف نهائي"
      onConfirm={handleDelete} onClose={onClose}
    >
      سيتم حذف هذا القسم نهائياً وإزالة ختمه. لا يمكن التراجع عن هذا الإجراء.
      {chip}
    </ConfirmDialog>
  )
}

// ── Section Row ───────────────────────────────────────────────────────────────

function SectionRow({ section, onEdit, onDelete, onPreview }) {
  const hasStamp = Boolean(section.stamp)
  return (
    <tr>
      <td>
        <div className="sn-titlecell">
          <b>{section.name}</b>
          {section.code && <small className="mono">{section.code}</small>}
        </div>
      </td>
      <td>
        {section.department
          ? <span className="sn-pill sn-pill-icon sn-tone-muted"><Building2 size={11} aria-hidden="true" /> {section.department.name}</span>
          : <span className="sn-muted">—</span>}
      </td>
      <td>
        {section.manager
          ? <PersonCell name={section.manager.name} sub={section.manager.email} />
          : <span className="sn-muted">لم يُحدَّد</span>}
      </td>
      <td className="is-center"><span className="sn-num">{section.users_count ?? 0}</span></td>
      <td>
        <span className={`sn-pill ${hasStamp ? 'sn-tone-sage' : 'sn-tone-muted'}`}>{hasStamp ? 'مرفوع' : 'بدون ختم'}</span>
      </td>
      <td>
        <div className="sn-rowactions">
          <IconButton label={hasStamp ? 'معاينة الختم' : 'لا يوجد ختم لمعاينته'} onClick={onPreview}><Eye size={15} /></IconButton>
          <IconButton label="تعديل القسم" onClick={onEdit}><Pencil size={15} /></IconButton>
          <IconButton label="حذف القسم" tone="danger" onClick={onDelete}><Trash2 size={15} /></IconButton>
        </div>
      </td>
    </tr>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

const TABLE_COLS = [
  { label: 'القسم' }, { label: 'الإدارة' }, { label: 'المسؤول' },
  { label: 'الموظفون', center: true }, { label: 'حالة الختم' }, { label: '' },
]

export default function SectionsPage() {
  const toast = useToast()
  const [sections, setSections]     = useState([])
  const [departments, setDepts]     = useState([])
  // Whether `departments` is every department (one page of them), so the
  // sections nested in it are every section.
  const [deptsComplete, setDeptsComplete] = useState(null)
  const [loading, setLoading]       = useState(true)
  const [page, setPage]             = useState(1)
  const [lastPage, setLastPage]     = useState(1)
  const [total, setTotal]           = useState(0)
  const [searchInput, setSearchInput] = useState('')
  const search = useDebounced(searchInput)
  const [searchParams] = useSearchParams()
  const [deptFilter, setDeptFilter] = useState(
    () => searchParams.get('department_id') ?? ''
  )
  const [drawer, setDrawer]         = useState(null)
  const [deleteTarget, setDel]      = useState(null)
  const [previewTarget, setPreview] = useState(null)

  // ── API ────────────────────────────────────────────────────────────────────

  const fetchSections = useCallback(async (targetPage = page) => {
    setLoading(true)
    try {
      const params = { page: targetPage }
      if (search)     params.search        = search
      if (deptFilter) params.department_id = deptFilter
      const res = await api.get('/admin/sections', { params })
      const pag = res.data.sections
      const list = pag?.data ?? (Array.isArray(pag) ? pag : [])
      setSections(list)
      setPage(pag?.current_page ?? targetPage)
      setLastPage(pag?.last_page ?? 1)
      setTotal(pag?.total ?? list.length)
    } catch {
      setSections([])
    } finally {
      setLoading(false)
    }
  }, [search, deptFilter, page])

  const fetchDepts = useCallback(async () => {
    try {
      const res = await api.get('/admin/departments')
      const raw = res.data.departments
      setDepts(raw?.data ?? (Array.isArray(raw) ? raw : []))
      setDeptsComplete((raw?.last_page ?? 1) <= 1)
    } catch { setDeptsComplete(false) }
  }, [])

  useEffect(() => {
    setPage(1)
    fetchSections(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, deptFilter])

  useEffect(() => { fetchSections(page) }, [page]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { fetchDepts() }, [fetchDepts])

  // Topbar refresh button
  useEffect(() => {
    const handler = () => { fetchSections(page); fetchDepts() }
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchSections, fetchDepts, page])

  // ── Derived metrics ────────────────────────────────────────────────────────
  // The sections listing is paged and has no totals, but the departments
  // listing nests every section (stamp, manager, member count). While all the
  // departments fit on its one page, the figures come from there, for the
  // chosen department or the whole company; otherwise from the page on screen.
  const scoped = deptsComplete
    ? departments.filter(d => !deptFilter || String(d.id) === String(deptFilter)).flatMap(d => d.sections ?? [])
    : sections
  const stampsUploaded = scoped.filter(s => s.stamp).length
  const managed        = scoped.filter(s => s.manager_id ?? s.manager).length
  const members        = scoped.reduce((n, s) => n + (s.users_count ?? 0), 0)
  const partial        = !deptsComplete && lastPage > 1
  const metricsLoading = deptsComplete == null || (!deptsComplete && loading)

  const handleSave = (result) => {
    const wasEdit = drawer?.mode === 'edit'
    const moved   = Number(result?.movedUsers ?? 0)

    toast.success(moved > 0
      ? movedUsersMessage(moved)
      : wasEdit ? 'تم تعديل القسم بنجاح' : 'تم إنشاء القسم بنجاح')

    setDrawer(null)
    fetchSections(page)
    fetchDepts()
    // Anything derived from a department is now stale: the users listing, and
    // the department → sections mappings behind the attendance/leave filters.
    emitSectionsChanged({ movedUsers: moved })
  }

  const handleDeleted = () => {
    toast.success('تم حذف القسم بنجاح')
    setDel(null)
    fetchSections(page)
    fetchDepts()
    emitSectionsChanged({ movedUsers: 0 })
  }

  const handleStampDeleted = () => {
    toast.success('تم حذف الختم بنجاح')
    setPreview(null)
    fetchSections(page)
    fetchDepts()
  }

  const handleRowEdit = section => setDrawer({ mode: 'edit', section })
  const filtered = Boolean(search || deptFilter)
  const pageNote = partial ? 'في هذه الصفحة' : undefined

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Page>
      <PageHeader
        title="الأقسام"
        subtitle="الأقسام التابعة للإدارات، ولكل قسم مسؤوله وختمه الرسمي المعتمد على المستندات."
        actions={<Button onClick={() => setDrawer({ mode: 'create' })}><Plus size={15} /> إضافة قسم</Button>}
      />

      <div className="sn-metricgrid">
        <MetricCard icon={Layers} tone="sage" label={filtered ? 'أقسام مطابقة' : 'الأقسام'} loading={loading} value={String(total).padStart(2, '0')} />
        <MetricCard icon={Stamp} tone="sand" label="أختام مرفوعة" loading={metricsLoading} value={String(stampsUploaded).padStart(2, '0')} sub={pageNote} />
        <MetricCard icon={Users} tone="sky" label="الموظفون" loading={metricsLoading} value={String(members).padStart(2, '0')} sub={pageNote} />
        <MetricCard icon={Building2} tone="lav" label="أقسام لها مسؤول" loading={metricsLoading} value={String(managed).padStart(2, '0')} sub={pageNote} />
      </div>

      <Toolbar>
        <SearchField value={searchInput} onChange={setSearchInput} placeholder="ابحث باسم القسم" />
        <FilterSelect label="الإدارة" value={deptFilter} onChange={setDeptFilter}>
          <option value="">كل الإدارات</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </FilterSelect>
      </Toolbar>

      <TableCard
        title="قائمة الأقسام"
        subtitle={loading ? ' ' : `${total.toLocaleString('ar-EG')} قسماً`}
        footer={sections.length > 0 && (
          <TableFoot shown={sections.length} total={total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        {!loading && sections.length === 0 ? (
          <EmptyState icon={Layers} title={filtered ? 'لا توجد نتائج مطابقة' : 'لا توجد أقسام بعد'} />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>{TABLE_COLS.map((c, i) => <th key={i} className={c.center ? 'is-center' : undefined}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={TABLE_COLS.length} />
                : sections.map(s => (
                    <SectionRow
                      key={s.id} section={s}
                      onEdit={() => handleRowEdit(s)}
                      onDelete={() => setDel(s)}
                      onPreview={() => setPreview(s)}
                    />
                  ))}
            </tbody>
          </table>
        )}
      </TableCard>

      {drawer && (
        <SectionDrawer
          mode={drawer.mode} section={drawer.section} departments={departments}
          onClose={() => setDrawer(null)} onSave={handleSave}
        />
      )}
      {deleteTarget && (
        <DeleteSectionModal section={deleteTarget} onClose={() => setDel(null)} onDeleted={handleDeleted} />
      )}
      {previewTarget && (
        <StampPreviewModal
          section={previewTarget}
          onClose={() => setPreview(null)}
          onReplace={() => { handleRowEdit(previewTarget); setPreview(null) }}
          onDeleted={handleStampDeleted}
        />
      )}
    </Page>
  )
}
