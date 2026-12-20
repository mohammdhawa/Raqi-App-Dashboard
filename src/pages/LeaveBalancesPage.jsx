import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Edit3, Inbox } from 'lucide-react'
import Button from '../components/ui/Button'
import {
  Page, PageHeader, Toolbar, FilterSelect, TableCard, TableFoot, EmptyState, PersonCell, SkeletonRows,
} from '../components/ui/page'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { DepartmentSelect, SearchInput, SectionSelect } from '../components/attendance/filters'
import { PerPageSelect, SortableTh } from '../components/attendance/controls'
import { sortParams } from '../utils/attendanceQuery'
import { useDeptSections } from '../utils/useDeptSections'
import { attendanceFilterScope } from '../utils/attendanceScope'
import { LEAVE_COPY } from '../utils/leave'
import EditLeaveBalanceModal from '../components/leave/EditLeaveBalanceModal'

const currentYear = Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Damascus' }).format(new Date()))
const years = Array.from({ length: 101 }, (_, index) => 2000 + index)
// `non_deducting_days` are approved days taken under a non-deducting type. They
// are excluded from `used_days` by design, so the label and its tooltip have to
// say plainly that they are not part of the allocation.
//
// Distinct from the reports' `excused`, which counts HR-filed excuses whether or
// not they deducted — the API keeps the two names apart deliberately.
const columns = [
  { label: 'الموظف', field: 'name' }, { label: 'القسم / الشعبة' },
  { label: 'الرصيد السنوي', center: true }, { label: 'التسوية', center: true }, { label: 'المستخدم', center: true },
  { label: LEAVE_COPY.nonDeductingDays, title: LEAVE_COPY.nonDeductingDaysHint, center: true },
  { label: 'المتبقي', center: true }, { label: 'ملاحظة' }, { label: '' },
]

function BalanceRow({ row, defaultDays, onEdit }) {
  const remaining = Number(row.remaining_days ?? 0)
  const adjustment = Number(row.adjustment_days ?? 0)
  const nonDeducting = Number(row.non_deducting_days ?? 0)
  const remainingTone = remaining === 0 ? 'rose' : remaining <= 3 ? 'sand' : 'sage'
  return (
    <tr>
      <td>
        <PersonCell
          name={row.user?.name} sub={row.user?.email}
          badge={!row.is_custom && (
            <span className="sn-pill sn-pill-icon sn-tone-muted" title={`يستخدم الرصيد الافتراضي للشركة (${defaultDays} يوم)`}>الافتراضي</span>
          )}
        />
      </td>
      <td>
        <div className="sn-titlecell" style={{ whiteSpace: 'nowrap' }}>
          <b style={{ fontWeight: 600 }}>{row.user?.department?.name ?? '—'}</b>
          <small>{row.user?.section?.name ?? '—'}</small>
        </div>
      </td>
      <td className="is-center"><span className="sn-num is-bold">{row.allocated_days}</span></td>
      <td className="is-center">
        <span className={`sn-num ${adjustment < 0 ? 'is-rose' : adjustment > 0 ? '' : 'is-quiet'}`}>
          {adjustment === 0 ? '—' : adjustment > 0 ? `+${adjustment}` : `−${Math.abs(adjustment)}`}
        </span>
      </td>
      <td className="is-center"><span className="sn-num">{row.used_days}</span></td>
      <td className="is-center" title={LEAVE_COPY.nonDeductingDaysHint} style={{ cursor: 'help' }}>
        <span className={`sn-num ${nonDeducting > 0 ? 'is-lav' : 'is-quiet'}`}>{row.non_deducting_days ?? 0}</span>
      </td>
      <td className="is-center">
        <span className={`sn-pill sn-tone-${remainingTone}`}>{row.remaining_days} يوم</span>
      </td>
      <td>
        {row.note
          ? <div className="sn-clamp2" style={{ fontSize: 12.5, maxWidth: 220 }} title={row.note}>{row.note}</div>
          : <span className="sn-muted">—</span>}
      </td>
      <td>
        <div className="sn-rowactions">
          <Button size="sm" variant="ghost" onClick={() => onEdit(row)} title="تعديل الرصيد">
            <Edit3 size={13} /> تعديل
          </Button>
        </div>
      </td>
    </tr>
  )
}

