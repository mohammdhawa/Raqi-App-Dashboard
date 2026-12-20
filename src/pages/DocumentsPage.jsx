import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  FileText, Eye, X, ExternalLink, Loader2, FileX, Trash2, AlertCircle, Calendar,
} from 'lucide-react'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import {
  Page, PageHeader, Toolbar, SearchField, FilterSelect, Tabs, TableCard, TableFoot,
  EmptyState, TitleCell, PersonCell, SkeletonRows, IconButton,
} from '../components/ui/page'
import { usePagedList, useDebounced, useTopbarRefresh } from '../components/ui/usePagedList'
import {
  fetchDocumentFileUrl, formatDate, StatusBadge, OriginTag, extractErrorMessage,
} from '../components/documents/shared'

const STATUS_TABS = [
  { value: '',         label: 'الكل' },
  { value: 'pending',  label: 'قيد الاعتماد' },
  { value: 'approved', label: 'معتمد' },
  { value: 'rejected', label: 'مرفوض' },
]

const COLS = ['المستند', 'المرسل', 'الإدارة', 'القالب', 'التاريخ', 'الحالة', '']

// ── PDF preview ──────────────────────────────────────────────────────────────
// Admins see every document here but may open the detail page only of those
// they took part in, so a row opens the file itself.

function PdfPreviewModal({ doc, onClose }) {
  const [file, setFile] = useState({ id: null, url: null, failed: false })

  useEffect(() => {
    let live = true
    let objectUrl = null
    fetchDocumentFileUrl(doc.id)
      .then(url => {
        if (!live) { URL.revokeObjectURL(url); return }
        objectUrl = url
        setFile({ id: doc.id, url, failed: false })
      })
      .catch(() => { if (live) setFile({ id: doc.id, url: null, failed: true }) })
    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [doc.id])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const loading = file.id !== doc.id
  return (
    <div className="sn-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="sn-dialog" role="dialog" aria-modal="true" aria-label={doc.title || 'معاينة المستند'}
        style={{ width: 'min(900px, 100%)', height: 'min(88vh, 1080px)', display: 'flex', flexDirection: 'column' }}
      >
        <div className="sn-cardtop" style={{ borderBottom: '1px solid var(--c-border)' }}>
          <div className="sn-cardhead">
            <TitleCell title={doc.title} sub={doc.reference_number} />
            <div style={{ display: 'flex', gap: 4 }}>
              {file.url && (
                <IconButton label="فتح في تبويب جديد" onClick={() => window.open(file.url, '_blank', 'noopener,noreferrer')}>
                  <ExternalLink size={15} />
                </IconButton>
              )}
              <IconButton label="إغلاق" onClick={onClose}><X size={16} /></IconButton>
            </div>
          </div>
        </div>
        <div style={{ flex: 1, background: 'var(--c-surface)', position: 'relative' }}>
          {loading && (
            <div className="sn-empty" style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center' }}>
              <Loader2 size={26} className="animate-spin" />
              <p>جارٍ تحميل الملف...</p>
            </div>
          )}
          {!loading && file.failed && (
            <div className="sn-empty" style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center' }}>
              <FileX size={28} />
              <p>تعذّر العثور على ملف لهذا المستند</p>
            </div>
          )}
          {!loading && file.url && (
            <iframe src={file.url} title={doc.title || 'معاينة المستند'} style={{ width: '100%', height: '100%', border: 0 }} />
          )}
        </div>
      </div>
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function DocumentsPage() {
  const toast = useToast()
  const [searchParams] = useSearchParams()

  const [search, setSearch]     = useState(() => searchParams.get('search') ?? '')
  const [status, setStatus]     = useState('')
  const [dept, setDept]         = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo]     = useState('')
  const [page, setPage]         = useState(1)

  const [departments, setDepartments] = useState([])
  const [previewDoc, setPreviewDoc]   = useState(null)
  const [deleting, setDeleting]       = useState(null)

  const term = useDebounced(search.trim())
  const dateInvalid = Boolean(dateFrom && dateTo && dateTo < dateFrom)

  const params = {}
  if (term)     params.search        = term
  if (status)   params.status        = status
  if (dept)     params.department_id = dept
  if (dateFrom) params.date_from     = dateFrom
  if (dateTo)   params.date_to       = dateTo

  const { list, total, lastPage, loading, error, reload } =
    usePagedList('/admin/documents', params, page, { enabled: !dateInvalid })
  useTopbarRefresh(reload)

  useEffect(() => {
    let live = true
    api.get('/admin/departments')
      .then(r => {
        const raw = r.data.departments
        if (live) setDepartments(raw?.data ?? (Array.isArray(raw) ? raw : []))
      })
      .catch(() => {})
    return () => { live = false }
  }, [])

  // A new search term starts again from the first page.
  const [lastTerm, setLastTerm] = useState(term)
  if (term !== lastTerm) {
    setLastTerm(term)
    setPage(1)
  }

  const filterError = dateInvalid
    ? 'يجب أن يكون تاريخ الانتهاء بعد تاريخ البداية أو مساوياً له.'
    : error?.response?.status === 422
      ? extractErrorMessage(error, 'البيانات المدخلة غير صحيحة.')
      : ''

  const filtered = Boolean(term || status || dept || dateFrom || dateTo)
  const setFilter = setter => value => { setter(value); setPage(1) }

  const remove = async () => {
    try {
      await api.delete(`/admin/documents/${deleting.id}`)
    } catch (e) {
      throw new Error(extractErrorMessage(e, 'تعذّر حذف المستند.'), { cause: e })
    }
    toast.success('تم حذف المستند بنجاح')
    setDeleting(null)
    reload()
  }

  return (
    <Page>
      <PageHeader
        title="كل المستندات"
        subtitle="كل المستندات المسجّلة في النظام، مع التصفية حسب الحالة والإدارة والتاريخ."
      />

      <Toolbar>
        <SearchField value={search} onChange={setSearch} placeholder="ابحث بالعنوان أو رقم المستند" />
        <FilterSelect value={dept} onChange={setFilter(setDept)} label="الإدارة" minWidth={160}>
          <option value="">كل الإدارات</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </FilterSelect>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Calendar size={15} aria-hidden="true" style={{ color: dateInvalid ? 'var(--c-rejected)' : 'var(--c-text-3)' }} />
          <input
            type="date" aria-label="من تاريخ" value={dateFrom} onChange={e => setFilter(setDateFrom)(e.target.value)}
            className={`sn-date ${dateInvalid ? 'is-invalid' : ''}`}
          />
          <span style={{ color: 'var(--c-text-3)' }}>—</span>
          <input
            type="date" aria-label="إلى تاريخ" value={dateTo} onChange={e => setFilter(setDateTo)(e.target.value)}
            className={`sn-date ${dateInvalid ? 'is-invalid' : ''}`}
          />
        </span>
      </Toolbar>

      <TableCard
        title="سجل المستندات"
        subtitle={loading ? '…' : `${total.toLocaleString('ar-EG')} مستند`}
        action={<Tabs label="تصفية حسب الحالة" items={STATUS_TABS} value={status} onChange={setFilter(setStatus)} />}
        banner={filterError && (
          <div className="sn-banner is-error" role="alert">
            <AlertCircle size={15} aria-hidden="true" /> {filterError}
          </div>
        )}
        footer={!loading && list.length > 0 && (
          <TableFoot shown={list.length} total={total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        <table className="sn-table">
          <thead>
            <tr>{COLS.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {loading
              ? <SkeletonRows cols={COLS.length} />
              : list.map(doc => (
                <tr key={doc.id} className="is-link" onClick={() => setPreviewDoc(doc)}>
                  <td><TitleCell title={doc.title} sub={doc.reference_number} /></td>
                  <td><PersonCell name={doc.submitted_by?.name} sub={doc.section?.name} /></td>
                  <td style={{ color: 'var(--c-text-2)' }}>{doc.department?.name ?? '—'}</td>
                  <td><OriginTag doc={doc} /></td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--c-text-2)' }}>{formatDate(doc.created_at)}</td>
                  <td><StatusBadge status={doc.status} /></td>
                  <td className="sn-rowchev">
                    <div className="sn-rowactions" onClick={e => e.stopPropagation()}>
                      <IconButton label="معاينة المستند" onClick={() => setPreviewDoc(doc)}><Eye size={15} /></IconButton>
                      <IconButton label="حذف المستند" tone="danger" onClick={() => setDeleting(doc)}><Trash2 size={15} /></IconButton>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {!loading && list.length === 0 && (
          <EmptyState icon={FileText} title={filtered ? 'لا توجد نتائج مطابقة' : 'لا توجد مستندات مسجّلة بعد'} />
        )}
      </TableCard>

      {previewDoc && <PdfPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />}
      {deleting && (
        <ConfirmDialog
          title="حذف المستند" confirmLabel="حذف نهائياً" icon={Trash2}
          onConfirm={remove} onClose={() => setDeleting(null)}
        >
          هل تريد حذف <strong>{deleting.title || 'هذا المستند'}</strong> نهائياً؟ لا يمكن التراجع عن هذا الإجراء.
        </ConfirmDialog>
      )}
    </Page>
  )
}
