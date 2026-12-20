import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { LayoutTemplate, Pencil, Trash2, Copy, Plus } from 'lucide-react'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { Page, PageHeader, Toolbar, SearchField, Tabs, EmptyState, IconButton } from '../components/ui/page'
import { useDebounced, useTopbarRefresh } from '../components/ui/usePagedList'
import { formatDate } from '../components/documents/shared'
import { normalizeSchema } from '../components/documents/templateSchema'

const FILTER_TABS = [
  { value: 'all',      label: 'الكل' },
  { value: 'active',   label: 'مفعّل' },
  { value: 'inactive', label: 'معطّل' },
]

/** A slug for a copy that cannot collide with the original or an earlier copy. */
function copySlug(slug) {
  return `${slug}-copy-${Date.now()}`
}

function TemplateCard({ tpl, onEdit, onDuplicate, onDelete }) {
  const active = tpl.is_active
  return (
    <article className="sn-card sn-tplcard">
      <div className="sn-tplcard-top">
        <span className={`sn-tile ${active ? 'sn-tone-sage' : 'sn-tone-muted'}`} style={{ width: 42, height: 42 }}>
          <LayoutTemplate size={19} />
        </span>
        <span className={`sn-pill ${active ? 'sn-tone-sage' : 'sn-tone-muted'}`}>{active ? 'مفعّل' : 'معطّل'}</span>
      </div>
      <div className="sn-tplcard-line" />
      <h3>{tpl.name}</h3>
      <p dir="auto" style={{ textAlign: 'right' }}>{tpl.type || '—'}</p>
      <dl className="sn-tplcard-kv">
        {tpl.slug && <div><dt>المعرّف</dt><dd className="num" style={{ fontWeight: 500 }}>{tpl.slug}</dd></div>}
        <div><dt>عدد الحقول</dt><dd className="num">{(tpl.fields_schema?.length ?? 0).toLocaleString('ar-EG')}</dd></div>
        <div><dt>المستندات المرتبطة</dt><dd className="num">{(tpl.documents_count ?? 0).toLocaleString('ar-EG')}</dd></div>
        <div><dt>النسخة</dt><dd className="num">v{tpl.version ?? 1}</dd></div>
        <div><dt>آخر تحديث</dt><dd>{formatDate(tpl.updated_at)}</dd></div>
      </dl>
      <div className="sn-tplcard-foot">
        <Button variant="ghost" size="sm" onClick={onEdit}><Pencil size={14} /> تحرير القالب</Button>
        <div style={{ display: 'flex', gap: 2 }}>
          <IconButton label="نسخ القالب" onClick={onDuplicate}><Copy size={15} /></IconButton>
          <IconButton label="حذف القالب" tone="danger" onClick={onDelete}><Trash2 size={15} /></IconButton>
        </div>
      </div>
    </article>
  )
}

export default function TemplatesPage() {
  const navigate = useNavigate()
  const toast = useToast()

  const [search, setSearch]   = useState('')
  const [filter, setFilter]   = useState('all')
  const [deleting, setDeleting] = useState(null)
  const [reloads, setReloads] = useState(0)
  const term = useDebounced(search.trim())

  const key = JSON.stringify([term, reloads])
  const [res, setRes] = useState({ key: null, list: [] })

  useEffect(() => {
    const [q] = JSON.parse(key)
    let live = true
    api.get('/document-templates', { params: q ? { search: q } : {} })
      .then(r => {
        const raw = r.data.templates
        if (live) setRes({ key, list: raw?.data ?? (Array.isArray(raw) ? raw : []) })
      })
      .catch(() => { if (live) setRes({ key, list: [] }) })
    return () => { live = false }
  }, [key])

  const reload = () => setReloads(n => n + 1)
  useTopbarRefresh(reload)

  const loading = res.key !== key
  const all = res.list
  const templates = filter === 'active' ? all.filter(t => t.is_active)
    : filter === 'inactive' ? all.filter(t => !t.is_active)
      : all
  const activeCount = all.filter(t => t.is_active).length

  const duplicate = async tpl => {
    try {
      await api.post('/admin/document-templates', {
        name:          `${tpl.name} (نسخة)`,
        slug:          copySlug(tpl.slug),
        type:          tpl.type,
        layout_key:    tpl.layout_key,
        description:   tpl.description,
        is_active:     false,
        fields_schema: tpl.fields_schema?.length
          ? normalizeSchema(tpl.fields_schema)
          : [{ key: 'field_1', label: 'حقل جديد', type: 'text', required: false }],
      })
      toast.success('تم نسخ القالب بنجاح')
      reload()
    } catch {
      toast.error('تعذّر نسخ القالب')
    }
  }

  const remove = async () => {
    let wasDeactivated
    try {
      const r = await api.delete(`/admin/document-templates/${deleting.id}`)
      wasDeactivated = (r.data?.message ?? '').toLowerCase().includes('deactivated')
    } catch (e) {
      throw new Error(e?.response?.data?.message || 'تعذّر حذف القالب.', { cause: e })
    }
    toast.success(wasDeactivated ? 'تم تعطيل القالب (مرتبط بمستندات)' : 'تم حذف القالب بنجاح')
    setDeleting(null)
    reload()
  }

  return (
    <Page>
      <PageHeader
        title="قوالب المستندات"
        subtitle="نماذج الحقول التي يُبنى عليها كل نوع مستند قبل إطلاقه في مسار الاعتماد."
        actions={<Button onClick={() => navigate('/admin/templates/new')}><Plus size={16} /> إنشاء قالب</Button>}
      />

      <Toolbar>
        <SearchField value={search} onChange={setSearch} placeholder="ابحث في القوالب" />
        <Tabs
          label="تصفية حسب الحالة" value={filter} onChange={setFilter}
          items={FILTER_TABS.map(t => ({
            ...t,
            count: loading ? null : t.value === 'all' ? all.length : t.value === 'active' ? activeCount : all.length - activeCount,
          }))}
        />
      </Toolbar>

      {loading ? (
        <div className="sn-tplgrid">
          {[0, 1, 2].map(i => (
            <div key={i} className="sn-card sn-tplcard">
              <span className="sn-skel" style={{ width: 42, height: 42, borderRadius: 12 }} />
              <span className="sn-skel" style={{ width: '60%', height: 16, marginTop: 18 }} />
              <span className="sn-skel" style={{ width: '35%', height: 12, marginTop: 8 }} />
              <span className="sn-skel" style={{ width: '100%', height: 60, marginTop: 16 }} />
            </div>
          ))}
        </div>
      ) : templates.length === 0 ? (
        <section className="sn-card">
          <EmptyState icon={LayoutTemplate} title={term || filter !== 'all' ? 'لا توجد نتائج مطابقة' : 'لا توجد قوالب بعد'} />
        </section>
      ) : (
        <div className="sn-tplgrid">
          {templates.map(tpl => (
            <TemplateCard
              key={tpl.id} tpl={tpl}
              onEdit={() => navigate(`/admin/templates/${tpl.id}/edit`)}
              onDuplicate={() => duplicate(tpl)}
              onDelete={() => setDeleting(tpl)}
            />
          ))}
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title="حذف القالب؟" confirmLabel="حذف" icon={Trash2}
          onConfirm={remove} onClose={() => setDeleting(null)}
        >
          إذا كان <strong>{deleting.name}</strong> مرتبطاً بمستندات، فسيُعطَّل بدلاً من حذفه نهائياً للحفاظ على تلك المستندات.
        </ConfirmDialog>
      )}
    </Page>
  )
}
