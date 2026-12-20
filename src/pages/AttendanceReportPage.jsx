import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import {
  CalendarOff, X, MapPin, UserCheck, AlertTriangle, Plane, Clock, ImageOff, ExternalLink, Loader2,
  ShieldCheck, ShieldX, ArrowLeft, Undo2, CalendarCheck,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { MetricCard } from '../components/ui/sunaa'
import {
  Page, PageHeader, Toolbar, Tabs, TableCard, EmptyState, PersonCell, SkeletonRows, IconButton,
} from '../components/ui/page'
import { DepartmentSelect, SectionSelect, SearchInput, WorkLocationSelect } from '../components/attendance/filters'
import GeoIndicators from '../components/attendance/GeoIndicators'
import { ExportButton, SortableTh } from '../components/attendance/controls'
import RejectRecordModal from '../components/attendance/RejectRecordModal'
import CorrectCheckoutModal from '../components/attendance/CorrectCheckoutModal'
import { readCorrection, correctionTooltip } from '../utils/attendanceCorrection'
import UndoExcuseModal from '../components/leave/UndoExcuseModal'
import ReturnToWorkModal from '../components/leave/ReturnToWorkModal'
import { sortParams } from '../utils/attendanceQuery'
import { damascusToday } from '../utils/attendanceCapture'
import { useDeptSections } from '../utils/useDeptSections'
import { attendanceFilterScope, pickableDepartments } from '../utils/attendanceScope'
import { canManageRow } from '../utils/attendancePermissions'
import { leaveTypeName, deductsBalance, EXCUSED_META, LEAVE_COPY } from '../utils/leave'
import {
  readRejection, canRejectRecord, formatRejectedAt, REJECTION_COPY,
} from '../utils/attendanceRejection'
import LeaveStatusBadge from '../components/ui/LeaveStatusBadge'
import LeaveExcuseBadge from '../components/ui/LeaveExcuseBadge'
import DeductsBalanceBadge from '../components/ui/DeductsBalanceBadge'

const ATTENDANCE_TIME_ZONE = 'Asia/Damascus'

// ── Date/time helpers (backend sends "Y-m-d H:i:s") ──────────────────────────
function toDate(value) {
  if (!value) return null
  const d = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? null : d
}
function fmtTime(value) {
  const d = toDate(value)
  return d ? d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', timeZone: ATTENDANCE_TIME_ZONE }) : null
}
function fmtDate(value) {
  const d = toDate(value)
  return d ? d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: ATTENDANCE_TIME_ZONE }) : '—'
}
function fmtDateTime(value) {
  const d = toDate(value)
  if (!d) return '—'
  return `${fmtDate(value)} — ${fmtTime(value)}`
}
// The orphan check-in row id needed by the correction endpoint isn't named
// explicitly in the report payload, so read the common variants defensively.
function getRecordId(row) {
  return row?.record_id ?? row?.check_in_id ?? row?.checkin_id ?? row?.attendance_id ?? row?.id ?? null
}

// ── Section / status meta (consistent colours across the report) ─────────────
const SECTIONS = [
  { key: 'present',          label: 'الحاضرون' },
  { key: 'checked_in',       label: 'داخل الآن' },
  { key: 'checked_out',      label: 'أكملوا الدوام' },
  { key: 'missing_checkout', label: 'خروج غير مسجّل' },
  { key: 'on_leave',         label: 'في إجازة' },
  // Disjoint from on_leave: an absence HR justified after the fact appears only
  // here, never among the planned-leave rows.
  { key: 'excused',          label: LEAVE_COPY.excusedStatus },
  // Days whose check-in HR refused and the employee has not re-recorded. They
  // appear in no other section and count as absent everywhere else.
  { key: 'rejected', label: REJECTION_COPY.section, title: REJECTION_COPY.sectionHint },
]

// The design's four figures; every section keeps its count on its tab.
const METRICS = [
  { key: 'present',          label: 'الحاضرون',        icon: UserCheck,     tone: 'sage' },
  { key: 'checked_in',       label: 'داخل الآن',        icon: Clock,         tone: 'sky' },
  { key: 'on_leave',         label: 'في إجازة',         icon: Plane,         tone: 'sand' },
  { key: 'missing_checkout', label: 'خروج غير مسجّل',  icon: AlertTriangle, tone: 'rose' },
]

