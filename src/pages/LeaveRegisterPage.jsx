// The company-wide leave register: every employee's leave over a period, with
// a per-type summary and an XLSX of the same view.
//
// Two things separate it from "إدارة الإجازات" (LeavePage), which also lists
// other people's leave:
//
//  - LeavePage's approvals tab is a WORK QUEUE, scoped to the requests the
//    viewer must decide. This is a REGISTER, scoped by capability — admin and
//    HR (`leave.register.view`) — and identical for everyone who can open it.
//    A manager is refused server-side, so RequireLeaveRegisterAccess sends them
//    back rather than letting them reach a page that can only 403.
//  - Days are counted INSIDE the window. `days_in_range` is the part of a leave
//    that falls in the selected period, which is what a monthly figure means; a
//    leave crossing a boundary appears in both months and contributes only its
//    own part to each. `requested_days` (the whole leave) is shown beside it
//    whenever the two differ, so neither figure is inferred from the other.
//    Both come from the server; nothing is counted here.

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import {
  CalendarRange, Users, CalendarDays, Wallet, Tags, ShieldCheck, X, AlertTriangle,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { MetricCard } from '../components/ui/sunaa'
import {
  Page, PageHeader, Toolbar, FilterSelect, TableCard, TableFoot, EmptyState, PersonCell, SkeletonRows,
} from '../components/ui/page'
import LeaveStatusBadge from '../components/ui/LeaveStatusBadge'
import LeaveExcuseBadge from '../components/ui/LeaveExcuseBadge'
import DeductsBalanceBadge from '../components/ui/DeductsBalanceBadge'
import { LeaveTypeFilter } from '../components/leave/LeaveTypeSelect'
import { DepartmentSelect, SectionSelect, SearchInput } from '../components/attendance/filters'
import { ExportButton, SortableTh, PerPageSelect } from '../components/attendance/controls'
import { sortParams, readApiError } from '../utils/attendanceQuery'
import { useDeptSections } from '../utils/useDeptSections'
import {
  getLeaveUser, getLeaveReason, getLeaveStart, getLeaveEnd, leaveTypeName, deductsBalance,
} from '../utils/leave'

// Business rules run in Asia/Damascus; from/to are plain Y-m-d strings, so they
// are built from local calendar fields (never toISOString, which would shift
// across midnight UTC).
function ymd(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function monthRange(offset = 0) {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
  return { from: ymd(first), to: ymd(last) }
}

function fmtDate(value) {
  if (!value) return '—'
  const d = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Damascus' })
}

function spanDays(from, to) {
  if (!from || !to) return 0
  const a = new Date(from), b = new Date(to)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0
  return Math.floor((b - a) / 86400000) + 1
}

// Mirrors LeaveRegisterRequest::MAX_RANGE_DAYS, so an over-long range is caught
// before the request rather than as a 422 toast.
const MAX_RANGE_DAYS = 366

// The register defaults to approved rows (employee requests and HR excuses
// alike) — it answers "who was off, and on what". The other choices send an
// explicit `statuses` list, which is what widens it server-side.
const STATUS_CHOICES = [
  { value: '', label: 'موافق عليها (افتراضي)' },
  { value: 'pending,approved,rejected,cancelled', label: 'كل الحالات' },
  { value: 'pending', label: 'قيد المراجعة' },
  { value: 'rejected', label: 'مرفوضة' },
  { value: 'cancelled', label: 'ملغاة' },
]

// ── Atoms ────────────────────────────────────────────────────────────────────

function DeptSectionCell({ department, section }) {
  if (!department && !section) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell" style={{ whiteSpace: 'nowrap' }}>
      <b style={{ fontWeight: 600 }}>{department ?? '—'}</b>
      {section && <small>{section}</small>}
    </div>
  )
}

/**
 * One chip per leave type, biggest first — the "what kind of leave" half of the
 * question this page answers. Days are the window's days, matching the tiles.
 * A non-deducting type is marked, because "18 days of sick leave" and "18 days
 * off the balance" are different facts.
 */
function TypeBreakdown({ types, totalDays }) {
  if (!types?.length) return null
  return (
    <section className="sn-card is-pad sn-typebreak">
      <span className="sn-typebreak-label"><Tags size={14} aria-hidden="true" /> حسب النوع</span>
      {types.map((type, i) => {
        const share = totalDays > 0 ? Math.round((type.days / totalDays) * 100) : 0
        return (
          <span
            key={type.leave_type_id ?? `label-${i}`}
            className="sn-typechip"
            title={`${type.requests} طلباً · ${type.employees} موظفاً · ${share}% من أيام الفترة`}
          >
            {type.name ?? '—'}
            <b className="num">{type.days}</b>
            {type.deducts_balance === false && <DeductsBalanceBadge deducts={false} compact short />}
          </span>
        )
      })}
    </section>
  )
}

/**
 * The days cell. `days_in_range` is the headline because the page is about a
 * period; the whole leave is shown underneath only when it is longer, which is
 * exactly when the two would otherwise be confused.
 */
function DaysCell({ row }) {
  const inRange = row?.days_in_range
  const total = row?.requested_days
  if (inRange == null) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell" style={{ whiteSpace: 'nowrap', alignItems: 'center' }}>
      <b style={{ fontWeight: 600 }}>{inRange} يوم</b>
      {total != null && Number(total) !== Number(inRange) && <small>من أصل {total}</small>}
    </div>
  )
}

