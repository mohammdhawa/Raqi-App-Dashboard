import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import { Layers, Building2, Users, Pencil, Trash2, AlertTriangle, Plus, UserRound } from 'lucide-react'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { Drawer, ErrorBar, Field } from '../components/ui/SideDrawer'
import { MetricCard } from '../components/ui/sunaa'
import { useDebounced } from '../components/ui/usePagedList'
import {
  Page, PageHeader, Toolbar, SearchField, TableCard, TableFoot, EmptyState, PersonCell, SkeletonRows, IconButton,
} from '../components/ui/page'

const TONES = ['sage', 'sand', 'sky', 'lav', 'rose']

// ── Dept Drawer (create + edit) ───────────────────────────────────────────────

function DeptDrawer({ mode, dept, onClose, onSave }) {
  const isEdit = mode === 'edit'
  const [form, setForm] = useState({ name: dept?.name ?? '', code: dept?.code ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async () => {
    setError('')
    setSaving(true)
    try {
      if (isEdit) {
        await api.patch(`/admin/departments/${dept.id}`, form)
      } else {
        await api.post('/admin/departments', form)
      }
      onSave()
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
      eyebrow={isEdit ? 'تعديل إدارة' : 'إضافة إدارة'}
      title={isEdit ? 'تعديل الإدارة' : 'إضافة إدارة'}
      subtitle={isEdit ? 'عدّل اسم الإدارة أو رمزها المرجعي.' : 'أدخل اسم الإدارة ورمزها المرجعي الفريد.'}
      onClose={onClose}
      footer={(
        <>
          <ErrorBar error={error} />
          <div className="sn-drawer-actions">
            <Button onClick={handleSubmit} disabled={saving}>
              {saving ? '...' : isEdit ? 'حفظ التعديلات' : <><Plus size={15} /> إنشاء الإدارة</>}
            </Button>
            <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
          </div>
        </>
      )}
    >
      <div className="sn-formsection" style={{ marginTop: 0 }}><Building2 size={15} aria-hidden="true" /> بيانات الإدارة</div>
      <Field label="اسم الإدارة *">
        <input
          className="sn-input" placeholder="مثال: الموارد البشرية"
          value={form.name} onChange={e => set('name', e.target.value)}
        />
      </Field>
      <Field label="رمز الإدارة *" hint="يظهر الرمز في قائمة الإدارات وكرمز مرجعي.">
        <input
          className="sn-input" placeholder="مثال: HR-03" dir="ltr"
          style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0.5, textAlign: 'right' }}
          value={form.code} onChange={e => set('code', e.target.value.toUpperCase())}
        />
      </Field>
    </Drawer>
  )
}

// ── Delete — confirm, then blocked on 422 ─────────────────────────────────────

function DeleteDeptModal({ dept, onClose, onDeleted }) {
  const navigate = useNavigate()
  const [blocked, setBlocked] = useState(null) // { sections, users } once the API refuses

  const handleDelete = async () => {
    try {
      await api.delete(`/admin/departments/${dept.id}`)
      onDeleted()
    } catch (e) {
      if (e.response?.status === 422) {
        setBlocked({ sections: dept.sections_count ?? 0, users: dept.users_count ?? 0 })
        return
      }
      throw new Error(e.response?.data?.message ?? 'تعذّر حذف الإدارة، حاول مرة أخرى.', { cause: e })
    }
  }

  const chip = (
    <div style={{ marginTop: 12 }}>
      <span className="sn-pill sn-pill-icon sn-tone-muted">
        <Building2 size={12} aria-hidden="true" /> {dept.name} · <span className="mono">{dept.code}</span>
      </span>
    </div>
  )

  if (blocked) {
    return (
      <ConfirmDialog
        key="blocked" tone="primary" icon={AlertTriangle} title="لا يمكن حذف الإدارة"
        confirmLabel={<><Layers size={15} /> إدارة الأقسام</>} cancelLabel="إغلاق"
        onConfirm={() => { onClose(); navigate(`/admin/sections?department_id=${dept.id}`) }}
        onClose={onClose}
      >
        يجب أولاً نقل أو حذف الأقسام والموظفين المرتبطين بهذه الإدارة قبل أن تتمكن من حذفها.
        {chip}
        <div className="sn-pillrow" style={{ justifyContent: 'center', marginTop: 8, marginBottom: 0 }}>
          <span className="sn-pill sn-pill-icon sn-tone-sand"><Users size={11} aria-hidden="true" /> {blocked.users} موظفاً</span>
          <span className="sn-pill sn-pill-icon sn-tone-sand"><Layers size={11} aria-hidden="true" /> {blocked.sections} أقساماً مرتبطة</span>
        </div>
      </ConfirmDialog>
    )
  }

  return (
    <ConfirmDialog
      key="confirm" icon={Trash2} title="حذف الإدارة؟" confirmLabel="حذف نهائي"
      onConfirm={handleDelete} onClose={onClose}
    >
      سيتم حذف هذه الإدارة نهائياً. لا يمكن التراجع عن هذا الإجراء.
      {chip}
    </ConfirmDialog>
  )
}

// ── Row ───────────────────────────────────────────────────────────────────────

function DeptRow({ dept, index, onEdit, onDelete, onSections }) {
  return (
    <tr>
      <td>
        <div className="sn-person">
          <span className={`sn-tile sn-tone-${TONES[index % TONES.length]}`} aria-hidden="true"><Building2 size={16} /></span>
          <b className="sn-cellname">{dept.name}</b>
        </div>
      </td>
      <td><span className="sn-code">{dept.code}</span></td>
      <td>
        {dept.manager
          ? <PersonCell name={dept.manager.name} sub={dept.manager.email} />
          : <span className="sn-muted">لم يُحدَّد</span>}
      </td>
      <td className="is-center"><span className="sn-num">{dept.sections_count ?? 0}</span></td>
      <td className="is-center"><span className="sn-num">{dept.users_count ?? 0}</span></td>
      <td>
        <div className="sn-rowactions">
          <Button size="sm" variant="ghost" onClick={onSections}><Layers size={13} /> الأقسام</Button>
          <IconButton label="تعديل الإدارة" onClick={onEdit}><Pencil size={15} /></IconButton>
          <IconButton label="حذف الإدارة" tone="danger" onClick={onDelete}><Trash2 size={15} /></IconButton>
        </div>
      </td>
    </tr>
  )
}

const COLS = [
  { label: 'الإدارة' }, { label: 'رمز الإدارة' }, { label: 'المدير المعتمد' },
  { label: 'الأقسام', center: true }, { label: 'الموظفون', center: true }, { label: '' },
]

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function DepartmentsPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const [depts, setDepts]       = useState([])
  const [loading, setLoading]   = useState(true)
  const [search, setSearch]     = useState('')
  const debouncedSearch         = useDebounced(search)
  const [page, setPage]         = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal]       = useState(0)
  const [drawer, setDrawer]     = useState(null) // { mode: 'create'|'edit', dept? }
  const [deleteTarget, setDel]  = useState(null)

  const fetchDepts = useCallback(async () => {
    setLoading(true)
    try {
      const params = { page }
      if (debouncedSearch) params.search = debouncedSearch
      const res = await api.get('/admin/departments', { params })
      const raw = res.data.departments
      const list = raw?.data ?? (Array.isArray(raw) ? raw : [])
      setDepts(list)
      setTotal(raw?.total ?? list.length)
      setLastPage(raw?.last_page ?? 1)
    } catch {
      setDepts([])
      setTotal(0)
      setLastPage(1)
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, page])

  useEffect(() => { fetchDepts() }, [fetchDepts])

  // Topbar refresh button
  useEffect(() => {
    window.addEventListener('topbar:refresh', fetchDepts)
    return () => window.removeEventListener('topbar:refresh', fetchDepts)
  }, [fetchDepts])

  const changeSearch = v => { setSearch(v); setPage(1) }

  // Summed over the page on screen; the API returns no company-wide totals.
  // With fewer departments than a page (20) they are the whole company's.
  const totalSections = depts.reduce((s, d) => s + (d.sections_count ?? 0), 0)
  const totalUsers    = depts.reduce((s, d) => s + (d.users_count    ?? 0), 0)
  const managed       = depts.filter(d => d.manager).length
  const partial       = lastPage > 1

  const handleSave    = () => { toast.success(drawer?.mode === 'edit' ? 'تم تعديل الإدارة بنجاح' : 'تم إنشاء الإدارة بنجاح'); setDrawer(null); fetchDepts() }
  const handleDeleted = () => { toast.success('تم حذف الإدارة بنجاح'); setDel(null); fetchDepts() }

  return (
    <Page>
      <PageHeader
        title="الإدارات"
        subtitle="تنظيم إدارات الشركة وتحديد المسؤول عن كل إدارة — كل إدارة تضم أقساماً وموظفين."
        actions={<Button onClick={() => setDrawer({ mode: 'create' })}><Plus size={15} /> إضافة إدارة</Button>}
      />

      {!debouncedSearch && (
        <div className="sn-metricgrid">
          <MetricCard icon={Building2} tone="sage" label="الإدارات" loading={loading} value={String(total).padStart(2, '0')} />
          <MetricCard icon={Layers} tone="sky" label="الأقسام" loading={loading} value={String(totalSections).padStart(2, '0')} sub={partial ? 'في هذه الصفحة' : undefined} />
          <MetricCard icon={Users} tone="sand" label="الموظفون" loading={loading} value={String(totalUsers).padStart(2, '0')} sub={partial ? 'في هذه الصفحة' : undefined} />
          <MetricCard icon={UserRound} tone="lav" label="إدارات لها مدير" loading={loading} value={String(managed).padStart(2, '0')} sub={partial ? 'في هذه الصفحة' : undefined} />
        </div>
      )}

      <Toolbar>
        <SearchField value={search} onChange={changeSearch} placeholder="ابحث باسم الإدارة أو رمزها" />
      </Toolbar>

      <TableCard
        title="الإدارات التنظيمية"
        subtitle={loading ? ' ' : `${total.toLocaleString('ar-EG')} إدارة`}
        footer={depts.length > 0 && (
          <TableFoot shown={depts.length} total={total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        {!loading && depts.length === 0 ? (
          <EmptyState icon={Building2} title={debouncedSearch ? 'لا توجد نتائج مطابقة' : 'لا توجد إدارات بعد'} />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>{COLS.map((c, i) => <th key={i} className={c.center ? 'is-center' : undefined}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={COLS.length} />
                : depts.map((dept, i) => (
                    <DeptRow
                      key={dept.id} dept={dept} index={i}
                      onEdit={() => setDrawer({ mode: 'edit', dept })}
                      onDelete={() => setDel(dept)}
                      onSections={() => navigate(`/admin/sections?department_id=${dept.id}`)}
                    />
                  ))}
            </tbody>
          </table>
        )}
      </TableCard>

      {drawer && (
        <DeptDrawer mode={drawer.mode} dept={drawer.dept} onClose={() => setDrawer(null)} onSave={handleSave} />
      )}
      {deleteTarget && (
        <DeleteDeptModal dept={deleteTarget} onClose={() => setDel(null)} onDeleted={handleDeleted} />
      )}
    </Page>
  )
}
