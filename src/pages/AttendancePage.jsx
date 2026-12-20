import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import {
  Fingerprint, MapPin, Camera, X, UserX, Loader2, ImageOff, ExternalLink, Plane, CalendarOff,
  AlertTriangle, ShieldCheck, ShieldX, Clock, ShieldPlus, Undo2, CalendarCheck, SlidersHorizontal,
  ChevronDown,
} from 'lucide-react'
import Button from '../components/ui/Button'
import {
  Page, PageHeader, Toolbar, Tabs, TableCard, TableFoot, EmptyState, PersonCell, SkeletonRows, IconButton,
} from '../components/ui/page'
import LeaveStatusBadge from '../components/ui/LeaveStatusBadge'
import LeaveExcuseBadge from '../components/ui/LeaveExcuseBadge'
import ExcuseLeaveModal from '../components/leave/ExcuseLeaveModal'
import UndoExcuseModal from '../components/leave/UndoExcuseModal'
import ReturnToWorkModal from '../components/leave/ReturnToWorkModal'
import DeductsBalanceBadge from '../components/ui/DeductsBalanceBadge'
import RejectedBadge from '../components/ui/RejectedBadge'
import RejectRecordModal from '../components/attendance/RejectRecordModal'
import { getLeaveUser, getLeaveStart, getLeaveEnd, getLeaveDays, leaveTypeName, deductsBalance, LEAVE_COPY } from '../utils/leave'
import {
  isRejected, canRejectRecord, REJECTION_COPY, REJECTION_REASON_KEYS, REJECTION_REASONS,
} from '../utils/attendanceRejection'
import { SearchInput, WorkLocationSelect } from '../components/attendance/filters'
import { ExportButton, SortableTh, PerPageSelect, ToggleChip, MultiSelect } from '../components/attendance/controls'
import { sortParams } from '../utils/attendanceQuery'
import { useDeptsSections } from '../utils/useDeptSections'
import { attendanceFilterScope, pickableDepartments } from '../utils/attendanceScope'
import { canManageRow } from '../utils/attendancePermissions'

// The system is single-timezone (Asia/Damascus). `recorded_at` is serialized
// as UTC ISO by the backend, so pin formatting to Damascus — otherwise times
// would render in the viewer's browser timezone and disagree with the report.
const ATT_TZ = 'Asia/Damascus'

function formatDate(value) {
  if (!value) return '—'
  const d = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: ATT_TZ })
}

function formatTime(value) {
  if (!value) return ''
  const d = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', timeZone: ATT_TZ })
}

// Surface the API's Arabic message: prefer field-validation errors (e.g.
// errors.section_id when a section doesn't belong to the department), then the
// business-rule top-level `message`. 401 is handled globally by the interceptor.
function readApiError(err) {
  const data = err?.response?.data
  if (data?.errors) return Object.values(data.errors).flat().join('، ')
  if (data?.message) return data.message
  return 'تعذّر تحميل البيانات، حاول مرة أخرى'
}

const TYPE_META = {
  check_in:  { label: 'دخول', tone: 'sage' },
  check_out: { label: 'خروج', tone: 'sand' },
}

// Column defs: `field` marks a header as sortable and must stay inside the
// endpoint's whitelist (records: recorded_at/type/status/work_hours/rejected_at
// + relation employee_name; absent-today: name/role/department;
// approved-leave-users: employee_name/leave_type/start_date/requested_days).
const TABLE_COLS = [
  { label: 'الموظف', field: 'employee_name' },
  { label: 'القسم', field: 'department' },
  { label: 'النوع', field: 'type' },
  { label: 'الوقت', field: 'recorded_at' },
  { label: 'مكان العمل' },
  { label: 'الحالة', field: 'rejected_at' },
  { label: '' },
]
const TABLE_COLS_ABSENT = [
  { label: 'الموظف', field: 'name' },
  { label: 'الدور', field: 'role' },
  { label: 'الإدارة', field: 'department' },
  { label: 'الحالة' },
  { label: '' },
]
const TABLE_COLS_LEAVE = [
  { label: 'الموظف', field: 'employee_name' },
  { label: 'الإدارة' },
  { label: 'نوع الإجازة', field: 'leave_type' },
  { label: 'الفترة', field: 'start_date' },
  { label: 'الأيام', field: 'requested_days' },
  { label: 'الحالة' },
  { label: 'مسجّل بواسطة' },
  // Only ever an excuse's undo — the planned-leave rows in this same table are
  // an approver's decision, not HR's entry, and have nothing to undo here.
  { label: '' },
]

/** A native <select> as a SUNAA filter pill. */
function Pill({ value, onChange, label, children }) {
  return (
    <span className={`sn-filter ${value ? 'is-set' : ''}`} style={{ minWidth: 150 }}>
      <select value={value} onChange={e => onChange(e.target.value)} aria-label={label}>{children}</select>
      <ChevronDown size={15} aria-hidden="true" />
    </span>
  )
}

const ROLE_TONES = { admin: 'sage', chief: 'sand', manager: 'sky', employee: 'muted' }
const ROLE_LABELS = { admin: 'مدير النظام', chief: 'الرئيس الأعلى', manager: 'مدير', employee: 'موظف' }

// ── Badges ────────────────────────────────────────────────────────────────────

function TypeBadge({ type }) {
  const meta = TYPE_META[type]
  if (!meta) return <span className="sn-muted">—</span>
  return <span className={`sn-pill sn-tone-${meta.tone}`}>{meta.label}</span>
}

function RoleBadge({ role }) {
  const key = ROLE_LABELS[role] ? role : 'employee'
  return <span className={`sn-pill sn-tone-${ROLE_TONES[key]}`}>{ROLE_LABELS[key]}</span>
}

// ── Location / selfie cells ───────────────────────────────────────────────────

