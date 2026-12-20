import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import {
  CalendarRange, Users, UserCheck, Plane, UserX, AlertTriangle, Clock, ChevronLeft,
} from 'lucide-react'
import { LEAVE_COPY } from '../utils/leave'
import { MetricCard } from '../components/ui/sunaa'
import {
  Page, PageHeader, Toolbar, TableCard, TableFoot, EmptyState, PersonCell, SkeletonRows,
} from '../components/ui/page'
import { REJECTION_COPY } from '../utils/attendanceRejection'
import { DepartmentSelect, SectionSelect, SearchInput, WorkLocationSelect } from '../components/attendance/filters'
import GeoIndicators from '../components/attendance/GeoIndicators'
import { ExportButton, SortableTh, ToggleChip } from '../components/attendance/controls'
import { sortParams } from '../utils/attendanceQuery'
import { useDeptSections } from '../utils/useDeptSections'
import { attendanceFilterScope, pickableDepartments } from '../utils/attendanceScope'

// Business rules run in Asia/Damascus; the from/to we send are plain Y-m-d
// strings, so build them from local calendar fields (never toISOString, which
// would shift across midnight UTC).
function ymd(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// "Last month" = first/last calendar day of the previous month (per the spec,
// computed client-side and used as the default range).
function lastMonthRange() {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const last = new Date(now.getFullYear(), now.getMonth(), 0)
  return { from: ymd(first), to: ymd(last) }
}

function thisMonthRange() {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth(), 1)
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return { from: ymd(first), to: ymd(last) }
}

