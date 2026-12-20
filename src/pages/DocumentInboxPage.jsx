import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Inbox, Plus, ChevronLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import Button from '../components/ui/Button'
import {
  Page, PageHeader, Toolbar, SearchField, Tabs, TableCard, TableFoot,
  EmptyState, TitleCell, PersonCell, SkeletonRows,
} from '../components/ui/page'
import { usePagedList, useTopbarRefresh } from '../components/ui/usePagedList'
import { formatDate, StatusBadge, OriginTag, TurnBadge } from '../components/documents/shared'

const STATUS_TABS = [
  { value: '',         label: 'الكل' },
  { value: 'pending',  label: 'قيد الاعتماد' },
  { value: 'approved', label: 'معتمد' },
  { value: 'rejected', label: 'مرفوض' },
]

const COLS = ['المستند', 'المرسل', 'دورك', 'النوع', 'التاريخ', 'الحالة', '']

export default function DocumentInboxPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [status, setStatus] = useState('')
  const [page, setPage]     = useState(1)
  const [search, setSearch] = useState('')

  const params = status ? { type: 'inbox', status } : { type: 'inbox' }
  const { list, total, lastPage, loading, reload } = usePagedList('/documents', params, page)
  useTopbarRefresh(reload)

  // The inbox endpoint has no text search; this filters the page on screen.
  const q = search.trim().toLowerCase()
  const rows = q
    ? list.filter(d => `${d.title ?? ''} ${d.document_number ?? ''}`.toLowerCase().includes(q))
    : list

  const open = doc => navigate(`/documents/${doc.id}`)

  return (
    <Page>
      <PageHeader
        title="الوارد"
        subtitle="المستندات التي تنتظر اعتمادك أو شاركت في اعتمادها سابقاً."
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
        title="سجل الوارد"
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
                <tr key={doc.id} className="is-link" onClick={() => open(doc)}>
                  <td><TitleCell title={doc.title} sub={doc.document_number} to={`/documents/${doc.id}`} /></td>
                  <td><PersonCell name={doc.creator?.name} sub={doc.creator?.email} /></td>
                  <td><TurnBadge doc={doc} userId={user?.id} /></td>
                  <td><OriginTag doc={doc} /></td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--c-text-2)' }}>{formatDate(doc.created_at)}</td>
                  <td><StatusBadge status={doc.status} /></td>
                  <td className="sn-rowchev"><ChevronLeft size={16} aria-hidden="true" /></td>
                </tr>
              ))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <EmptyState
            icon={Inbox}
            title={q || status ? 'لا توجد نتائج مطابقة' : 'لا توجد مستندات في الوارد حالياً'}
          />
        )}
      </TableCard>
    </Page>
  )
}
