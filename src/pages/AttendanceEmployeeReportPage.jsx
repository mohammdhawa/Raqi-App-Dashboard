import { useState, useEffect, useCallback, useRef } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import api from '../services/api'
import {
  UserCheck, AlertTriangle, Plane, CalendarOff, UserX, Clock, ChevronRight,
  ShieldPlus, ShieldCheck, Undo2,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { Avatar, Card, MetricCard } from '../components/ui/sunaa'
import { toneFor } from '../components/ui/sunaaMeta'
import {
  Page, PageHeader, Toolbar, FilterSelect, TableCard, TableFoot, EmptyState, SkeletonRows,
} from '../components/ui/page'
import { leaveTypeLabel, EXCUSED_META, LEAVE_COPY } from '../utils/leave'
import {
  readRejection, rejectionTooltip, REJECTION_COPY,
} from '../utils/attendanceRejection'
import DeductsBalanceBadge from '../components/ui/DeductsBalanceBadge'
import ExcuseLeaveModal from '../components/leave/ExcuseLeaveModal'
import UndoExcuseModal from '../components/leave/UndoExcuseModal'
import CorrectCheckoutModal from '../components/attendance/CorrectCheckoutModal'
import { readCorrection, correctionTooltip } from '../utils/attendanceCorrection'
import { ExportButton, SortableTh, ToggleChip } from '../components/attendance/controls'
import { sortParams } from '../utils/attendanceQuery'

const TIME_ZONE = 'Europe/Istanbul'

function fmtDate(value) {
  if (!value) return '—'

  const d = new Date(String(value).replace(' ', 'T'))

  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('ar-EG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: TIME_ZONE,
      })
}

