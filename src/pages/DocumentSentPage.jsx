import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send, Plus, Trash2, ChevronLeft } from 'lucide-react'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import {
  Page, PageHeader, Toolbar, SearchField, Tabs, TableCard, TableFoot,
  EmptyState, TitleCell, SkeletonRows, IconButton,
} from '../components/ui/page'
import { usePagedList, useTopbarRefresh } from '../components/ui/usePagedList'
import {
  formatDate, StatusBadge, OriginTag, getCurrentActors, extractErrorMessage,
} from '../components/documents/shared'

const STATUS_TABS = [
  { value: '',         label: 'الكل' },
  { value: 'pending',  label: 'قيد الاعتماد' },
  { value: 'approved', label: 'معتمد' },
  { value: 'rejected', label: 'مرفوض' },
]

const COLS = ['المستند', 'النوع', 'بانتظار', 'التاريخ', 'الحالة', '']

function ActorsCell({ doc }) {
  const actors = getCurrentActors(doc)
  if (actors.length === 0) return <span style={{ color: 'var(--c-text-3)' }}>—</span>
  const names = actors.map(a => a.user?.name).filter(Boolean)
  return (
    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--c-text-2)' }}>
      {names.length === actors.length ? names.join('، ') : `${actors.length} من المعتمدين`}
    </span>
  )
}

export default function DocumentSentPage() {
  const navigate = useNavigate()
  const toast = useToast()

  const [status, setStatus] = useState('')
  const [page, setPage]     = useState(1)
  const [search, setSearch] = useState('')
  const [withdrawing, setWithdrawing] = useState(null)

  const params = status ? { type: 'sent', status } : { type: 'sent' }
  const { list, total, lastPage, loading, reload } = usePagedList('/documents', params, page)
  useTopbarRefresh(reload)

  // The sent endpoint has no text search; this filters the page on screen.
  const q = search.trim().toLowerCase()
  const rows = q
    ? list.filter(d => `${d.title ?? ''} ${d.document_number ?? ''}`.toLowerCase().includes(q))
    : list

  const withdraw = async () => {
    try {
      await api.delete(`/documents/${withdrawing.id}`)
    } catch (e) {
      throw new Error(extractErrorMessage(e, 'تعذّر سحب المستند.'), { cause: e })
    }
    toast.success('تم سحب المستند بنجاح')
    setWithdrawing(null)
    reload()
  }

  return (
    <Page>
      <PageHeader
        title="الصادر"
        subtitle="المستندات التي أرسلتها للاعتماد، وحالة كل منها."
        actions={(
          <Button onClick={() => navigate('/documents/new')}>
            <Plus size={16} /> مستند جديد
          </Button>
        )}
      />

      <Toolbar>
        <SearchField
          value={search} onChange={setSearch}
          placeholder="ابحث بالعنوان أو رقم المستند"
        />
      </Toolbar>

      <TableCard
        title="سجل الصادر"
        subtitle={loading ? '…' : `${total.toLocaleString('ar-EG')} مستند`}
        action={(
          <Tabs
            label="تصفية حسب الحالة" items={STATUS_TABS} value={status}
            onChange={v => { setStatus(v); setPage(1) }}
          />
        )}
        footer={!loading && rows.length > 0 && (
          <TableFoot shown={rows.length} total={q ? null : total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        <table className="sn-table">
          <thead>
            <tr>{COLS.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {loading
              ? <SkeletonRows cols={COLS.length} />
              : rows.map(doc => (
                <tr key={doc.id} className="is-link" onClick={() => navigate(`/documents/${doc.id}`)}>
                  <td><TitleCell title={doc.title} sub={doc.document_number} to={`/documents/${doc.id}`} /></td>
                  <td><OriginTag doc={doc} /></td>
                  <td><ActorsCell doc={doc} /></td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--c-text-2)' }}>{formatDate(doc.created_at)}</td>
                  <td><StatusBadge status={doc.status} /></td>
                  <td className="sn-rowchev">
                    <div className="sn-rowactions">
                      {/* Withdrawable until the chief sets a final status: a manager
                          signing in between keeps the document pending. */}
                      {doc.status === 'pending' && (
                        <IconButton
                          label="سحب المستند" tone="danger"
                          onClick={e => { e.stopPropagation(); setWithdrawing(doc) }}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      )}
                      <ChevronLeft size={16} aria-hidden="true" />
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <EmptyState
            icon={Send}
            title={q || status ? 'لا توجد نتائج مطابقة' : 'لم ترسل أي مستندات بعد'}
          />
        )}
      </TableCard>

      {withdrawing && (
        <ConfirmDialog
          title="سحب المستند" confirmLabel="سحب المستند" icon={Trash2}
          onConfirm={withdraw} onClose={() => setWithdrawing(null)}
        >
          هل تريد سحب <strong>{withdrawing.title || 'هذا المستند'}</strong>؟ لا يمكن التراجع عن هذا الإجراء.
        </ConfirmDialog>
      )}
    </Page>
  )
}