function fmtDate(value) {
  if (!value) return '—'
  const d = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Decimal work-hours → "Xh Ym", matching the backend's *_formatted strings so
// the totals row reads the same way as the per-row formatted values.
function fmtHours(value) {
  if (value == null) return '—'
  const mins = Math.round(Number(value) * 60)
  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}

// Decimal work-hours → "H:MM" for the metric card, as the design shows it.
function clockHours(value) {
  if (value == null) return '—'
  const mins = Math.round(Number(value) * 60)
  return `${Math.floor(mins / 60).toLocaleString('en-US')}:${String(mins % 60).padStart(2, '0')}`
}

// Inclusive day span (to − from + 1) for the client-side 92-day cap check.
function spanDays(from, to) {
  if (!from || !to) return 0
  const a = new Date(from), b = new Date(to)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0
  return Math.floor((b - a) / 86400000) + 1
}

const MAX_RANGE_DAYS = 92

function readApiError(err) {
  const data = err?.response?.data
  if (data?.errors) return Object.values(data.errors).flat().join('، ')
  if (data?.message) return data.message
  return 'تعذّر تحميل التقرير، حاول مرة أخرى'
}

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

// Attendance-rate pill: present/expected %, colour-banded; null → "—".
function RatePill({ rate }) {
  if (rate == null) return <span className="sn-muted">—</span>
  const v = Number(rate)
  const tone = v >= 85 ? 'sage' : v >= 60 ? 'sand' : 'rose'
  return <span className={`sn-pill sn-tone-${tone} num`}>{v}%</span>
}

// A day count; zero reads muted, a non-zero `tone` count reads in that colour.
function Num({ value, bold, muted, tone }) {
  const n = value ?? 0
  const quiet = muted && (n === 0 || value == null)
  return (
    <span className={`sn-num${bold ? ' is-bold' : ''}${quiet ? ' is-quiet' : ''}${tone && !quiet ? ` is-${tone}` : ''}`}>
      {n}
    </span>
  )
}

function EmployeeRow({ row, onOpen }) {
  const open = () => onOpen(row)
  return (
    <tr
      className="is-click" onClick={open} tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') open() }}
      title="عرض التفاصيل اليومية"
    >
      <td><PersonCell name={row.name} sub={row.email} /></td>
      <td><DeptSectionCell department={row.department} section={row.section} /></td>
      <td className="is-center"><Num value={row.expected_days} /></td>
      <td className="is-center"><Num value={row.present_days} bold /></td>
      <td className="is-center"><Num value={row.on_leave_days} muted /></td>
      <td className="is-center"><Num value={row.excused_days} muted tone="lav" /></td>
      <td className="is-center"><Num value={row.excused_deducted_days} muted /></td>
      <td className="is-center"><Num value={row.excused_not_deducted_days} muted /></td>
      <td className="is-center"><Num value={row.absent_days} muted /></td>
      {/* Part of the absence count on its right, never an addition to it. */}
      <td className="is-center" title={REJECTION_COPY.rejectedDaysHint}>
        <Num value={row.rejected_days} muted tone="rose" />
      </td>
      <td className="is-center"><Num value={row.missing_checkouts} muted tone="sand" /></td>
      <td><span className="num" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{row.total_work_hours_formatted ?? fmtHours(row.total_work_hours)}</span></td>
      <td><RatePill rate={row.attendance_rate} /></td>
      <td><ChevronLeft size={16} className="sn-muted" /></td>
    </tr>
  )
}

// `field` = sortable (monthly whitelist: name, email, department, section,
// expected_days, present_days, on_leave_days, absent_days, excused_days,
// excused_deducted_days, excused_not_deducted_days, rejected_days,
// missing_checkouts, total_work_hours, attendance_rate). Last column is the
// row-open chevron.
//
// Column order mirrors the XLSX headers so the file and the screen read the
// same way: … أيام الإجازة، أيام الغياب بعذر، منها مخصومة من الرصيد،
// منها غير مخصومة، أيام الغياب بدون عذر، منها تسجيلات مرفوضة، …
//
// `absent_days` no longer contains excused absences, so it is labelled for what
// it now is: غياب بدون عذر. The reconciliation is
// expected = present + on_leave + excused + absent.
//
// `rejected_days` is NOT another slice of the month: it annotates `absent_days`,
// which already contains those days, so it sits right after it and is never
// added into any total. It counts what a refusal actually cost — a refused
// check-in with no accepted one in its place; a day re-recorded correctly after
// a refusal is a present day and is not counted here.
const COLS = [
  { label: 'الموظف', field: 'name' },
  { label: 'القسم', field: 'department' },
  { label: 'أيام العمل', field: 'expected_days', center: true },
  { label: 'الحضور', field: 'present_days', center: true },
  { label: 'الإجازات', field: 'on_leave_days', center: true },
  { label: LEAVE_COPY.excusedStatus, field: 'excused_days', center: true },
  { label: LEAVE_COPY.deductedFromBalance, field: 'excused_deducted_days', center: true },
  { label: LEAVE_COPY.notDeductedFromBalance, field: 'excused_not_deducted_days', center: true },
  { label: LEAVE_COPY.absentNoExcuse, field: 'absent_days', center: true },
  {
    label: REJECTION_COPY.rejectedDays, field: 'rejected_days', center: true,
    title: REJECTION_COPY.rejectedDaysHint,
  },
  { label: 'انصراف ناقص', field: 'missing_checkouts', center: true },
  { label: 'إجمالي الساعات', field: 'total_work_hours' },
  { label: 'نسبة الحضور', field: 'attendance_rate' },
  { label: '' },
]

export default function AttendanceMonthlyReportPage() {
  const { user, canViewLocations } = useAuth()
  const navigate = useNavigate()
  // Which unit pickers this viewer gets — the server scopes every listing to
  // the people they supervise (D2); see utils/attendanceScope.
  const filterScope = attendanceFilterScope(user, { withGrants: true })
  const hasFullAccess = filterScope.pickDepartment
  const showSections = hasFullAccess || filterScope.departmentId != null

  const initial = lastMonthRange()
  // The whole view — range, filters, sorting — lives in the URL, not in
  // component state: opening an employee's details and coming back remounts
  // this page, and only the URL survives that round trip. That covers both ways
  // back — the browser's own button replays the URL we left behind, and the
  // details page's back link replays the copy we hand it — so a filtered view
  // comes back filtered. Absent params (the sidebar link) still mean "last
  // month, no filters".
  const [query, setQuery] = useSearchParams()
  // `??`, not `||`: an explicitly emptied picker (from=) must stay empty —
  // only an absent param falls back to the default month.
  const { from, to } = useMemo(() => ({
    from: query.get('from') ?? initial.from,
    to: query.get('to') ?? initial.to,
  }), [query, initial.from, initial.to])
  const departmentId = query.get('department_id') ?? ''
  const sectionId = query.get('section_id') ?? ''
  const search = query.get('search') ?? ''
  const workLocationId = query.get('work_location_id') ?? ''
  // "Only rows with …" filters — totals are recomputed server-side over the
  // surviving rows, so the tiles/footer stay consistent with the table.
  const hasAbsences = query.get('has_absences') === '1'
  const hasMissingCheckouts = query.get('has_missing_checkouts') === '1'
  // Memoised on `query` (itself memoised on location.search by the router): a
  // fresh object every render would keep re-triggering the fetch effect below.
  const sort = useMemo(() => {
    const field = query.get('sort_by')
    return field ? { field, dir: query.get('sort_direction') === 'desc' ? 'desc' : 'asc' } : null
  }, [query])

  // `replace` so picking a range doesn't stack history entries between the
  // report and whatever the user came from.
  const setRange = useCallback((range) => {
    setQuery(prev => {
      const next = new URLSearchParams(prev)
      next.set('from', range.from)
      next.set('to', range.to)
      return next
    }, { replace: true })
  }, [setQuery])
  // Single writer for every filter above. A param is dropped when its value is
  // empty/false, so the unfiltered view keeps a clean URL and the readers'
  // defaults stay the only place a default is spelled out.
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
  // Picking a department invalidates the chosen section (the API 422s on a
  // section that doesn't belong to it), so both move in one write — clearing it
  // from an effect afterwards would also wipe a section restored from the URL.
  const setDepartmentId = useCallback(v => patchQuery({ department_id: v, section_id: '' }), [patchQuery])
  const setSectionId = useCallback(v => patchQuery({ section_id: v }), [patchQuery])
  const setSearch = useCallback(v => patchQuery({ search: v }), [patchQuery])
  const setWorkLocationId = useCallback(v => patchQuery({ work_location_id: v }), [patchQuery])
  const setHasAbsences = useCallback(v => patchQuery({ has_absences: v }), [patchQuery])
  const setHasMissingCheckouts = useCallback(v => patchQuery({ has_missing_checkouts: v }), [patchQuery])
  const setSort = useCallback(
    s => patchQuery({ sort_by: s?.field ?? '', sort_direction: s?.dir ?? '' }),
    [patchQuery],
  )

  const [departments, setDepartments] = useState([])
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // A department manager has no department picker but may filter by the
  // sections of the department they run; section and office managers get
  // neither (their scope is a single unit).
  const sectionDeptId = hasFullAccess ? departmentId : (filterScope.departmentId ?? '')
  const sections = useDeptSections(sectionDeptId, departments, { canFetch: user?.role === 'admin' })
  const reqRef = useRef(0)

  const span = spanDays(from, to)
  const rangeInvalid = Boolean(from && to && to < from)
  const rangeTooLong = span > MAX_RANGE_DAYS
  const rangeError = rangeInvalid
    ? 'تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية'
    : rangeTooLong
      ? `النطاق يتجاوز الحد الأقصى (${MAX_RANGE_DAYS} يوماً)`
      : ''

  // The /attendance/departments route allows every attendance viewer, and
  // managers need it for their own department's nested sections.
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
    if (workLocationId)      params.work_location_id = workLocationId
    if (hasAbsences)         params.has_absences = 1
    if (hasMissingCheckouts) params.has_missing_checkouts = 1
    return { ...params, ...sortParams(sort) }
  }, [from, to, departmentId, sectionId, search, workLocationId, hasAbsences, hasMissingCheckouts, sort])

  const fetchReport = useCallback(async () => {
    if (!from || !to || rangeInvalid || rangeTooLong) return
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/attendance/report/monthly', { params: buildParams() })
      if (reqId !== reqRef.current) return
      setReport(res.data ?? null)
    } catch (err) {
      if (reqId === reqRef.current) { setReport(null); setError(readApiError(err)) }
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [from, to, rangeInvalid, rangeTooLong, buildParams])

  useEffect(() => { fetchReport() }, [fetchReport])

  useEffect(() => {
    const handler = () => fetchReport()
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchReport])

  const isLastMonth = from === initial.from && to === initial.to
  const tm = thisMonthRange()
  const isThisMonth = from === tm.from && to === tm.to

  const rows = report?.rows ?? []
  const totals = report?.totals ?? {}

  const openEmployee = (row) => {
    // Hand the details page a copy of the exact view we're leaving, so its back
    // link can replay it verbatim. from/to go in resolved — the default month
    // is absent from our URL, but the details page needs a concrete range.
    const back = new URLSearchParams(query)
    back.set('from', from)
    back.set('to', to)
    const next = new URLSearchParams({
      user_id: String(row.user_id), from, to, back: back.toString(),
    })
    navigate(`/admin/attendance/employee?${next}`)
  }

  return (
    <Page>
      <PageHeader
        title="التقرير الشهري"
        subtitle="تتبّع أيام العمل والإجازات والغياب لكل موظف خلال الفترة. اضغط على أي موظف لعرض تفاصيله اليومية."
        actions={(
          /* The monthly workbook gained an inserted «منها تسجيلات مرفوضة» column
             right after «أيام الغياب بدون عذر», shifting every later column by
             one — the same order as COLS above. Nothing here reads the file
             back, so there is no fixed index to update. */
          <ExportButton
            url="/attendance/report/monthly" params={buildParams()}
            filename="attendance-monthly-report.xlsx" disabled={Boolean(rangeError)}
          />
        )}
      />

      {!rangeError && (
        <div className="sn-metricgrid is-5">
          <MetricCard icon={Users} tone="sage" label="الموظفون" loading={loading && !report}
            value={(totals.employees ?? 0).toLocaleString('en-US')} />
          <MetricCard icon={UserCheck} tone="sky" label="أيام الحضور" loading={loading && !report}
            value={(totals.present_days ?? 0).toLocaleString('en-US')} />
          <MetricCard icon={Plane} tone="sand" label="أيام الإجازة" loading={loading && !report}
            value={(totals.on_leave_days ?? 0).toLocaleString('en-US')}
            sub={`${totals.excused_days ?? 0} ${LEAVE_COPY.excusedStatus}`} />
          {/* The sub-line names the refused days *inside* this figure — they are
              already counted here, so the card total is never their sum. */}
          <MetricCard icon={UserX} tone="rose" label={LEAVE_COPY.absentNoExcuse} loading={loading && !report}
            value={(totals.absent_days ?? 0).toLocaleString('en-US')}
            sub={`${totals.rejected_days ?? 0} ${REJECTION_COPY.rejectedDays}`} />
          <MetricCard icon={Clock} tone="lav" label="إجمالي الساعات" loading={loading && !report}
            value={clockHours(totals.total_work_hours)} />
        </div>
      )}

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="ابحث عن موظف" />
        <div className="sn-range" aria-label="الفترة">
          <input type="date" className="sn-date" value={from} onChange={e => setRange({ from: e.target.value, to })} aria-label="من" />
          <span>—</span>
          <input
            type="date" className={`sn-date${rangeError ? ' is-invalid' : ''}`}
            value={to} onChange={e => setRange({ from, to: e.target.value })} aria-label="إلى"
          />
        </div>
        <ToggleChip label="الشهر الماضي" active={isLastMonth} onChange={() => setRange(lastMonthRange())} />
        <ToggleChip label="هذا الشهر" active={isThisMonth} onChange={() => setRange(thisMonthRange())} />
        {hasFullAccess && <DepartmentSelect departments={pickableDepartments(departments, filterScope)} value={departmentId} onChange={setDepartmentId} />}
        {/* A department manager sees it too — fed from the department they run */}
        {showSections && <SectionSelect sections={sections} value={sectionId} onChange={setSectionId} disabled={hasFullAccess && !departmentId} />}
        {canViewLocations && <WorkLocationSelect value={workLocationId} onChange={setWorkLocationId} />}
        <ToggleChip
          label="غياب بدون عذر فقط" icon={UserX}
          active={hasAbsences} onChange={setHasAbsences}
          title="عرض الموظفين الذين لديهم أيام غياب بدون عذر فقط، تُعاد الإجماليات على الصفوف الظاهرة"
        />
        <ToggleChip
          label="انصراف ناقص فقط" icon={AlertTriangle}
          active={hasMissingCheckouts} onChange={setHasMissingCheckouts}
          title="عرض الموظفين الذين لديهم انصراف غير مسجّل فقط، تُعاد الإجماليات على الصفوف الظاهرة"
        />
      </Toolbar>

      {!rangeError && <GeoIndicators geo={report?.geo} />}

      <TableCard
        title="سجل الفترة"
        subtitle={report && !rangeError
          ? `${fmtDate(report.from)} — ${fmtDate(report.to)} · ${report.working_days} يوم عمل`
          : ' '}
        banner={error && !rangeError && <div className="sn-banner is-error"><AlertTriangle size={14} />{error}</div>}
        footer={!loading && !rangeError && rows.length > 0 && (
          <TableFoot shown={rows.length} page={1} lastPage={1} />
        )}
      >
        {rangeError ? (
          <EmptyState icon={CalendarRange} title="نطاق غير صالح" hint={rangeError} />
        ) : !loading && rows.length === 0 ? (
          <EmptyState icon={Users} title={error ? 'تعذّر تحميل التقرير' : 'لا يوجد موظفون مطابقون في هذه الفترة'} />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>
                {COLS.map((c, i) => (
                  <SortableTh
                    key={i} label={c.label} field={c.field} sort={sort} onSort={setSort}
                    align={c.center ? 'center' : 'right'} title={c.title}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={COLS.length} />
                : rows.map((r, idx) => <EmployeeRow key={r.user_id ?? idx} row={r} onOpen={openEmployee} />)}
            </tbody>
            {!loading && rows.length > 0 && (
              <tfoot>
                <tr className="sn-totalrow">
                  <td>الإجمالي · {totals.employees ?? rows.length} موظف</td>
                  <td />
                  <td className="is-center"><Num value={totals.expected_days} bold /></td>
                  <td className="is-center"><Num value={totals.present_days} bold /></td>
                  <td className="is-center"><Num value={totals.on_leave_days} bold /></td>
                  <td className="is-center"><Num value={totals.excused_days} bold /></td>
                  <td className="is-center"><Num value={totals.excused_deducted_days} bold /></td>
                  <td className="is-center"><Num value={totals.excused_not_deducted_days} bold /></td>
                  <td className="is-center"><Num value={totals.absent_days} bold /></td>
                  <td className="is-center" title={REJECTION_COPY.rejectedDaysHint}><Num value={totals.rejected_days} bold /></td>
                  <td className="is-center"><Num value={totals.missing_checkouts} bold /></td>
                  <td><span className="num" style={{ whiteSpace: 'nowrap' }}>{fmtHours(totals.total_work_hours)}</span></td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </TableCard>
    </Page>
  )
}