const STATUS_META = {
  present:          { label: 'حاضر',          tone: 'sage' },
  checked_in:       { label: 'في العمل',       tone: 'sage' },
  checked_out:      { label: 'مكتمل',          tone: 'muted' },
  missing_checkout: { label: 'خروج غير مسجّل', tone: 'sand' },
  on_leave:         { label: 'في إجازة',       tone: 'sky' },
  excused:          { label: EXCUSED_META.label, tone: 'lav' },
  // Derived, never a raw record's `status` — a refusal lives in `rejected_at`.
  rejected:         { label: REJECTION_COPY.dayStatus, tone: 'rose' },
}

// ── Small atoms ──────────────────────────────────────────────────────────────
function StatusBadge({ status }) {
  const m = STATUS_META[status]
  if (!m) return <span className="sn-muted">—</span>
  return <span className={`sn-pill sn-tone-${m.tone}`}>{m.label}</span>
}

function DeptSectionCell({ department, section }) {
  if (!department && !section) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell" style={{ whiteSpace: 'nowrap' }}>
      <b style={{ fontWeight: 600 }}>{department ?? '—'}</b>
      {section && <small>{section}</small>}
    </div>
  )
}

function MapLink({ loc }) {
  const lat = loc?.latitude, lng = loc?.longitude
  if (lat == null || lng == null) return null
  return (
    <a
      className="sn-iconbtn" href={`https://www.google.com/maps?q=${lat},${lng}`}
      target="_blank" rel="noopener noreferrer" title="عرض الموقع على الخريطة" aria-label="عرض الموقع على الخريطة"
    >
      <MapPin size={14} />
    </a>
  )
}

function SelfieThumb({ url, onClick }) {
  const [err, setErr] = useState(false)
  if (!url) return null
  if (err) {
    return <span className="sn-thumb is-broken" title="تعذّر تحميل الصورة"><ImageOff size={13} /></span>
  }
  return (
    <button type="button" className="sn-thumb" onClick={onClick} title="عرض الصورة" aria-label="عرض الصورة">
      <img src={url} alt="" onError={() => setErr(true)} />
    </button>
  )
}

// Check-in / check-out compound cell: time + selfie thumb + map pin.
function PunchCell({ time, selfie, loc, onViewSelfie, label, missing }) {
  const t = fmtTime(time)
  if (!t && missing) return <span className="sn-pill sn-tone-sand">لم يُسجَّل</span>
  if (!t) return <span className="sn-muted">—</span>
  return (
    <span className="sn-timecell">
      <b style={{ fontWeight: 600 }}>{t}</b>
      <SelfieThumb url={selfie} onClick={() => onViewSelfie({ url: selfie, label, time })} />
      <MapLink loc={loc} />
    </span>
  )
}

// Display only `work_hours_formatted` from the API ("8h 30m"); it is null until
// the check-out row exists (work still in progress). No client-side formatting.
function WorkHoursCell({ formatted }) {
  if (formatted == null) return <span className="sn-muted">غير مكتمل</span>
  return <span className="num" style={{ fontWeight: 600 }}>{formatted}</span>
}

// The `rejection` block of a refused row: the grounds (rendered from the
// payload's own `reason_label`, never re-derived), the note, and who refused it
// when. This is the audit trail HR will be asked about.
function RejectionCell({ rejection }) {
  if (!rejection) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell" style={{ maxWidth: 280 }}>
      <b style={{ color: 'var(--c-rejected)', fontSize: 12.5 }}>{rejection.label}</b>
      {rejection.note && <small title={rejection.note}>{REJECTION_COPY.note}: {rejection.note}</small>}
      <small>
        {rejection.by ? `${REJECTION_COPY.by}: ${rejection.by}` : ''}
        {rejection.by && rejection.at ? ' · ' : ''}
        {rejection.at ? formatRejectedAt(rejection.at) : ''}
      </small>
    </div>
  )
}