export default function LeaveBalancesPage() {
  const { user } = useAuth()
  // Which unit pickers this viewer gets — the server scopes every listing to
  // the people they supervise (D2); see utils/attendanceScope.
  const filterScope = attendanceFilterScope(user)
  const hasFullAccess = filterScope.pickDepartment
  const showSections = hasFullAccess || filterScope.departmentId != null
  const [year, setYear] = useState(currentYear)
  const [departmentId, setDepartmentId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [search, setSearch] = useState('')
  const [departments, setDepartments] = useState([])
  const [rows, setRows] = useState([])
  const [defaultDays, setDefaultDays] = useState(null)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [sort, setSort] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const reqRef = useRef(0)
  const sectionDeptId = hasFullAccess ? departmentId : (filterScope.departmentId ?? '')
  const sections = useDeptSections(sectionDeptId, departments, { canFetch: user?.role === 'admin' })

  useEffect(() => {
    api.get('/attendance/departments').then(response => setDepartments(response.data?.departments ?? [])).catch(() => setDepartments([]))
  }, [])

  const fetchRows = useCallback(async targetPage => {
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const params = { year, page: targetPage, per_page: perPage, ...sortParams(sort) }
      if (departmentId) params.department_id = departmentId
      if (sectionId) params.section_id = sectionId
      if (search.trim()) params.search = search.trim()
      const response = await api.get('/attendance/leave-balances', { params })
      if (reqId !== reqRef.current) return
      const paginator = response.data?.balances ?? {}
      setRows(paginator.data ?? []); setPage(paginator.current_page ?? targetPage)
      setLastPage(paginator.last_page ?? 1); setTotal(paginator.total ?? 0)
      setDefaultDays(response.data?.default_days ?? null)
    } catch (error) {
      if (reqId !== reqRef.current) return
      setRows([]); setTotal(0); setLastPage(1)
      const data = error?.response?.data
      setError(data?.errors ? Object.values(data.errors).flat().join('، ') : data?.message ?? 'تعذّر تحميل أرصدة الإجازات.')
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [year, perPage, sort, departmentId, sectionId, search])

  useEffect(() => {
    // Data fetching intentionally starts when the active query changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRows(1)
  }, [year, perPage, sort, departmentId, sectionId, search, fetchRows])

  useEffect(() => {
    const handler = () => fetchRows(page)
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchRows, page])

  const changeDepartment = value => { setDepartmentId(value); setSectionId('') }
  const saveRow = balance => {
    setRows(current => current.map(row => String(row.user?.id) === String(balance.user_id) ? { ...row, ...balance, user: row.user } : row))
  }

  return (
    <Page>
      <PageHeader
        title="أرصدة الإجازات"
        subtitle={`إدارة الاستحقاق السنوي والتسويات ومتابعة الرصيد المستخدم والمتبقي لكل موظف. عمود «${LEAVE_COPY.nonDeductingDays}» يعرض الإجازات المعتمدة التي لا تُخصم من الاستحقاق.`}
      />

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="ابحث باسم الموظف أو بريده" />
        <FilterSelect label="السنة" value={year} onChange={value => setYear(Number(value))} minWidth={110}>
          {years.map(value => <option key={value} value={value}>{value}</option>)}
        </FilterSelect>
        {hasFullAccess && <DepartmentSelect departments={departments} value={departmentId} onChange={changeDepartment} />}
        {showSections && <SectionSelect sections={sections} value={sectionId} onChange={setSectionId} disabled={hasFullAccess && !departmentId} />}
        <PerPageSelect value={perPage} onChange={setPerPage} />
      </Toolbar>

      <TableCard
        title="أرصدة الموظفين"
        subtitle={loading ? ' ' : `${total.toLocaleString('ar-EG')} موظفاً · سنة ${year}${defaultDays != null ? ` · الرصيد الافتراضي ${defaultDays} يوم` : ''}`}
        banner={error && <div className="sn-banner is-error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}
        footer={rows.length > 0 && (
          <TableFoot
            shown={rows.length} total={total} page={page} lastPage={lastPage}
            onPage={value => { setPage(value); fetchRows(value) }}
          />
        )}
      >
        {!loading && rows.length === 0 ? (
          <EmptyState icon={Inbox} title="لا يوجد موظفون مطابقون للتصفية" />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>
                {columns.map((column, i) => (
                  <SortableTh
                    key={column.label || i} label={column.label} field={column.field} title={column.title}
                    sort={sort} onSort={setSort} align={column.center ? 'center' : 'right'}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={columns.length} />
                : rows.map((row, index) => <BalanceRow key={row.user?.id ?? index} row={row} defaultDays={defaultDays} onEdit={setEditing} />)}
            </tbody>
          </table>
        )}
      </TableCard>

      {editing && <EditLeaveBalanceModal row={editing} defaultDays={defaultDays} selectedYear={year} onClose={() => setEditing(null)} onSaved={saveRow} />}
    </Page>
  )
}