function LocationLink({ lat, lng }) {
  if (lat == null || lng == null) return null
  return (
    <a
      className="sn-iconbtn" href={`https://www.google.com/maps?q=${lat},${lng}`}
      target="_blank" rel="noopener noreferrer"
      title={`${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`} aria-label="عرض موقع التسجيل على الخريطة"
    >
      <MapPin size={15} />
    </a>
  )
}

// The work location the record was made against (a snapshot — moving the
// employee later doesn't change it) and how it was accepted, when not the
// ordinary automatic way. Records from before geographic attendance have no
// location, and show a dash.
function RecordPlace({ record }) {
  const place = record.work_location?.name
  const special = record.origin && record.origin !== 'auto' ? ORIGIN_LABELS[record.origin] : null
  if (!place && !special) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell">
      {place && <b style={{ fontWeight: 600 }}>{place}</b>}
      {special && <small><span className="sn-pill sn-tone-sky" style={{ padding: '0 8px' }}>{special}</span></small>}
    </div>
  )
}

const ORIGIN_LABELS = { exception: 'استثناء معتمد', admin_correction: 'تصحيح إداري' }

const GEO_STATUS_OPTIONS = [
  ['inside', 'داخل النطاق'],
  ['outside', 'خارج النطاق'],
  ['uncertain', 'غير مؤكد'],
  ['unavailable', 'تعذر التحقق'],
  ['not_checked', 'لم يُتحقق'],
]

// ── Selfie preview modal ──────────────────────────────────────────────────────

function SelfiePreviewModal({ record, onClose }) {
  const [status, setStatus] = useState('loading') // 'loading' | 'loaded' | 'error'
  const u = record.user
  const url = record.selfie_url

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sn-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sn-dialog sn-photo" role="dialog" aria-modal="true" aria-label={`صورة ${u?.name ?? ''}`}>
        <div className="sn-photo-head">
          <div style={{ minWidth: 0 }}>
            <b>{u?.name ?? '—'}</b>
            <small>{formatDate(record.recorded_at)} — {formatTime(record.recorded_at)}</small>
          </div>
          <div className="sn-rowactions">
            {url && status === 'loaded' && (
              <IconButton label="فتح في تبويب جديد" onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}>
                <ExternalLink size={15} />
              </IconButton>
            )}
            <IconButton label="إغلاق" onClick={onClose}><X size={16} /></IconButton>
          </div>
        </div>

        <div className="sn-photo-frame">
          {status === 'loading' && (
            <div className="sn-photo-state">
              <Loader2 size={24} className="animate-spin" />
              <span>جارٍ تحميل الصورة...</span>
            </div>
          )}
          {status === 'error' && (
            <div className="sn-photo-state">
              <ImageOff size={28} />
              <span>تعذّر تحميل الصورة</span>
            </div>
          )}
          {url && (
            <img
              src={url} alt="صورة تسجيل الحضور"
              onLoad={() => setStatus('loaded')}
              onError={() => setStatus('error')}
              style={{ display: status === 'loaded' ? 'block' : 'none' }}
            />
          )}
        </div>

        <div className="sn-photo-foot">
          <TypeBadge type={record.type} />
          <LocationLink lat={record.latitude} lng={record.longitude} />
        </div>
      </div>
    </div>
  )
}

// ── Record row ────────────────────────────────────────────────────────────────

function RecordRow({ record, onViewSelfie, onReject, onUndoReject, canReject }) {
  const u = record.user
  // The backend counts none of a refused event, so its time and hours are
  // struck through and muted — a plain row here would read as counted work.
  const rejected = isRejected(record)
  return (
    <tr className={rejected ? 'is-rejected' : undefined}>
      <td><PersonCell name={u?.name} sub={u?.email} /></td>
      <td><DeptSectionCell department={u?.department?.name} section={u?.section?.name} /></td>
      <td style={{ opacity: rejected ? 0.55 : 1 }}><TypeBadge type={record.type} /></td>
      <td>
        <div className={`sn-titlecell ${rejected ? 'is-struck' : ''}`}>
          <b style={{ fontWeight: 600 }}>{formatTime(record.recorded_at)}</b>
          <small>
            {formatDate(record.recorded_at)}
            {record.work_hours != null && ` · ${record.work_hours_formatted ?? `${record.work_hours} س`}`}
          </small>
        </div>
      </td>
      <td><RecordPlace record={record} /></td>
      <td>
        {rejected
          ? <RejectedBadge source={record} compact />
          : <span className="sn-pill sn-tone-sage">مقبول</span>}
      </td>
      <td>
        <div className="sn-rowactions">
          {/* Gate on the public URL (null for admin-created checkouts), not selfie_path. */}
          {record.selfie_url && (
            <IconButton label="عرض الصورة" onClick={() => onViewSelfie(record)}><Camera size={15} /></IconButton>
          )}
          <LocationLink lat={record.latitude} lng={record.longitude} />
          {/* Hidden where it could only 403 (out of scope), and never offered
              alongside its own undo. */}
          {canReject && (rejected ? (
            <Button variant="ghost" size="sm" onClick={() => onUndoReject(record)}>
              <ShieldCheck size={13} /> {REJECTION_COPY.undo}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" className="sn-btn-reject" onClick={() => onReject(record)} title="رفض تسجيل غير مطابق — الموقع أو الصورة">
              <ShieldX size={13} /> {REJECTION_COPY.reject}
            </Button>
          ))}
        </div>
      </td>
    </tr>
  )
}

// ── Absent row ────────────────────────────────────────────────────────────────

function AbsentRow({ user, onExcuse }) {
  return (
    <tr>
      <td><PersonCell name={user?.name} sub={user?.email} /></td>
      <td><RoleBadge role={user?.role} /></td>
      <td>{user?.department?.name ?? <span className="sn-muted">—</span>}</td>
      <td><span className="sn-pill sn-tone-rose">غائب</span></td>
      <td>
        <div className="sn-rowactions">
          {/* Someone seen only through a unit granted for tracking is watched,
              not managed: the server would refuse the excuse. */}
          {canManageRow(user) ? (
            <Button variant="ghost" size="sm" onClick={() => onExcuse(user)}>
              <ShieldPlus size={13} /> تسجيل عذر / إجازة
            </Button>
          ) : <span className="sn-muted">—</span>}
        </div>
      </td>
    </tr>
  )
}