function LeaveRow({ row }) {
  const employee = getLeaveUser(row)
  const reason = getLeaveReason(row)
  const deducts = deductsBalance(row)
  return (
    <tr>
      <td><PersonCell name={employee?.name} sub={employee?.email} /></td>
      <td><DeptSectionCell department={employee?.department?.name} section={employee?.section?.name} /></td>
      <td>
        <div className="sn-cellstack">
          <span className="sn-pill sn-pill-icon sn-tone-sky">{leaveTypeName(row)}</span>
          {deducts === false && <DeductsBalanceBadge deducts={false} compact short />}
        </div>
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(getLeaveStart(row))} — {fmtDate(getLeaveEnd(row))}</td>
      <td className="is-center"><DaysCell row={row} /></td>
      <td>
        <div className="sn-cellstack">
          <LeaveStatusBadge status={row?.status} />
          {row?.is_excuse && <LeaveExcuseBadge compact />}
        </div>
      </td>
      <td>
        {reason
          ? <div className="sn-clamp2" style={{ fontSize: 12.5, maxWidth: 240 }} title={reason}>{reason}</div>
          : <span className="sn-muted">—</span>}
      </td>
    </tr>
  )
}

// `field` = sortable (the leave-register whitelist: start_date, end_date,
// requested_days, status, leave_type, is_excuse, employee_name/email, …).
// `days_in_range` is computed per row and is deliberately NOT sortable — the
// server cannot order by it, and offering the header would sort by something
// other than the number under it.
const COLS = [
  { label: 'الموظف', field: 'employee_name' },
  { label: 'القسم / الشعبة' },
  { label: 'نوع الإجازة', field: 'leave_type' },
  { label: 'الفترة', field: 'start_date' },
  { label: 'أيام ضمن الفترة', center: true, title: 'أيام العمل من هذه الإجازة التي تقع داخل النطاق المحدد — وليس طول الإجازة كاملة' },
  { label: 'الحالة', field: 'status' },
  { label: 'السبب' },
]

// ── Page ─────────────────────────────────────────────────────────────────────