function fmtTime(value) {
  if (!value) return null

  const d = new Date(String(value).replace(' ', 'T'))

  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: TIME_ZONE,
      })
}
// Decimal work-hours → "H:MM" for the metric card, as the design shows it.
function clockHours(value) {
  if (value == null) return '—'
  const mins = Math.round(Number(value) * 60)
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`
}
const pad2 = n => String(n ?? 0).padStart(2, '0')

const WEEKDAY_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

// One status per day, by the precedence the backend already resolved:
// accepted check-in → off → excused → on_leave → rejected → absent.
//
// `off` outranking leave is deliberate: leave and excuses are counted in
// working days everywhere (the balance, the monthly report), so a non-working
// day *inside* a span resolves to `off` instead of being charged, and all three
// agree on what a span is worth. Which days are non-working is server config
// (currently all seven days are working, so `off` only appears for a configured
// holiday), so nothing here assumes a particular calendar — `weekday`/`status`
// come from the API. The day still carries `leave_type` whatever its status,
// which is what the calendar shades the full span from.
//
// `rejected` sits second-to-last: a refused check-in is not attendance, so
// anything that legitimately explains the day (a day off, an excuse, approved
// leave) outranks it — and a `rejected` day is itself counted in `absent_days`.
const STATUS_META = {
  present:          { label: 'حاضر',         tone: 'sage' },
  checked_in:       { label: 'بالداخل',      tone: 'sky' },
  missing_checkout: { label: 'انصراف ناقص',  tone: 'sand' },
  // An absence HR answered for — neither planned leave nor an unexplained
  // absence, so it gets its own colour rather than borrowing either one's.
  excused:          { label: EXCUSED_META.label, tone: 'lav' },
  on_leave:         { label: 'إجازة',        tone: 'sky' },
  off:              { label: 'عطلة',         tone: 'muted' },
  // A day whose only check-in HR refused, with nothing accepted in its place.
  // Counted inside `absent_days`, never alongside it.
  rejected:         { label: REJECTION_COPY.dayStatus, tone: 'rose' },
  absent:           { label: LEAVE_COPY.absentNoExcuseShort, tone: 'rose' },
}

// Day statuses that mean "absent with nothing accounting for it", so HR can
// still file an excuse. Both are counted in `absent_days`.
const EXCUSABLE_STATUSES = ['absent', 'rejected']

function readApiError(err) {
  const data = err?.response?.data
  if (data?.errors) return Object.values(data.errors).flat().join('، ')
  if (data?.message) return data.message
  return 'تعذّر تحميل التقرير، حاول مرة أخرى'
}

function StatusBadge({ status }) {
  const m = STATUS_META[status]
  if (!m) return <span className="sn-muted">—</span>
  return <span className={`sn-pill sn-tone-${m.tone}`}>{m.label}</span>
}

// Day-status legend — the colours are the only thing distinguishing a planned
// leave day from an absence that was answered for, so they are named.
function StatusLegend() {
  return (
    <div className="sn-legend" aria-label="دليل الحالات">
      <b>دليل الحالات</b>
      {DAY_STATUSES.map(status => (
        <span key={status}><i className={`sn-tone-${STATUS_META[status].tone}`} />{STATUS_META[status].label}</span>
      ))}
    </div>
  )
}

function TimeCell({ time }) {
  const t = fmtTime(time)
  if (!t) return <span className="sn-muted">—</span>
  return <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{t}</span>
}

function DayRow({ day, manageable = true, onExcuse, onUndoExcuse, onCorrect }) {
  const dim = day.status === 'off'
  // A day inside a leave/excuse span names the span in `leave_type` whatever
  // its status, so the whole range shades — including any non-working day in
  // the middle of it, which resolves to `off`.
  const inSpan = day.leave_type != null
  const excuse = day.excuse ?? null
  const correction = readCorrection(day)
  // The day HR can still close by hand: a check-in the employee never checked
  // out of. Without the check-in row id there is nothing to send the correction
  // endpoint, so the action is withheld rather than offered and failed.
  const canCorrect = day.status === 'missing_checkout' && day.check_in_id != null
  // Present on **any** day carrying a refused check-in, even when leave or a
  // later accepted check-in outranks it in `status`. It is what the employee was
  // notified about and what HR will be asked about, so it is always shown.
  const rejection = readRejection(day)
  const rowClass = day.status === 'rejected' ? 'is-rejected'
    : day.status === 'excused' ? 'is-excused'
      : inSpan ? 'is-span'
        : dim ? 'is-off' : undefined
  return (
    <tr className={rowClass}>
      <td>
        <div className="sn-titlecell">
          <b style={{ whiteSpace: 'nowrap' }}>{fmtDate(day.date)}</b>
          <small>{WEEKDAY_AR[day.weekday] ?? ''}</small>
        </div>
      </td>
      <td>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
          <StatusBadge status={day.status} />
          {/* Shown for every day inside a span, not only `on_leave` ones — a
              non-working day in the middle of a leave is `off` but still part
              of it. */}
          {inSpan && <small className="sn-muted" style={{ fontSize: 12 }}>{leaveTypeLabel(excuse?.leave_type_name ?? day.leave_type)}</small>}
          {rejection && (
            <small className="sn-rejnote" title={rejectionTooltip(day)}>
              {rejection.recordedAt ? `${fmtTime(rejection.recordedAt)} · ` : ''}
              {rejection.short}
              {rejection.note && <span>{rejection.note}</span>}
            </small>
          )}
        </div>
      </td>
      <td><TimeCell time={day.check_in_time} /></td>
      <td>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
          <TimeCell time={day.check_out_time} />
          {/* A checkout filed by hand still reads as a normal `present` day, so
              the badge is the only thing saying the time came from HR. */}
          {correction && (
            <small className="sn-corrected" title={correctionTooltip(correction)}>
              <ShieldCheck size={11} /> تم التصحيح
            </small>
          )}
        </div>
      </td>
      <td>
        {day.work_hours_formatted
          ? <span className="num" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{day.work_hours_formatted}</span>
          : <span className="sn-muted">—</span>}
      </td>
      {/* The excuse behind an `excused` day — null on every other status. */}
      <td>
        {excuse ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, maxWidth: 240 }}>
            <DeductsBalanceBadge deducts={excuse.deducts_balance} compact short />
            {excuse.reason && <span className="sn-clamp2" style={{ fontSize: 12.5 }} title={excuse.reason}>{excuse.reason}</span>}
            <small className="sn-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
              سجّلها: {excuse.recorded_by ?? 'الموارد البشرية'}
            </small>
          </div>
        ) : <span className="sn-muted">—</span>}
      </td>
      {/* `rejected` is an absence too — it outranks `absent` in the day's
          status only because it explains *why* the day is empty, and it is
          counted inside `absent_days`. Excluding it here would quietly remove
          HR's excuse action from exactly the days a refusal created. Anything
          the day is already answered for (`off` / `excused` / `on_leave`)
          outranks both, so this stays the "unanswered absence" test.

          An `excused` day is the one HR may have to take back. The undo is the
          quiet counterpart of filing: the excuse block already carries
          `leave_request_id`, and it is only ever an HR-filed excuse — an
          employee's own request is decided through its approval chain and the
          endpoint refuses it. No capability gate here: filing has none either
          (the page is behind attendance-view routing), the server enforces
          scope, and the modal shows its 403.

          A `missing_checkout` day takes the third action, on the same terms:
          the day is worth zero work hours until someone says when the employee
          actually left, and this drill-down is where a month's forgotten
          checkouts are actually noticed — the daily board only reaches the day
          it happened. The three statuses are disjoint, so the branches never
          compete for the cell. */}
      <td>
        <div className="sn-rowactions">
          {/* None for an employee seen only through a unit granted for
              tracking: watching is not managing, and the server says no. */}
          {!manageable ? null : canCorrect ? (
            <Button size="sm" onClick={() => onCorrect(day)} title="تسجيل وقت الخروج الفعلي ليُحتسب وقت العمل">
              <Clock size={13} /> تصحيح الخروج
            </Button>
          ) : EXCUSABLE_STATUSES.includes(day.status) ? (
            <Button variant="ghost" size="sm" onClick={() => onExcuse(day)}>
              <ShieldPlus size={13} /> تسجيل عذر
            </Button>
          ) : day.status === 'excused' && excuse ? (
            <Button variant="ghost" size="sm" onClick={() => onUndoExcuse(day)} title={LEAVE_COPY.undoExcuseTitle}>
              <Undo2 size={13} /> {LEAVE_COPY.undoExcuse}
            </Button>
          ) : null}
        </div>
      </td>
    </tr>
  )
}

// The employee card beside the day table: who, the period, and the figures
// the four metric cards above have no room for.
function EmployeeCard({ user: u, report, summary, loading }) {
  return (
    <Card title="بيانات الموظف">
      {loading ? (
        <div className="sn-skelstack">
          <span className="sn-skel" style={{ width: '60%', height: 18 }} />
          <span className="sn-skel" style={{ width: '90%', height: 14 }} />
          <span className="sn-skel" style={{ width: '80%', height: 14 }} />
        </div>
      ) : (
        <>
          <div className="sn-person sn-empcard-head">
            <Avatar name={u?.name ?? '؟'} tone={toneFor(u?.name ?? '')} />
            <div className="sn-titlecell">
              <b>{u?.name ?? '—'}</b>
              <small>{[u?.department, u?.section].filter(Boolean).join(' · ') || '—'}</small>
              {u?.email && <small className="mono">{u.email}</small>}
            </div>
          </div>
          <dl className="sn-kvrows" style={{ margin: 0 }}>
            <div><dt>الفترة</dt><dd>{fmtDate(report?.from)} — {fmtDate(report?.to)}</dd></div>
            <div><dt>نسبة الحضور</dt><dd className="num">{summary.attendance_rate == null ? '—' : `${summary.attendance_rate}%`}</dd></div>
            <div>
              <dt>{LEAVE_COPY.absentNoExcuse}</dt>
              <dd className="num">{summary.absent_days ?? 0}</dd>
            </div>
            {/* A subset of the absence count above, never an addition to it: a
                refused check-in with no accepted one in its place. */}
            <div title={`ضمن ${LEAVE_COPY.absentNoExcuse}`}>
              <dt>{REJECTION_COPY.rejectedDays}</dt>
              <dd className="num" style={summary.rejected_days ? { color: 'var(--c-rejected)' } : undefined}>{summary.rejected_days ?? 0}</dd>
            </div>
            <div
              title={`${summary.excused_deducted_days ?? 0} ${LEAVE_COPY.deductedFromBalance} · ${summary.excused_not_deducted_days ?? 0} ${LEAVE_COPY.notDeductedFromBalance}`}
            >
              <dt>أيام {LEAVE_COPY.excusedStatus}</dt>
              <dd className="num">{summary.excused_days ?? 0}</dd>
            </div>
            <div><dt>{LEAVE_COPY.deductedFromBalance}</dt><dd className="num">{summary.excused_deducted_days ?? 0}</dd></div>
            <div><dt>أيام العطل</dt><dd className="num">{summary.off_days ?? 0}</dd></div>
          </dl>
        </>
      )}
    </Card>
  )
}

// `field` = sortable (employee-report day grid whitelist: date, status, work_hours).
// The leave type sits under the status pill rather than in its own column.
const COLS = [
  { label: 'اليوم', field: 'date' },
  { label: 'الحالة', field: 'status' },
  { label: 'الدخول' },
  { label: 'الخروج' },
  { label: 'ساعات العمل', field: 'work_hours' },
  { label: 'العذر' },
  { label: '' },
]

// Day-status filter options (status=…) — labels reuse STATUS_META, and the
// order matches the backend's precedence (accepted check-in → off → excuse →
// approved leave → rejected → absent), so the legend reads as the rule.
const DAY_STATUSES = ['present', 'checked_in', 'missing_checkout', 'off', 'excused', 'on_leave', 'rejected', 'absent']

export default function AttendanceEmployeeReportPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const userId = params.get('user_id')
  const from = params.get('from')
  const to = params.get('to')
  // The monthly report keeps its whole view — range, filters, sorting — in its
  // own URL and hands us a copy here, so going back can restore it as it was.
  const back = params.get('back')

  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Day filters narrow the `days` grid only; the summary keeps describing the
  // whole requested range (rendered as-is by design).
  const [dayStatus, setDayStatus] = useState('')
  const [workingDaysOnly, setWorkingDaysOnly] = useState(false)
  const [sort, setSort] = useState(null)
  const [excuseDay, setExcuseDay] = useState(null)
  // The `excused` day whose excuse is being retracted — its `excuse` block
  // carries the leave-request id the endpoint needs.
  const [undoDay, setUndoDay] = useState(null)
  // The `missing_checkout` day whose check-out is being filed by hand — its
  // `check_in_id` is the record the correction endpoint takes.
  const [correctDay, setCorrectDay] = useState(null)
  const reqRef = useRef(0)

  // Shared by the fetch and the XLSX export so the file mirrors the view.
  const buildParams = useCallback(() => {
    const params = { user_id: userId, from, to }
    if (dayStatus)       params.status = dayStatus
    if (workingDaysOnly) params.working_days_only = 1
    return { ...params, ...sortParams(sort) }
  }, [userId, from, to, dayStatus, workingDaysOnly, sort])

  const fetchReport = useCallback(async () => {
    if (!userId || !from || !to) { setLoading(false); setError('معلومات الطلب ناقصة'); return }
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/attendance/report/employee', { params: buildParams() })
      if (reqId !== reqRef.current) return
      setReport(res.data ?? null)
    } catch (err) {
      if (reqId === reqRef.current) { setReport(null); setError(readApiError(err)) }
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [userId, from, to, buildParams])

  useEffect(() => { fetchReport() }, [fetchReport])

  useEffect(() => {
    const handler = () => fetchReport()
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchReport])

  // Replay the view we were opened from: the monthly report reads everything
  // from its URL, so a bare path would drop the user on an unfiltered last
  // month instead of the filtered month they opened. Without a `back` copy — a
  // bookmarked or hand-typed link straight to this page — carry at least the
  // range. Re-parsed rather than concatenated, so whatever arrives in `back`
  // can only ever become query params on this one fixed path.
  const goBack = () => {
    const restored = new URLSearchParams(back ?? '')
    if (!back) {
      if (from) restored.set('from', from)
      if (to) restored.set('to', to)
    }
    const qs = restored.toString()
    navigate(qs ? `/admin/attendance/monthly?${qs}` : '/admin/attendance/monthly')
  }

  const u = report?.user
  const summary = report?.summary ?? {}
  const days = report?.days ?? []

  const backBtn = (
    <button type="button" className="sn-outbtn" onClick={goBack}>
      <ChevronRight size={15} />
      التقرير الشهري
    </button>
  )

  if (!loading && error) {
    return (
      <Page>
        <PageHeader title="تقرير الموظف" subtitle="مراجعة مؤشرات الدوام والسجل الفردي." actions={backBtn} />
        <section className="sn-card">
          <EmptyState icon={UserX} title="تعذّر عرض التقرير" hint={error} />
        </section>
      </Page>
    )
  }

  return (
    <Page>
      <PageHeader
        title="تقرير الموظف"
        subtitle={u?.name ? `مراجعة مؤشرات الدوام والسجل الفردي · ${u.name}` : 'مراجعة مؤشرات الدوام والسجل الفردي.'}
        actions={(
          <>
            {backBtn}
            {/* The employee workbook gained three appended day-grid columns —
                سبب رفض التسجيل، ملاحظة الرفض، مرفوض بواسطة — plus a
                «منها تسجيلات مرفوضة» row in the summary sheet. Nothing here
                reads the file back, so there is no fixed index to update. */}
            <ExportButton
              url="/attendance/report/employee" params={buildParams()}
              filename="attendance-employee-report.xlsx" disabled={!userId || !from || !to}
            />
          </>
        )}
      />

      {/* Day filters — narrow the grid only; the figures keep describing the
          full range */}
      <Toolbar>
        <FilterSelect label="حالة اليوم" value={dayStatus} onChange={setDayStatus} minWidth={150}>
          <option value="">كل الحالات</option>
          {DAY_STATUSES.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        </FilterSelect>
        <ToggleChip
          label="أيام العمل فقط" icon={CalendarOff}
          active={workingDaysOnly} onChange={setWorkingDaysOnly}
          title="إخفاء أيام العطلة من الجدول"
        />
      </Toolbar>

      <div className="sn-metricgrid">
        <MetricCard icon={UserCheck} tone="sage" label="أيام الحضور" loading={loading && !report}
          value={pad2(summary.present_days)} />
        <MetricCard icon={Plane} tone="sky" label="أيام الإجازة" loading={loading && !report}
          value={pad2(summary.on_leave_days)} />
        <MetricCard icon={AlertTriangle} tone="sand" label="انصراف ناقص" loading={loading && !report}
          value={pad2(summary.missing_checkouts)} />
        <MetricCard icon={Clock} tone="lav" label="ساعات العمل" loading={loading && !report}
          value={clockHours(summary.total_work_hours)} />
      </div>

      <div className="sn-empreport">
        <TableCard
          title="تفاصيل السجل"
          subtitle={report ? `${fmtDate(report.from)} — ${fmtDate(report.to)}` : ' '}
          banner={<StatusLegend />}
          footer={!loading && days.length > 0 && (
            <TableFoot shown={days.length} page={1} lastPage={1} />
          )}
        >
          {!loading && days.length === 0 ? (
            <EmptyState icon={CalendarOff} title="لا توجد أيام في هذه الفترة" />
          ) : (
            <table className="sn-table">
              <thead>
                <tr>
                  {COLS.map((c, i) => (
                    <SortableTh key={c.label || i} label={c.label} field={c.field} sort={sort} onSort={setSort} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? <SkeletonRows cols={COLS.length} rows={7} />
                  : days.map((d, idx) => (
                      <DayRow key={d.date ?? idx} day={d} manageable={report?.can_manage !== false} onExcuse={setExcuseDay} onUndoExcuse={setUndoDay} onCorrect={setCorrectDay} />
                    ))}
              </tbody>
            </table>
          )}
        </TableCard>
        <EmployeeCard user={u} report={report} summary={summary} loading={loading && !report} />
      </div>

      {excuseDay && <ExcuseLeaveModal employee={{ id: u?.id ?? Number(userId), name: u?.name, email: u?.email }} date={excuseDay.date} onClose={() => setExcuseDay(null)} onSubmitted={fetchReport} />}
      {/* One undo moves the day's status, three summary counters and the
          balance at once, so the report is pulled again rather than patched. */}
      {undoDay && (
        <UndoExcuseModal
          target={{
            leaveRequestId: undoDay.excuse?.leave_request_id,
            name: u?.name, email: u?.email,
            // The day, not the excuse's period — the day's `excuse` block
            // carries no dates, and the undo takes the whole span.
            date: undoDay.date,
            leaveTypeName: undoDay.excuse?.leave_type_name ?? leaveTypeLabel(undoDay.leave_type),
            deductsBalance: undoDay.excuse?.deducts_balance,
            reason: undoDay.excuse?.reason,
            recordedBy: undoDay.excuse?.recorded_by,
          }}
          onClose={() => setUndoDay(null)}
          onDone={fetchReport}
        />
      )}
      {/* One correction turns the day `present`, fills its work hours and moves
          two summary counters, so the report is pulled again rather than
          patched. The modal raises its own toast. */}
      {correctDay && (
        <CorrectCheckoutModal
          target={{
            recordId: correctDay.check_in_id,
            name: u?.name,
            checkInTime: correctDay.check_in_time,
            date: correctDay.date,
          }}
          onClose={() => setCorrectDay(null)}
          onDone={fetchReport}
        />
      )}
    </Page>
  )
}