// Department over section, the same cell the daily report uses.
function DeptSectionCell({ department, section }) {
  if (!department && !section) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell">
      <b style={{ fontWeight: 600 }}>{department ?? '—'}</b>
      {section && <small>{section}</small>}
    </div>
  )
}

// ── Approved-leave row ────────────────────────────────────────────────────────

// Label from the row's resolved type, policy from the row's own
// `deducts_balance` snapshot — the raw `leave_type` string is never switched on
// (new rows hold the type's Arabic label, older ones raw free text).
function LeaveTypePill({ item }) {
  const deducts = deductsBalance(item)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
      <span className="sn-pill sn-tone-sky">{leaveTypeName(item)}</span>
      {deducts === false && <DeductsBalanceBadge deducts={false} compact short />}
    </div>
  )
}

function LeaveRow({ item, onUndoExcuse, onReturnToWork }) {
  const u = getLeaveUser(item)
  const start = getLeaveStart(item)
  const end = getLeaveEnd(item)
  const days = getLeaveDays(item)
  return (
    <tr>
      <td><PersonCell name={u?.name} sub={u?.email} /></td>
      <td>{u?.department?.name ?? <span className="sn-muted">—</span>}</td>
      <td><LeaveTypePill item={item} /></td>
      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(start)} — {formatDate(end)}</td>
      <td>{days != null ? `${days.toLocaleString('ar-EG')} يوم` : '—'}</td>
      <td>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <LeaveStatusBadge status='approved_leave' />
          {item.is_excuse && <LeaveExcuseBadge compact />}
        </div>
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        {item.is_excuse ? (item.creator?.name ?? 'الموارد البشرية') : (item.manager?.name ?? '—')}
      </td>
      {/* Each half of the list gets the action that fits it, and never the
          other's. An excuse is an HR entry that can be retracted outright; a
          planned leave a named manager granted is not HR's to withdraw — what
          HR can record is that the employee turned up anyway, which ends the
          leave at the days actually taken and frees the day for a check-in. */}
      <td>
        <div className="sn-rowactions">
          {item.id == null || !canManageRow(item) ? (
            <span className="sn-muted">—</span>
          ) : item.is_excuse ? (
            <Button variant="ghost" size="sm" onClick={() => onUndoExcuse(item)} title={LEAVE_COPY.undoExcuseTitle}>
              <Undo2 size={13} /> {LEAVE_COPY.undoExcuse}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => onReturnToWork(item)} title={LEAVE_COPY.returnToWorkTitle}>
              <CalendarCheck size={13} /> {LEAVE_COPY.returnToWork}
            </Button>
          )}
        </div>
      </td>
    </tr>
  )
}

// ── Unit and employee pickers (shared by every tab) ──────────────────────────
// Department(s) → dependent section(s) cascade and the employee multi-select.
// The department picker is for viewers who see everyone (admins, HR, the
// General Manager); the section picker also shows for a department manager,
// fed from the department they run. The server scopes every list to the people
// the viewer supervises (D2), so section and office managers get neither.

function UnitFilters({
  hasFullAccess, showSections, departments, departmentIds, setDepartmentIds,
  sections, sectionIds, setSectionIds, employees, userIds, setUserIds,
}) {
  return (
    <>
      {hasFullAccess && (
        <MultiSelect label="الإدارة" options={departments} values={departmentIds} onChange={setDepartmentIds} />
      )}
      {showSections && (
        <MultiSelect
          label="القسم" options={sections} values={sectionIds} onChange={setSectionIds}
          disabled={hasFullAccess && !departmentIds.length} disabledTitle="اختر الإدارة أولاً"
        />
      )}
      {employees.length > 0 && (
        <MultiSelect label="الموظف" options={employees} values={userIds} onChange={setUserIds} />
      )}
    </>
  )
}