// ── Attendance report row ────────────────────────────────────────────────────
function AttendanceRow({
  row, onViewSelfie, onCorrect, onReject, onUndoReject,
  showActions, showCorrection, showRejection, canReject,
}) {
  const correction = readCorrection(row)
  const rejection = readRejection(row)
  // A refused day has no check-out to be missing — it has no attendance at all,
  // so it must not borrow the "forgot to check out" warning.
  const isMissing = !rejection
    && (row.status === 'missing_checkout' || (row.check_in_time && !row.check_out_time))
  return (
    <tr className={rejection ? 'is-rejected' : undefined}>
      <td><PersonCell name={row.name} sub={row.email} /></td>
      <td><DeptSectionCell department={row.department} section={row.section} /></td>
      <td>
        <PunchCell time={row.check_in_time} selfie={row.check_in_selfie} loc={row.check_in_location}
          onViewSelfie={onViewSelfie} label="صورة الدخول" />
      </td>
      <td>
        <PunchCell time={row.check_out_time} selfie={row.check_out_selfie} loc={row.check_out_location}
          onViewSelfie={onViewSelfie} label="صورة الخروج" missing={isMissing} />
        {correction && (
          <small className="sn-corrected" title={correctionTooltip(correction)}>
            <ShieldCheck size={11} /> تم التصحيح
          </small>
        )}
      </td>
      <td><WorkHoursCell formatted={row.work_hours_formatted} /></td>
      <td><StatusBadge status={row.status} /></td>
      {showRejection && <td><RejectionCell rejection={rejection} /></td>}
      {showActions && (
        <td>
          <div className="sn-rowactions">
            {showCorrection && isMissing && !correction && canManageRow(row) && (
              <Button size="sm" onClick={() => onCorrect(row)}>
                <Clock size={13} /> تصحيح الخروج
              </Button>
            )}
            {/* A refusal is offered on rows that still stand, undo on the ones
                already refused — never both, and neither on a row this viewer
                cannot reach (it could only come back 403). */}
            {canReject && (rejection ? (
              <Button variant="ghost" size="sm" onClick={() => onUndoReject(row)}>
                <ShieldCheck size={13} /> {REJECTION_COPY.undo}
              </Button>
            ) : (
              <Button variant="ghost" size="sm" className="sn-btn-reject" onClick={() => onReject(row)} title="رفض تسجيل غير مطابق — الموقع أو الصورة">
                <ShieldX size={13} /> {REJECTION_COPY.reject}
              </Button>
            ))}
            {showCorrection && correction && <span className="sn-muted" style={{ fontSize: 12 }}>{fmtDateTime(correction.at)}</span>}
          </div>
        </td>
      )}
    </tr>
  )
}

// ── Leave / excuse report row ────────────────────────────────────────────────
// Serves both leave sections. On an excused row the `excuse` block behind the
// absence — its reason and who recorded it — is the audit trail HR needs, so it
// gets its own columns rather than a tooltip.
function LeaveReportRow({ row, showExcuse, onUndoExcuse, onReturnToWork }) {
  const excuse = row.excuse ?? null
  const deducts = deductsBalance(row)
  return (
    <tr>
      <td><PersonCell name={row.name} sub={row.email} /></td>
      <td><DeptSectionCell department={row.department} section={row.section} /></td>
      <td>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
          <span className="sn-pill sn-tone-sky">{leaveTypeName(row)}</span>
          {deducts === false && <DeductsBalanceBadge deducts={false} compact short />}
        </div>
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(row.start_date)} — {fmtDate(row.end_date)}</td>
      <td>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <LeaveStatusBadge status='approved_leave' />
          {row.is_excuse && <LeaveExcuseBadge compact />}
        </div>
      </td>
      {showExcuse && (
        <>
          <td>
            {excuse?.reason
              ? <div className="sn-clamp2" style={{ fontSize: 12.5, maxWidth: 260 }} title={excuse.reason}>{excuse.reason}</div>
              : <span className="sn-muted">—</span>}
          </td>
          <td style={{ whiteSpace: 'nowrap' }}>{excuse?.recorded_by ?? 'الموارد البشرية'}</td>
          {/* Only an HR-filed excuse can be undone — an employee's own request
              is decided through its approval chain and the endpoint answers 422
              for one. The section is excuses by definition, so `is_excuse` is
              belt and braces against a row that arrived without its block. */}
          <td>
            <div className="sn-rowactions">
              {row.is_excuse && excuse?.leave_request_id && canManageRow(row) ? (
                <Button variant="ghost" size="sm" onClick={() => onUndoExcuse(row)} title={LEAVE_COPY.undoExcuseTitle}>
                  <Undo2 size={13} /> {LEAVE_COPY.undoExcuse}
                </Button>
              ) : <span className="sn-muted">—</span>}
            </div>
          </td>
        </>
      )}
      {/* Planned leave: the employee turned up anyway. Not an undo — the leave
          ends at the days actually taken and the approval stands — but it is
          what frees today for a check-in, which is why it belongs on the daily
          board and not only in the leave register. */}
      {!showExcuse && (
        <td>
          <div className="sn-rowactions">
            {row.leave_request_id && canManageRow(row) ? (
              <Button variant="ghost" size="sm" onClick={() => onReturnToWork(row)} title={LEAVE_COPY.returnToWorkTitle}>
                <CalendarCheck size={13} /> {LEAVE_COPY.returnToWork}
              </Button>
            ) : <span className="sn-muted">—</span>}
          </div>
        </td>
      )}
    </tr>
  )
}