export default function LeaveRegisterPage() {
  const { user } = useAuth()
  const initial = useMemo(() => monthRange(0), [])

  // The whole view lives in the URL, like the monthly attendance report: a
  // filtered register stays shareable and survives a reload. Absent params (the
  // sidebar link) mean "this month, no filters".
  const [query, setQuery] = useSearchParams()

  // `??`, not `||`: an explicitly emptied picker (from=) must stay empty —
  // only an absent param falls back to the current month.
  const from = query.get('from') ?? initial.from
  const to = query.get('to') ?? initial.to
  const departmentId = query.get('department_id') ?? ''
  const sectionId = query.get('section_id') ?? ''
  const search = query.get('search') ?? ''
  const leaveType = query.get('leave_type') ?? ''
  const statuses = query.get('statuses') ?? ''
  const excuseFilter = query.get('is_excuse') ?? ''
  const perPage = Number(query.get('per_page') ?? 25)
  const page = Number(query.get('page') ?? 1)
  const sort = useMemo(() => {
    const field = query.get('sort_by')
    return field ? { field, dir: query.get('sort_direction') === 'desc' ? 'desc' : 'asc' } : null
  }, [query])

  // Single writer for every control. A param is dropped when empty so the
  // unfiltered view keeps a clean URL and the readers' defaults stay the only
  // place a default is spelled out. `replace` so filtering doesn't stack
  // history entries between the register and wherever the user came from.
  const patchQuery = useCallback((patch) => {
    setQuery(prev => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value === false || value == null || value === '') next.delete(key)
        else next.set(key, value === true ? '1' : String(value))
      }
      return next
    }, { replace: true })
  }, [setQuery])

  // Every filter change resets to page 1 — page 4 of the old filter is rarely
  // page 4 of the new one, and an out-of-range page renders an empty table.
  const patchFilter = useCallback((patch) => patchQuery({ ...patch, page: '' }), [patchQuery])

  const setRange = useCallback((range) => patchFilter({ from: range.from, to: range.to }), [patchFilter])
  // Picking a department invalidates the chosen section (the API 422s on a
  // section that doesn't belong to it), so both move in one write — clearing it
  // from an effect afterwards would also wipe a section restored from the URL.
  const setDepartmentId = useCallback(v => patchFilter({ department_id: v, section_id: '' }), [patchFilter])
  const setSectionId = useCallback(v => patchFilter({ section_id: v }), [patchFilter])
  const setSearch = useCallback(v => patchFilter({ search: v }), [patchFilter])
  const setLeaveType = useCallback(v => patchFilter({ leave_type: v }), [patchFilter])
  const setStatuses = useCallback(v => patchFilter({ statuses: v }), [patchFilter])
  const setExcuseFilter = useCallback(v => patchFilter({ is_excuse: v }), [patchFilter])
  const setPerPage = useCallback(v => patchFilter({ per_page: v === 25 ? '' : v }), [patchFilter])
  const setPage = useCallback(v => patchQuery({ page: v === 1 ? '' : v }), [patchQuery])
  const setSort = useCallback(
    s => patchFilter({ sort_by: s?.field ?? '', sort_direction: s?.dir ?? '' }),
    [patchFilter],
  )

  const [departments, setDepartments] = useState([])
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reqRef = useRef(0)

  // Only admin and HR reach this page, and both see every department, so the
  // picker is unconditional here — unlike the attendance reports, which hide it
  // from the department-scoped managers they also admit. `/attendance/departments`
  // nests each department's sections, so the hook answers from that payload;
  // canFetch stays admin-only because its fallback is /admin/sections, which
  // would 403 for HR.
  const sections = useDeptSections(departmentId, departments, { canFetch: user?.role === 'admin' })

  const span = spanDays(from, to)
  const rangeError = (from && to && to < from)
    ? 'تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية'
    : span > MAX_RANGE_DAYS
      ? `النطاق يتجاوز الحد الأقصى (${MAX_RANGE_DAYS} يوماً)`
      : ''

  useEffect(() => {
    api.get('/attendance/departments')
      .then(res => setDepartments(res.data.departments ?? []))
      .catch(() => setDepartments([]))
  }, [])

  // Shared by the fetch and the XLSX export so the file mirrors the view.
  const buildParams = useCallback(() => {
    const params = { from, to }
    if (departmentId)        params.department_id = departmentId
    if (sectionId)           params.section_id = sectionId
    if (search.trim())       params.search = search.trim()
    if (leaveType)           params.leave_type = leaveType
    if (statuses)            params.statuses = statuses
    if (excuseFilter !== '') params.is_excuse = excuseFilter
    if (perPage !== 25)      params.per_page = perPage
    return { ...params, ...sortParams(sort) }
  }, [from, to, departmentId, sectionId, search, leaveType, statuses, excuseFilter, perPage, sort])

  const fetchRegister = useCallback(async () => {
    if (!from || !to || rangeError) return
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/attendance/leave-register', { params: { ...buildParams(), page } })
      if (reqId !== reqRef.current) return
      setReport(res.data ?? null)
    } catch (err) {
      if (reqId === reqRef.current) { setReport(null); setError(readApiError(err, 'تعذّر تحميل السجل، حاول مرة أخرى')) }
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [from, to, rangeError, buildParams, page])

  useEffect(() => { fetchRegister() }, [fetchRegister])

  useEffect(() => {
    const handler = () => fetchRegister()
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchRegister])

  const thisMonth = monthRange(0)
  const lastMonth = monthRange(-1)
  const isThisMonth = from === thisMonth.from && to === thisMonth.to
  const isLastMonth = from === lastMonth.from && to === lastMonth.to

  const summary = report?.summary ?? {}
  const pagination = report?.leave_requests ?? {}
  const rows = pagination.data ?? []
  const lastPage = pagination.last_page ?? 1

  const hasFilters = Boolean(departmentId || sectionId || search || leaveType || statuses || excuseFilter !== '')
  const clearFilters = () => patchFilter({
    department_id: '', section_id: '', search: '', leave_type: '', statuses: '', is_excuse: '',
  })

  return (
    <Page>
      <PageHeader
        title="سجل الإجازات"
        subtitle="كل إجازة في الفترة المحددة عبر الموظفين والأقسام. تُحتسب الأيام داخل النطاق فقط، فالإجازة الممتدة بين شهرين تظهر في كليهما بأيامها الخاصة بكل منهما."
        actions={(
          <ExportButton
            url="/attendance/leave-register" params={buildParams()}
            filename="leave-register.xlsx" disabled={Boolean(rangeError)}
          />
        )}
      />

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="ابحث باسم الموظف أو بريده" />
        <div className="sn-range" title="أي إجازة تتقاطع فترتها مع هذا النطاق">
          <input type="date" className="sn-date" value={from} onChange={e => setRange({ from: e.target.value, to })} aria-label="من تاريخ" />
          <span>—</span>
          <input
            type="date" className={`sn-date ${rangeError ? 'is-invalid' : ''}`} value={to}
            onChange={e => setRange({ from, to: e.target.value })} aria-label="إلى تاريخ"
          />
        </div>
        <button type="button" className="sn-chip" aria-pressed={isThisMonth} onClick={() => setRange(thisMonth)}>هذا الشهر</button>
        <button type="button" className="sn-chip" aria-pressed={isLastMonth} onClick={() => setRange(lastMonth)}>الشهر الماضي</button>

        <DepartmentSelect departments={departments} value={departmentId} onChange={setDepartmentId} />
        <SectionSelect sections={sections} value={sectionId} onChange={setSectionId} disabled={!departmentId} />

        {/* Which types are offered follows the source filter, as on LeavePage:
            a register with no source filter holds both kinds, so it gets the
            union — otherwise excuse-only types (official mission) would be
            missing from a list that certainly contains them. */}
        <LeaveTypeFilter
          forForm={excuseFilter === '0' ? 'requests' : excuseFilter === '1' ? 'excuses' : 'all'}
          value={leaveType} onChange={setLeaveType}
        />

        <FilterSelect label="المصدر" value={excuseFilter} onChange={setExcuseFilter}>
          <option value="">كل المصادر</option>
          <option value="0">طلبات الموظفين</option>
          <option value="1">أعذار إدارية</option>
        </FilterSelect>

        {/* The register shows approved leave by default — widening the status
            reveals pending or rejected requests too. */}
        <span title="السجل يعرض الإجازات الموافق عليها افتراضياً — وسّع الحالة لرؤية الطلبات قيد المراجعة أو المرفوضة" style={{ display: 'inline-flex' }}>
          <FilterSelect label="الحالة" value={statuses} onChange={setStatuses} minWidth={170}>
            {STATUS_CHOICES.map(choice => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
          </FilterSelect>
        </span>

        <PerPageSelect value={perPage} onChange={setPerPage} />

        {hasFilters && (
          <Button variant="ghost" onClick={clearFilters}><X size={14} /> مسح الفلاتر</Button>
        )}
      </Toolbar>

      {rangeError && (
        <div className="sn-banner is-error" role="alert"><AlertTriangle size={15} /><span>{rangeError}</span></div>
      )}

      {/* Summary — computed server-side over the whole filtered set, not this
          page, so turning the page never moves the numbers. */}
      {!rangeError && (
        <div className="sn-metricgrid">
          <MetricCard
            icon={Users} tone="sage" label="موظفون في إجازة" loading={loading && !report}
            value={summary.employees ?? 0} sub={`${summary.requests ?? 0} إجازة`}
          />
          <MetricCard
            icon={CalendarDays} tone="sky" label="أيام العمل ضمن الفترة" loading={loading && !report}
            value={summary.days ?? 0} sub={`${summary.calendar_days ?? 0} يوم تقويمي`}
          />
          {/* Inside the figure beside it, never an addition to it. */}
          <MetricCard
            icon={Wallet} tone="sand" label="منها مخصومة من الرصيد" loading={loading && !report}
            value={summary.deducted_days ?? 0} sub="يوم"
          />
          <MetricCard
            icon={ShieldCheck} tone="lav" label="أعذار إدارية" loading={loading && !report}
            value={summary.excuses ?? 0} sub="سجّلتها الموارد البشرية"
          />
        </div>
      )}

      {!rangeError && <TypeBreakdown types={summary.by_type} totalDays={summary.days ?? 0} />}

      <TableCard
        title="الإجازات"
        subtitle={report && !rangeError ? `${fmtDate(report.from)} — ${fmtDate(report.to)}` : ' '}
        footer={!rangeError && rows.length > 0 && (
          <TableFoot shown={rows.length} total={pagination.total ?? rows.length} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        {rangeError ? (
          <EmptyState icon={CalendarRange} title="نطاق غير صالح" hint={rangeError} />
        ) : !loading && rows.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title={error || (hasFilters ? 'لا توجد إجازات مطابقة لهذه الفلاتر' : 'لا توجد إجازات في هذه الفترة')}
          />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>
                {COLS.map((col, i) => (
                  <SortableTh
                    key={i} label={col.label} field={col.field} sort={sort} onSort={setSort}
                    align={col.center ? 'center' : 'right'} title={col.title}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={COLS.length} />
                : rows.map((row, idx) => <LeaveRow key={row.id ?? idx} row={row} />)}
            </tbody>
          </table>
        )}
      </TableCard>
    </Page>
  )
}