// A single day for the absent and approved-leave tabs; empty means today.
function SingleDate({ date, setDate }) {
  return (
    <>
      <input type="date" className="sn-date" value={date} onChange={e => setDate(e.target.value)} aria-label="اليوم" />
      {date && (
        <Button variant="ghost" onClick={() => setDate('')} title="العودة إلى اليوم">
          <X size={14} /> اليوم
        </Button>
      )}
    </>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AttendancePage() {
  const { user, canViewLocations, canViewAttempts } = useAuth()
  const toast = useToast()
  // Which unit pickers this viewer gets — the server scopes every listing to
  // the people they supervise (D2) and the units they were granted tracking
  // over; see utils/attendanceScope.
  const filterScope = useMemo(() => attendanceFilterScope(user, { withGrants: true }), [user])
  const hasFullAccess = filterScope.pickDepartment
  const showSections = hasFullAccess || filterScope.departmentId != null
  // The daily report's «تسجيلات مرفوضة» tab links here with ?rejected=1 to show
  // every refused row — including the two the report deliberately omits (a day
  // re-recorded correctly, and a check-out refused on its own).
  //
  // These two live in the query string rather than component state so the link
  // that sets them and the controls that clear them agree: a filter seeded from
  // the URL but cleared only in state would come back on refresh, and would
  // travel to anyone the URL was shared with. The rest of the filter bar has no
  // URL contract and stays local.
  const [urlParams, setUrlParams] = useSearchParams()
  const rejectedOnly = urlParams.get('rejected') === '1'
  const rejectionReason = REJECTION_REASON_KEYS.includes(urlParams.get('rejection_reason'))
    ? urlParams.get('rejection_reason')
    : ''

  // Replaced, not pushed: `back` should leave the page rather than walk every
  // filter combination tried on the way.
  const updateQuery = (changes) => {
    const next = new URLSearchParams(urlParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setUrlParams(next, { replace: true })
  }
  const setRejectedOnly = v => updateQuery({ rejected: v ? '1' : '' })
  const setRejectionReason = v => updateQuery({ rejection_reason: v })

  // 'records' = attendance log (defaults to today on the backend),
  // 'absent'  = employees with attendance_check who have no check-in for the day,
  // 'leave'   = employees on approved leave for the day (excluded from absent).
  const [view, setView] = useState('records')

  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [page, setPage]       = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal]     = useState(0)
  const [recordsWorkingDay, setRecordsWorkingDay] = useState(null)

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo]     = useState('')
  const [monthValue, setMonthValue] = useState('') // "YYYY-MM" → month/year shorthand
  const [departmentIds, setDepartmentIds] = useState([])
  const [departments, setDepartments]     = useState([])
  const [sectionIds, setSectionIds] = useState([])
  const [userIds, setUserIds]       = useState([])
  const [employees, setEmployees]   = useState([])
  const [search, setSearch]         = useState('')
  const [type, setType]             = useState('')
  const [missingCheckout, setMissingCheckout] = useState(false)
  const [isCorrected, setIsCorrected]         = useState(false)
  const [workLocationId, setWorkLocationId]   = useState('')
  const [origin, setOrigin]                   = useState('')
  const [geoStatus, setGeoStatus]             = useState('')
  const [whMin, setWhMin] = useState('')
  const [whMax, setWhMax] = useState('')
  const [perPage, setPerPage] = useState(25)
  const [sort, setSort]             = useState(null)
  const [absentSort, setAbsentSort] = useState(null)
  const [leaveSort, setLeaveSort]   = useState(null)

  // Section options depend on the chosen departments (avoids the 422 the
  // backend raises when a section doesn't belong to the selected departments).
  // A department manager has no department picker but may filter by the
  // sections of the department they run.
  const scopeDeptId = filterScope.departmentId
  const sectionDeptIds = useMemo(
    () => hasFullAccess
      ? departmentIds
      : (scopeDeptId != null ? [String(scopeDeptId)] : []),
    [hasFullAccess, departmentIds, scopeDeptId]
  )
  const sections = useDeptsSections(sectionDeptIds, departments, { canFetch: user?.role === 'admin' })

  const [selfiePreview, setSelfiePreview] = useState(null)
  const [excuseTarget, setExcuseTarget] = useState(null)
  // The approved-leave row whose HR excuse is being retracted.
  const [undoingExcuse, setUndoingExcuse] = useState(null)
  const [returningToWork, setReturningToWork] = useState(null)
  // { record, mode } — the shared refuse/undo confirm dialog.
  const [rejecting, setRejecting] = useState(null)

  // Absent-today tab — single date (empty = today, resolved by the backend).
  const [absentRows, setAbsentRows]   = useState([])
  const [absentLoading, setAbsentLoading] = useState(true)
  const [absentPage, setAbsentPage]   = useState(1)
  const [absentLastPage, setAbsentLastPage] = useState(1)
  const [absentTotal, setAbsentTotal] = useState(0)
  const [absentDate, setAbsentDate]   = useState('')
  const [resolvedDate, setResolvedDate] = useState('')
  const [absentWorkingDay, setAbsentWorkingDay] = useState(true)
  const [absentError, setAbsentError] = useState('')

  // Approved-leave tab — single date (empty = today, resolved by the backend).
  const [leaveRows, setLeaveRows]     = useState([])
  const [leaveLoading, setLeaveLoading] = useState(true)
  const [leavePage, setLeavePage]     = useState(1)
  const [leaveLastPage, setLeaveLastPage] = useState(1)
  const [leaveTotal, setLeaveTotal]   = useState(0)
  const [leaveDate, setLeaveDate]     = useState('')
  const [leaveResolvedDate, setLeaveResolvedDate] = useState('')
  const [leaveWorkingDay, setLeaveWorkingDay] = useState(true)
  const [leaveError, setLeaveError]   = useState('')

  const dateRangeInvalid = Boolean(dateFrom && dateTo && dateTo < dateFrom)
  const isAbsent = view === 'absent'
  const isLeave  = view === 'leave'
  const noDateFilter = !dateFrom && !dateTo && !monthValue

  // Guards against a stale in-flight request (e.g. for a previous filter
  // combination) resolving after newer filters have already changed state.
  const requestIdRef = useRef(0)

  // Departments feed — full-access users get the department picker from it;
  // managers/chiefs still need it for their own department's nested sections
  // (the /attendance/departments route allows every attendance viewer).
  useEffect(() => {
    api.get('/attendance/departments')
      .then(res => setDepartments(res.data.departments ?? []))
      .catch(() => setDepartments([]))
  }, [])

  // Employee picker (user_ids) — fed from the admin users list, so admins only.
  useEffect(() => {
    if (user?.role !== 'admin') return
    api.get('/admin/users', { params: { per_page: 100 } })
      .then(res => setEmployees(res.data.users?.data ?? []))
      .catch(() => setEmployees([]))
  }, [user?.role])

  // Setting a date range clears the month shorthand and vice versa (the API
  // would silently prefer from/to; keeping one active avoids confusion).
  const changeDateFrom = v => { setDateFrom(v); if (v) setMonthValue('') }
  const changeDateTo   = v => { setDateTo(v);   if (v) setMonthValue('') }
  const changeMonth    = v => { setMonthValue(v); if (v) { setDateFrom(''); setDateTo('') } }

  // Filter params shared by the records fetch and its XLSX export (which must
  // mirror the exact query, minus page/per_page).
  const buildRecordFilters = useCallback(() => {
    const params = {}
    if (dateFrom) params.from = dateFrom
    if (dateTo)   params.to   = dateTo
    if (!dateFrom && !dateTo && monthValue) {
      const [y, m] = monthValue.split('-')
      params.month = Number(m)
      params.year  = Number(y)
    }
    if (departmentIds.length) params.department_ids = departmentIds.join(',')
    if (sectionIds.length)    params.section_ids    = sectionIds.join(',')
    if (userIds.length)       params.user_ids       = userIds.join(',')
    if (search.trim())        params.search         = search.trim()
    if (type)                 params.type           = type
    if (missingCheckout)      params.missing_checkout = 1
    if (isCorrected)          params.is_corrected     = 1
    if (rejectedOnly)         params.rejected         = 1
    // Narrowing by ground only makes sense among refused rows, and the API
    // treats the two as independent — send them together so the export (which
    // reuses these params verbatim) mirrors exactly what is on screen.
    if (rejectionReason)      params.rejection_reason = rejectionReason
    if (whMin !== '')         params.work_hours_min = whMin
    if (whMax !== '')         params.work_hours_max = whMax
    if (workLocationId)       params.work_location_id = workLocationId
    if (origin)               params.origin = origin
    // The server ignores it for viewers who may not see geographic results.
    if (geoStatus && canViewAttempts) params.geo_status = geoStatus
    return { ...params, ...sortParams(sort) }
  }, [dateFrom, dateTo, monthValue, departmentIds, sectionIds, userIds, search,
      type, missingCheckout, isCorrected, rejectedOnly, rejectionReason, whMin, whMax,
      workLocationId, origin, geoStatus, canViewAttempts, sort])

  // ── API ──────────────────────────────────────────────────────────────────
  const fetchRecords = useCallback(async (targetPage) => {
    const reqId = ++requestIdRef.current
    setLoading(true)
    try {
      const params = { ...buildRecordFilters(), page: targetPage, per_page: perPage }
      const res = await api.get('/attendance/records', { params })
      if (reqId !== requestIdRef.current) return
      const pag = res.data.records
      setRecords(pag?.data ?? [])
      setLastPage(pag?.last_page ?? 1)
      setTotal(pag?.total ?? 0)
      setRecordsWorkingDay(res.data.working_day ?? null)
    } catch {
      if (reqId === requestIdRef.current) setRecords([])
    } finally {
      if (reqId === requestIdRef.current) setLoading(false)
    }
  }, [buildRecordFilters, perPage])

  // Filter params shared by the absent fetch and its export.
  const buildAbsentFilters = useCallback(() => {
    const params = {}
    if (absentDate)           params.date            = absentDate
    if (departmentIds.length) params.department_ids  = departmentIds.join(',')
    if (sectionIds.length)    params.section_ids     = sectionIds.join(',')
    if (userIds.length)       params.user_ids        = userIds.join(',')
    if (search.trim())        params.search          = search.trim()
    return { ...params, ...sortParams(absentSort) }
  }, [absentDate, departmentIds, sectionIds, userIds, search, absentSort])

  const absentReqRef = useRef(0)
  const fetchAbsent = useCallback(async (targetPage) => {
    const reqId = ++absentReqRef.current
    setAbsentLoading(true)
    setAbsentError('')
    try {
      const params = { ...buildAbsentFilters(), page: targetPage, per_page: perPage }
      const res = await api.get('/attendance/absent-today', { params })
      if (reqId !== absentReqRef.current) return
      const pag = res.data.employees
      setAbsentRows(pag?.data ?? [])
      setAbsentLastPage(pag?.last_page ?? 1)
      setAbsentTotal(pag?.total ?? 0)
      setResolvedDate(res.data.date ?? '')
      setAbsentWorkingDay(res.data.working_day ?? true)
    } catch (err) {
      if (reqId === absentReqRef.current) {
        setAbsentRows([]); setAbsentTotal(0); setAbsentLastPage(1)
        setAbsentError(readApiError(err))
      }
    } finally {
      if (reqId === absentReqRef.current) setAbsentLoading(false)
    }
  }, [buildAbsentFilters, perPage])

  // Filter params shared by the approved-leave fetch and its export.
  const buildLeaveFilters = useCallback(() => {
    const params = {}
    if (leaveDate)            params.date            = leaveDate
    if (departmentIds.length) params.department_ids  = departmentIds.join(',')
    if (sectionIds.length)    params.section_ids     = sectionIds.join(',')
    if (userIds.length)       params.user_ids        = userIds.join(',')
    if (search.trim())        params.search          = search.trim()
    return { ...params, ...sortParams(leaveSort) }
  }, [leaveDate, departmentIds, sectionIds, userIds, search, leaveSort])

  const leaveReqRef = useRef(0)
  const fetchLeave = useCallback(async (targetPage) => {
    const reqId = ++leaveReqRef.current
    setLeaveLoading(true)
    setLeaveError('')
    try {
      const params = { ...buildLeaveFilters(), page: targetPage, per_page: perPage }
      const res = await api.get('/attendance/approved-leave-users', { params })
      if (reqId !== leaveReqRef.current) return
      const pag = res.data.users
      setLeaveRows(pag?.data ?? [])
      setLeaveLastPage(pag?.last_page ?? 1)
      setLeaveTotal(pag?.total ?? 0)
      setLeaveResolvedDate(res.data.date ?? '')
      setLeaveWorkingDay(res.data.working_day ?? true)
    } catch (err) {
      if (reqId === leaveReqRef.current) {
        setLeaveRows([]); setLeaveTotal(0); setLeaveLastPage(1)
        setLeaveError(readApiError(err))
      }
    } finally {
      if (reqId === leaveReqRef.current) setLeaveLoading(false)
    }
  }, [buildLeaveFilters, perPage])

  // Reset to page 1 when records filters change, then fetch (skip when range is invalid)
  useEffect(() => {
    if (view !== 'records') return
    if (dateRangeInvalid) {
      requestIdRef.current++ // invalidate any in-flight request
      setRecords([]); setTotal(0); setLastPage(1); setLoading(false)
      return
    }
    setPage(1)
    fetchRecords(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, dateTo, monthValue, departmentIds, sectionIds, userIds, search,
      type, missingCheckout, isCorrected, rejectedOnly, rejectionReason,
      whMin, whMax, workLocationId, origin, geoStatus, sort, perPage, dateRangeInvalid, view])

  // The selected sections only belong to the selected departments — clear them
  // whenever the departments change so we never send an orphan section_id (422).
  useEffect(() => { setSectionIds([]) }, [departmentIds])

  // Fetch records when page changes (without resetting)
  useEffect(() => { if (view === 'records' && !dateRangeInvalid) fetchRecords(page) }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset to page 1 when the absent filters change, then fetch
  useEffect(() => {
    if (!isAbsent) return
    setAbsentPage(1)
    fetchAbsent(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [absentDate, departmentIds, sectionIds, userIds, search, absentSort, perPage, view])

  // Fetch absentees when page changes (without resetting)
  useEffect(() => { if (isAbsent) fetchAbsent(absentPage) }, [absentPage]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset to page 1 when the approved-leave filters change, then fetch
  useEffect(() => {
    if (!isLeave) return
    setLeavePage(1)
    fetchLeave(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaveDate, departmentIds, sectionIds, userIds, search, leaveSort, perPage, view])

  // Fetch approved-leave users when page changes (without resetting)
  useEffect(() => { if (isLeave) fetchLeave(leavePage) }, [leavePage]) // eslint-disable-line react-hooks/exhaustive-deps

  // Topbar refresh button — refresh whichever tab is active
  useEffect(() => {
    const handler = () => {
      if (isAbsent) fetchAbsent(absentPage)
      else if (isLeave) fetchLeave(leavePage)
      else if (!dateRangeInvalid) fetchRecords(page)
    }
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchRecords, fetchAbsent, fetchLeave, page, absentPage, leavePage, dateRangeInvalid, isAbsent, isLeave])

  const hasFilters = Boolean(
    dateFrom || dateTo || monthValue || departmentIds.length || sectionIds.length ||
    userIds.length || search || type || missingCheckout || isCorrected ||
    rejectedOnly || rejectionReason || whMin !== '' || whMax !== '' ||
    workLocationId || origin || geoStatus
  )
  const clearFilters = () => {
    setDateFrom(''); setDateTo(''); setMonthValue('')
    setDepartmentIds([]); setSectionIds([]); setUserIds([]); setSearch('')
    setType(''); setMissingCheckout(false); setIsCorrected(false)
    setWorkLocationId(''); setOrigin(''); setGeoStatus('')
    // Clears the query string too, so a refresh (or the same URL sent to
    // someone else) doesn't bring the rejected filters back.
    updateQuery({ rejected: '', rejection_reason: '' })
    setWhMin(''); setWhMax('')
  }

  // A refusal can take a check-out down with the check-in, so the page is
  // refetched rather than a single row patched — `rejected_records` names every
  // row the decision touched and any of them may be on screen.
  const afterRejection = (payload) => {
    if (payload?.message) toast.success(payload.message)
    fetchRecords(page)
  }

  // Active-tab view-model so the table/empty/pagination blocks stay tab-agnostic.
  const activeLoading  = isAbsent ? absentLoading  : isLeave ? leaveLoading  : loading
  const activeRows     = isAbsent ? absentRows     : isLeave ? leaveRows     : records
  const activeTotal    = isAbsent ? absentTotal    : isLeave ? leaveTotal    : total
  const activeLastPage = isAbsent ? absentLastPage : isLeave ? leaveLastPage : lastPage
  const activePage     = isAbsent ? absentPage     : isLeave ? leavePage     : page
  const goToPage = (p) => (isAbsent ? setAbsentPage(p) : isLeave ? setLeavePage(p) : setPage(p))
  const activeWorkingDay = isAbsent ? absentWorkingDay : isLeave ? leaveWorkingDay : recordsWorkingDay

  const recordsEmptyMessage = dateRangeInvalid
    ? 'يرجى تصحيح نطاق التاريخ المحدد'
    : recordsWorkingDay === false
      ? 'هذا اليوم يوم عطلة (غير يوم عمل) — لا يُتوقع حضور'
      : hasFilters
        ? (noDateFilter ? 'لا توجد سجلات مطابقة لهذا الموظف اليوم' : 'لا توجد سجلات مطابقة لهذا البحث')
        : 'لا توجد سجلات حضور لهذا اليوم'
  const HOLIDAY_MESSAGE = 'هذا اليوم يوم عطلة (غير يوم عمل) — لا يُتوقع حضور'
  // The "في إجازة" tab ignores working_day: leave doesn't pause on a day off
  // (a configured holiday — the weekly calendar is currently all seven days),
  // so a multi-day leave that spans one must still render. Its empty state is
  // the normal "no one on leave", never the holiday state. Whether a date is a
  // working day is always the server's `working_day`, never derived here.
  const emptyMessage = isAbsent
    ? (absentError
        ? absentError
        : absentWorkingDay
          ? 'لا يوجد موظفون غائبون في هذا اليوم'
          : HOLIDAY_MESSAGE)
    : isLeave
      ? (leaveError ? leaveError : 'لا يوجد موظفون في إجازة معتمدة في هذا اليوم')
      : recordsEmptyMessage

  const tabCountLabel = isAbsent
    ? `${activeTotal} غائباً`
    : isLeave
      ? `${activeTotal} في إجازة`
      : `${activeTotal} سجلاً`

  // Filters past the main row live behind «فلاتر إضافية»; the button carries
  // how many of them are on, so a narrowed list never looks complete.
  const extraActive = [
    type, workLocationId, origin, geoStatus, missingCheckout, isCorrected,
    rejectedOnly, rejectionReason, whMin !== '', whMax !== '', monthValue,
  ].filter(Boolean).length
  const [showExtra, setShowExtra] = useState(() => extraActive > 0)

  const cols = isAbsent ? TABLE_COLS_ABSENT : isLeave ? TABLE_COLS_LEAVE : TABLE_COLS
  const unitProps = {
    hasFullAccess, showSections, departments: pickableDepartments(departments, filterScope), departmentIds, setDepartmentIds,
    sections, sectionIds, setSectionIds, employees, userIds, setUserIds,
  }
  const resolvedDay = isAbsent ? resolvedDate : isLeave ? leaveResolvedDate : ''
  const cardSubtitle = activeLoading
    ? ' '
    : resolvedDay
      ? `${tabCountLabel} · ليوم ${formatDate(resolvedDay)}`
      : !isAbsent && !isLeave && noDateFilter
        ? `${tabCountLabel} · يُعرض حضور اليوم، حدّد تاريخاً لعرض سجلات أخرى`
        : tabCountLabel

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <Page>
      <PageHeader
        title="الحضور والانصراف"
        subtitle={filterScope.seesAll
          ? 'سجلات حضور وانصراف جميع الموظفين، مع موقع التسجيل والصورة الموثّقة لكل عملية.'
          : hasFullAccess
            ? 'سجلات حضور وانصراف الموظفين الذين تشرف عليهم والوحدات المخوّل بمتابعتها، مع موقع التسجيل والصورة الموثّقة لكل عملية.'
            : 'سجلات حضور وانصراف الموظفين الذين تشرف عليهم، مع موقع التسجيل والصورة الموثّقة لكل عملية.'}
        actions={isAbsent ? (
          <ExportButton url="/attendance/absent-today" params={buildAbsentFilters()} filename="absent-today.xlsx" />
        ) : isLeave ? (
          <ExportButton url="/attendance/approved-leave-users" params={buildLeaveFilters()} filename="approved-leave-users.xlsx" />
        ) : (
          /* The records workbook gained five appended columns — مرفوض،
             سبب الرفض، مرفوض بواسطة، وقت الرفض، ملاحظة الرفض — and its
             metadata block names the two new filters «سجلات مرفوضة» and
             «سبب الرفض». Nothing here reads the file back, so there is no
             fixed index to update. */
          <ExportButton
            url="/attendance/records" params={buildRecordFilters()}
            filename="attendance-records.xlsx" disabled={dateRangeInvalid}
          />
        )}
      />

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="ابحث باسم الموظف أو بريده" />
        <UnitFilters {...unitProps} />
        {isAbsent ? (
          <SingleDate date={absentDate} setDate={setAbsentDate} />
        ) : isLeave ? (
          <SingleDate date={leaveDate} setDate={setLeaveDate} />
        ) : (
          <>
            <input type="date" className="sn-date" value={dateFrom} onChange={e => changeDateFrom(e.target.value)} aria-label="من تاريخ" />
            <span className="sn-muted">—</span>
            <input
              type="date" className={`sn-date ${dateRangeInvalid ? 'is-invalid' : ''}`} value={dateTo}
              onChange={e => changeDateTo(e.target.value)} aria-label="إلى تاريخ"
            />
            <button
              type="button" className="sn-chip" aria-pressed={showExtra} aria-expanded={showExtra}
              onClick={() => setShowExtra(v => !v)}
            >
              <SlidersHorizontal size={14} />
              فلاتر إضافية
              {extraActive > 0 && <span className="sn-tab-count">{extraActive.toLocaleString('ar-EG')}</span>}
            </button>
          </>
        )}
        {!isAbsent && !isLeave && hasFilters && (
          <Button variant="ghost" onClick={clearFilters}><X size={14} /> مسح الفلاتر</Button>
        )}
      </Toolbar>

      {!isAbsent && !isLeave && showExtra && (
        <div className="sn-toolbar sn-extrafilters">
          <Pill value={type} onChange={setType} label="النوع">
            <option value="">كل الأنواع</option>
            <option value="check_in">تسجيل دخول</option>
            <option value="check_out">تسجيل خروج</option>
          </Pill>
          {/* Geographic attendance: the record's work location (as it was
              when recorded), how it was accepted, and — HR only — the
              geographic result of the attempt behind it. */}
          {canViewLocations && <WorkLocationSelect value={workLocationId} onChange={setWorkLocationId} />}
          <Pill value={origin} onChange={setOrigin} label="طريقة الاعتماد">
            <option value="">كل طرق الاعتماد</option>
            <option value="auto">تلقائي</option>
            <option value="exception">استثناء معتمد</option>
            <option value="admin_correction">تصحيح إداري</option>
          </Pill>
          {canViewAttempts && (
            <Pill value={geoStatus} onChange={setGeoStatus} label="النتيجة الجغرافية">
              <option value="">كل النتائج الجغرافية</option>
              {GEO_STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Pill>
          )}
          {/* Calendar-month shorthand (cleared when a date range is set) */}
          <input
            type="month" className="sn-date" value={monthValue} onChange={e => changeMonth(e.target.value)}
            title="عرض شهر كامل" aria-label="عرض شهر كامل"
          />
          <ToggleChip
            label="خروج غير مسجّل" icon={AlertTriangle}
            active={missingCheckout} onChange={setMissingCheckout}
            title="سجلات الدخول التي أُغلقت تلقائياً بدون انصراف"
          />
          <ToggleChip
            label="سجلات مصحّحة" icon={ShieldCheck}
            active={isCorrected} onChange={setIsCorrected}
            title="سجلات الانصراف التي أنشأها مشرف تصحيحاً"
          />
          {/* Same wording the export's metadata block uses, so the file and
              the screen name the filter the same way. */}
          <ToggleChip
            label={REJECTION_COPY.rejectedFilter} icon={ShieldX}
            active={rejectedOnly} onChange={setRejectedOnly}
            title="التسجيلات التي رفضتها الموارد البشرية — لا تُحتسب حضوراً"
          />
          <Pill value={rejectionReason} onChange={setRejectionReason} label={REJECTION_COPY.reasonFilter}>
            <option value="">{REJECTION_COPY.reasonFilter}: الكل</option>
            {REJECTION_REASON_KEYS.map(key => (
              <option key={key} value={key}>{REJECTION_REASONS[key]}</option>
            ))}
          </Pill>
          {/* Work-hours bounds (check-out rows) */}
          <span className="sn-range">
            <Clock size={14} aria-hidden="true" />
            <input
              type="number" min="0" step="0.5" value={whMin} placeholder="ساعات من"
              onChange={e => setWhMin(e.target.value)} aria-label="ساعات العمل من"
            />
            <span>—</span>
            <input
              type="number" min="0" step="0.5" value={whMax} placeholder="إلى"
              onChange={e => setWhMax(e.target.value)} aria-label="ساعات العمل إلى"
            />
          </span>
        </div>
      )}

      <TableCard
        title={isAbsent ? 'الغائبون' : isLeave ? 'في إجازة معتمدة' : 'سجلات الحضور'}
        subtitle={cardSubtitle}
        action={(
          <div className="sn-headactions">
            <PerPageSelect value={perPage} onChange={setPerPage} />
            <Tabs
              label="عرض"
              value={view}
              onChange={setView}
              items={[
                { value: 'records', label: 'سجلات الحضور' },
                { value: 'absent', label: 'الغائبون' },
                { value: 'leave', label: 'في إجازة' },
              ]}
            />
          </div>
        )}
        banner={!isAbsent && !isLeave && dateRangeInvalid && (
          <div className="sn-banner is-error">تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية</div>
        )}
        footer={!activeLoading && activeRows.length > 0 && (
          <TableFoot
            shown={activeRows.length} total={activeTotal}
            page={activePage} lastPage={activeLastPage} onPage={goToPage}
          />
        )}
      >
        {/* Holiday state — gated per tab: the leave tab never shows it (leave
            spans days off), only records/absent. */}
        {!activeLoading && !isLeave && activeWorkingDay === false ? (
          <EmptyState icon={CalendarOff} title="يوم عطلة" hint="هذا اليوم ليس يوم عمل، لا يُتوقع تسجيل حضور." />
        ) : !activeLoading && activeRows.length === 0 ? (
          <EmptyState icon={isAbsent ? UserX : isLeave ? Plane : Fingerprint} title={emptyMessage} />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>
                {cols.map((col, i) => (
                  <SortableTh
                    key={col.label || i} label={col.label} field={col.field}
                    sort={isAbsent ? absentSort : isLeave ? leaveSort : sort}
                    onSort={isAbsent ? setAbsentSort : isLeave ? setLeaveSort : setSort}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {activeLoading
                ? <SkeletonRows cols={cols.length} />
                : isAbsent
                  ? activeRows.map(u => <AbsentRow key={u.id} user={u} onExcuse={employee => setExcuseTarget({ employee, date: resolvedDate || absentDate })} />)
                  : isLeave
                    ? activeRows.map((item, idx) => <LeaveRow key={item.id ?? idx} item={item} onUndoExcuse={setUndoingExcuse} onReturnToWork={setReturningToWork} />)
                    : activeRows.map(r => (
                        <RecordRow
                          key={r.id} record={r}
                          onViewSelfie={setSelfiePreview}
                          onReject={record => setRejecting({ record, mode: 'reject' })}
                          onUndoReject={record => setRejecting({ record, mode: 'undo' })}
                          canReject={canRejectRecord(user, r)}
                        />
                      ))}
            </tbody>
          </table>
        )}
      </TableCard>

      {selfiePreview && (
        <SelfiePreviewModal record={selfiePreview} onClose={() => setSelfiePreview(null)} />
      )}
      {excuseTarget && (
        <ExcuseLeaveModal employee={excuseTarget.employee} date={excuseTarget.date}
          onClose={() => setExcuseTarget(null)} onSubmitted={() => fetchAbsent(absentPage)} />
      )}
      {/* The row leaves this list entirely once the excuse is retracted — it is
          approved leave no longer — so the tab is refetched, not patched. */}
      {undoingExcuse && (
        <UndoExcuseModal
          target={{
            leaveRequestId: undoingExcuse.id,
            name: getLeaveUser(undoingExcuse)?.name,
            email: getLeaveUser(undoingExcuse)?.email,
            startDate: getLeaveStart(undoingExcuse),
            endDate: getLeaveEnd(undoingExcuse),
            leaveTypeName: leaveTypeName(undoingExcuse),
            deductsBalance: deductsBalance(undoingExcuse),
            reason: undoingExcuse.reason,
            recordedBy: undoingExcuse.creator?.name,
          }}
          onClose={() => setUndoingExcuse(null)}
          onDone={() => fetchLeave(leavePage)}
        />
      )}
      {/* The row leaves this list once the day it was listed under is no longer
          covered — the leave ends before it, or is cancelled outright — so the
          tab is refetched rather than patched. `leaveResolvedDate` is the day
          on screen and the reason the employee is standing there, so it is the
          return date the form opens on. */}
      {returningToWork && (
        <ReturnToWorkModal
          key={returningToWork.id}
          target={{
            leaveRequestId: returningToWork.id,
            name: getLeaveUser(returningToWork)?.name,
            email: getLeaveUser(returningToWork)?.email,
            startDate: getLeaveStart(returningToWork),
            endDate: getLeaveEnd(returningToWork),
            leaveTypeName: leaveTypeName(returningToWork),
            deductsBalance: deductsBalance(returningToWork),
            approvedBy: returningToWork.manager?.name,
            defaultReturnedOn: leaveResolvedDate || leaveDate,
          }}
          onClose={() => setReturningToWork(null)}
          onDone={() => fetchLeave(leavePage)}
        />
      )}
      {/* Every event has its own row here, so this is the only place a check-out
          can be refused on its own — the modal warns about the paired check-out
          only when the target is a check-in. */}
      {rejecting && (
        <RejectRecordModal
          mode={rejecting.mode}
          target={{
            recordId: rejecting.record.id,
            name: rejecting.record.user?.name,
            email: rejecting.record.user?.email,
            type: rejecting.record.type,
            recordedAt: rejecting.record.recorded_at,
            selfieUrl: rejecting.record.selfie_url,
            latitude: rejecting.record.latitude,
            longitude: rejecting.record.longitude,
            source: rejecting.record,
          }}
          onClose={() => setRejecting(null)}
          onDone={afterRejection}
        />
      )}
    </Page>
  )
}