// ── Selfie preview modal ─────────────────────────────────────────────────────
function SelfiePreview({ data, onClose }) {
  const [status, setStatus] = useState('loading')
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sn-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sn-dialog sn-photo" role="dialog" aria-modal="true" aria-label={data.label ?? 'الصورة'}>
        <div className="sn-photo-head">
          <div style={{ minWidth: 0 }}>
            <b>{data.label ?? 'الصورة'}</b>
            <small>{fmtDateTime(data.time)}</small>
          </div>
          <div className="sn-rowactions">
            {status === 'loaded' && (
              <IconButton label="فتح في تبويب جديد" onClick={() => window.open(data.url, '_blank', 'noopener,noreferrer')}>
                <ExternalLink size={15} />
              </IconButton>
            )}
            <IconButton label="إغلاق" onClick={onClose}><X size={16} /></IconButton>
          </div>
        </div>
        <div className="sn-photo-frame">
          {status === 'loading' && (
            <div className="sn-photo-state"><Loader2 size={24} className="animate-spin" /><span>جارٍ تحميل الصورة...</span></div>
          )}
          {status === 'error' && (
            <div className="sn-photo-state"><ImageOff size={28} /><span>تعذّر تحميل الصورة</span></div>
          )}
          <img
            src={data.url} alt={data.label ?? 'صورة'}
            onLoad={() => setStatus('loaded')} onError={() => setStatus('error')}
            style={{ display: status === 'loaded' ? 'block' : 'none' }}
          />
        </div>
      </div>
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────────────────────

export default function AttendanceReportPage() {
  const { user, canViewLocations } = useAuth()
  const toast = useToast()
  // Which unit pickers this viewer gets — the server scopes every listing to
  // the people they supervise (D2); see utils/attendanceScope.
  const filterScope = attendanceFilterScope(user, { withGrants: true })
  const hasFullAccess = filterScope.pickDepartment
  const showSections = hasFullAccess || filterScope.departmentId != null

  const [date, setDate]           = useState('')
  const [workLocationId, setWorkLocationId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [search, setSearch]       = useState('')
  const [departments, setDepartments] = useState([])

  const [report, setReport]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [section, setSection] = useState('present')
  const [selfie, setSelfie]   = useState(null)
  const [correcting, setCorrecting] = useState(null)
  // { row, mode } — one dialog for both directions of a refusal.
  const [rejecting, setRejecting]   = useState(null)
  // The excused row whose HR excuse is being retracted.
  const [undoingExcuse, setUndoingExcuse] = useState(null)
  // The on-leave row whose employee turned up at work anyway.
  const [returningToWork, setReturningToWork] = useState(null)
  // Applied to the rows of every report section; null keeps the documented
  // per-section default order.
  const [sort, setSort] = useState(null)

  // A department manager has no department picker but may filter by the
  // sections of the department they run; section and office managers get
  // neither (their scope is a single unit).
  const sectionDeptId = hasFullAccess ? departmentId : (filterScope.departmentId ?? '')
  const sections = useDeptSections(sectionDeptId, departments, { canFetch: user?.role === 'admin' })
  const reqRef = useRef(0)

  // The /attendance/departments route allows every attendance viewer, and
  // managers need it for their own department's nested sections.
  useEffect(() => {
    api.get('/attendance/departments')
      .then(res => setDepartments(res.data.departments ?? []))
      .catch(() => setDepartments([]))
  }, [])

  // Clear an orphan section whenever the department changes.
  useEffect(() => { setSectionId('') }, [departmentId])

  // Shared by the fetch and the XLSX export so the file mirrors the view.
  const buildParams = useCallback(() => {
    const params = {}
    if (date)          params.date          = date
    if (departmentId)  params.department_id = departmentId
    if (sectionId)     params.section_id    = sectionId
    if (search.trim()) params.search        = search.trim()
    if (workLocationId) params.work_location_id = workLocationId
    return { ...params, ...sortParams(sort) }
  }, [date, departmentId, sectionId, search, workLocationId, sort])

  const fetchReport = useCallback(async () => {
    const reqId = ++reqRef.current
    setLoading(true)
    try {
      const res = await api.get('/attendance/report', { params: buildParams() })
      if (reqId !== reqRef.current) return
      setReport(res.data ?? null)
    } catch {
      if (reqId === reqRef.current) setReport(null)
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [buildParams])

  useEffect(() => { fetchReport() }, [fetchReport])

  useEffect(() => {
    const handler = () => fetchReport()
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchReport])

  const summary = report?.summary ?? {}
  const countFor = key => summary[key] ?? (Array.isArray(report?.[key]) ? report[key].length : 0)

  const isExcusedSection = section === 'excused'
  const isLeaveSection = section === 'on_leave' || isExcusedSection
  const isRejectedSection = section === 'rejected'
  const rows = report?.[section] ?? []
  const showCorrection = section === 'missing_checkout'
  // Refusing is offered on every attendance section, not just one: the row is
  // wherever the employee currently sits, and the point of refusing is to move
  // them out of it.
  const showActions = !isLeaveSection

  // `field` = sortable (report whitelist: name, email, department, section,
  // status, check_in_time, check_out_time, work_hours — applies to all sections).
  const ATT_COLS = [
    { label: 'الموظف', field: 'name' },
    { label: 'القسم', field: 'department' },
    { label: 'الدخول', field: 'check_in_time' },
    { label: 'الخروج', field: 'check_out_time' },
    { label: 'ساعات العمل', field: 'work_hours' },
    { label: 'الحالة', field: 'status' },
  ]
  const LEAVE_COLS = [
    { label: 'الموظف', field: 'name' },
    { label: 'القسم', field: 'department' },
    { label: 'نوع الإجازة' },
    { label: 'الفترة' },
    { label: 'حالة الإجازة' },
  ]
  // Both leave sections get an actions column now — the excused half retracts
  // an entry filed by mistake, the planned half ends a leave the employee came
  // back from early. The excused one carries two more columns for the excuse
  // behind the absence, which planned leave has nothing to put in.
  const cols = isLeaveSection
    ? (isExcusedSection
        ? [...LEAVE_COLS, { label: 'سبب العذر' }, { label: 'مسجّل بواسطة' }, { label: '' }]
        : [...LEAVE_COLS, { label: '' }])
    : [
        ...ATT_COLS,
        ...(isRejectedSection ? [{ label: 'تفاصيل الرفض' }] : []),
        ...(showActions ? [{ label: '' }] : []),
      ]

  const activeMeta = SECTIONS.find(s => s.key === section)
  const reportDate = report?.date || date || ''

  const emptyLabel = {
    present:          'لا يوجد حاضرون في هذا اليوم',
    checked_in:       'لا أحد داخل العمل حالياً',
    checked_out:      'لم يُكمل أحد الدوام بعد',
    missing_checkout: 'لا توجد سجلات خروج غير مكتملة',
    on_leave:         'لا يوجد موظفون في إجازة معتمدة',
    excused:          'لا توجد أيام غياب مسجَّل عنها عذر في هذا اليوم',
    rejected:         REJECTION_COPY.sectionEmpty,
  }[section]

  const hasFilters = Boolean(date || departmentId || sectionId || search || workLocationId)

  // A configured holiday (the weekly calendar is currently all seven days) —
  // the board would otherwise read as if everyone is absent, so show an
  // explicit non-working-day state instead. Never derived here: `working_day`
  // is the server's answer.
  const nonWorkingDay = !loading && report?.working_day === false

  // One refusal can move two rows *and* move the employee between sections, so
  // the whole report is pulled again rather than patching the row in place.
  const afterRejection = (payload) => {
    if (payload?.message) toast.success(payload.message)
    fetchReport()
  }

  const sectionHint = section === 'missing_checkout' && countFor('missing_checkout') > 0
    ? 'يُغلق اليوم تلقائياً الساعة 22:00، صحّح الخروج لاحتساب ساعات العمل'
    : isExcusedSection ? LEAVE_COPY.excusedSectionHint : null

  return (
    <Page>
      <PageHeader
        title="التقرير اليومي"
        subtitle={reportDate
          ? `ملخّص يوم العمل وتفاصيل الحضور لكل موظف · ${fmtDate(reportDate)}`
          : 'ملخّص يوم العمل وتفاصيل الحضور لكل موظف.'}
        actions={(
          /* The unrestricted workbook has 8 sheets (الحضور، لم ينصرفوا بعد،
             المنصرفون، انصراف مفقود، الإجازات، الغياب بعذر، تسجيلات مرفوضة،
             الملخص); report_section restricts it to the active tab's sheet plus
             the summary, so the file matches what's on screen. `excused` is a
             valid section as of v9.1, `rejected` as of the refusal release —
             which also added a `تسجيلات مرفوضة` row to the summary sheet.
             Nothing here reads the file back, so there is no fixed index to
             update. */
          <ExportButton
            url="/attendance/report" params={{ ...buildParams(), report_section: section }}
            filename="attendance-daily-report.xlsx"
          />
        )}
      />

      {!nonWorkingDay && (
        <div className="sn-metricgrid">
          {METRICS.map(m => (
            <MetricCard
              key={m.key} label={m.label} icon={m.icon} tone={m.tone} loading={loading}
              value={countFor(m.key).toLocaleString('en-US', { minimumIntegerDigits: 2 })}
            />
          ))}
        </div>
      )}

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="اسم الموظف أو بريده" />
        <input type="date" className="sn-date" value={date} onChange={e => setDate(e.target.value)} aria-label="اليوم" />
        {hasFullAccess && <DepartmentSelect departments={pickableDepartments(departments, filterScope)} value={departmentId} onChange={setDepartmentId} />}
        {/* A department manager sees it too — fed from the department they run */}
        {showSections && <SectionSelect sections={sections} value={sectionId} onChange={setSectionId} disabled={hasFullAccess && !departmentId} />}
        {canViewLocations && <WorkLocationSelect value={workLocationId} onChange={setWorkLocationId} />}
        {hasFilters && (
          <Button variant="ghost" onClick={() => { setDate(''); setDepartmentId(''); setSectionId(''); setSearch(''); setWorkLocationId('') }}>
            <X size={14} /> مسح الفلاتر
          </Button>
        )}
      </Toolbar>

      {nonWorkingDay ? (
        /* Non-working day per the server's `working_day` (a configured
           holiday) — no attendance expected */
        <section className="sn-card">
          <EmptyState icon={CalendarOff} title="يوم عطلة" hint="هذا اليوم ليس يوم عمل، لا يُتوقع تسجيل حضور." />
        </section>
      ) : (
        <>
          <GeoIndicators geo={report?.geo} daily />

          <TableCard
            title="تفاصيل يوم العمل"
            subtitle={sectionHint ?? (loading ? ' ' : `${countFor(section).toLocaleString('ar-EG')} · ${activeMeta?.label ?? ''}`)}
            action={(
              <Tabs
                label="قسم التقرير"
                value={section}
                onChange={setSection}
                items={SECTIONS.map(s => ({
                  value: s.key, label: s.label, title: s.title,
                  count: loading ? undefined : countFor(s.key),
                }))}
              />
            )}
            banner={isRejectedSection && (
              /* Two refusals are deliberately absent from this section: a day the
                 employee re-recorded correctly (they are in `present` now) and a
                 check-out refused on its own (its check-in still stands, so they
                 are still in `checked_in`). Both are in the records table. */
              <div className="sn-banner is-info" title={REJECTION_COPY.sectionHint}>
                <span>{REJECTION_COPY.sectionHintShort}</span>
                <Link to="/admin/attendance?rejected=1" className="sn-link" style={{ marginInlineStart: 'auto' }}>
                  {REJECTION_COPY.allRejectedLink}
                  <ArrowLeft size={13} />
                </Link>
              </div>
            )}
          >
            {!loading && rows.length === 0 ? (
              <EmptyState icon={isLeaveSection ? Plane : UserCheck} title={emptyLabel} />
            ) : (
              <table className="sn-table">
                <thead>
                  <tr>
                    {cols.map((c, i) => (
                      <SortableTh key={c.label || i} label={c.label} field={c.field} sort={sort} onSort={setSort} />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? <SkeletonRows cols={cols.length} />
                    : isLeaveSection
                      ? rows.map((r, idx) => (
                          <LeaveReportRow
                            key={r.leave_request_id ?? r.excuse?.leave_request_id ?? r.user_id ?? idx} row={r}
                            showExcuse={isExcusedSection}
                            onUndoExcuse={setUndoingExcuse}
                            onReturnToWork={setReturningToWork}
                          />
                        ))
                      : rows.map((r, idx) => (
                          <AttendanceRow
                            key={getRecordId(r) ?? r.user_id ?? idx} row={r}
                            onViewSelfie={setSelfie} onCorrect={setCorrecting}
                            onReject={row => setRejecting({ row, mode: 'reject' })}
                            onUndoReject={row => setRejecting({ row, mode: 'undo' })}
                            showActions={showActions} showCorrection={showCorrection}
                            showRejection={isRejectedSection}
                            canReject={canRejectRecord(user, r) && getRecordId(r) != null}
                          />
                        ))}
                </tbody>
              </table>
            )}
          </TableCard>
        </>
      )}

      {selfie && <SelfiePreview data={selfie} onClose={() => setSelfie(null)} />}
      {/* A report row only carries the check-in id, so a refusal filed here
          always takes the whole day — the modal says so. */}
      {rejecting && (
        <RejectRecordModal
          mode={rejecting.mode}
          target={{
            recordId: getRecordId(rejecting.row),
            name: rejecting.row.name,
            email: rejecting.row.email,
            type: 'check_in',
            recordedAt: rejecting.row.check_in_time,
            selfieUrl: rejecting.row.check_in_selfie,
            latitude: rejecting.row.check_in_location?.latitude,
            longitude: rejecting.row.check_in_location?.longitude,
            source: rejecting.row,
          }}
          onClose={() => setRejecting(null)}
          onDone={afterRejection}
        />
      )}
      {correcting && (
        <CorrectCheckoutModal
          target={{
            recordId: getRecordId(correcting),
            name: correcting.name,
            checkInTime: correcting.check_in_time,
            date: reportDate || damascusToday(),
          }}
          onClose={() => setCorrecting(null)} onDone={fetchReport}
        />
      )}
      {/* Undoing moves the employee out of «الغياب بعذر» and back among the
          absentees, so the report is pulled again rather than dropping the row.
          The modal raises its own toast — this only refreshes. */}
      {undoingExcuse && (
        <UndoExcuseModal
          target={{
            leaveRequestId: undoingExcuse.excuse?.leave_request_id,
            name: undoingExcuse.name,
            email: undoingExcuse.email,
            startDate: undoingExcuse.start_date,
            endDate: undoingExcuse.end_date,
            leaveTypeName: leaveTypeName(undoingExcuse),
            deductsBalance: undoingExcuse.excuse?.deducts_balance ?? deductsBalance(undoingExcuse),
            reason: undoingExcuse.excuse?.reason,
            recordedBy: undoingExcuse.excuse?.recorded_by,
          }}
          onClose={() => setUndoingExcuse(null)}
          onDone={fetchReport}
        />
      )}
      {/* The employee stops being «في إجازة» for this day and becomes someone
          who can check in, so the board is pulled again rather than dropping the
          row — the counters above move with it. The report is always keyed to
          one day, and that day is why the employee is standing there, so it is
          the return date the form opens on. */}
      {returningToWork && (
        <ReturnToWorkModal
          key={returningToWork.leave_request_id}
          target={{
            leaveRequestId: returningToWork.leave_request_id,
            name: returningToWork.name,
            email: returningToWork.email,
            startDate: returningToWork.start_date,
            endDate: returningToWork.end_date,
            leaveTypeName: leaveTypeName(returningToWork),
            deductsBalance: deductsBalance(returningToWork),
            approvedBy: returningToWork.approved_by,
            defaultReturnedOn: reportDate,
          }}
          onClose={() => setReturningToWork(null)}
          onDone={fetchReport}
        />
      )}
    </Page>
  )
}
