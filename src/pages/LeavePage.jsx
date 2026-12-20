import { useState, useEffect, useCallback, useRef } from 'react'
import api from '../services/api'
import BlockProgress from '../components/ui/BlockProgress'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import {
  CalendarCheck, CalendarDays, CalendarClock, Wallet, Check, X,
  Inbox, Loader2, Plus, AlertTriangle, Hourglass, UserCog, SlidersHorizontal,
} from 'lucide-react'
import Button from '../components/ui/Button'
import FormDialog from '../components/ui/FormDialog'
import { Avatar, MetricCard } from '../components/ui/sunaa'
import { toneFor } from '../components/ui/sunaaMeta'
import {
  Page, PageHeader, Toolbar, FilterSelect, Tabs, TableCard, TableFoot, EmptyState, PersonCell, SkeletonRows,
} from '../components/ui/page'
import LeaveStatusBadge from '../components/ui/LeaveStatusBadge'
import LeaveExcuseBadge from '../components/ui/LeaveExcuseBadge'
import DeductsBalanceBadge from '../components/ui/DeductsBalanceBadge'
import SubmitLeaveModal from '../components/leave/SubmitLeaveModal'
import ApprovalChain from '../components/leave/ApprovalChain'
import ReassignApproverModal from '../components/leave/ReassignApproverModal'
import { LeaveTypeFilter } from '../components/leave/LeaveTypeSelect'
import {
  getLeaveUser, getLeaveReason, getLeaveStart, getLeaveEnd,
  getLeaveDays, getLeaveCalendarDays, leaveTypeName, deductsBalance, readLeaveBalance,
  leaveApiMessage, LEAVE_COPY,
  getApprovalChain, getCurrentApprover, getCurrentApproverId, getDecidingApprover,
  canReviewLeave,
} from '../utils/leave'
import { DepartmentSelect, SectionSelect, SearchInput } from '../components/attendance/filters'
import { ExportButton, SortableTh, ToggleChip, MultiSelect } from '../components/attendance/controls'
import { sortParams } from '../utils/attendanceQuery'
import { useDeptSections } from '../utils/useDeptSections'

function formatDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Damascus' })
}

// Laravel paginators arrive under different wrapper keys depending on the
// resource; read the common ones and fall back to a flat array / empty page.
function pickPage(data, keys) {
  for (const k of keys) {
    const v = data?.[k]
    if (v && Array.isArray(v.data)) return v
  }
  if (data && Array.isArray(data.data)) return data
  if (Array.isArray(data)) return { data, current_page: 1, last_page: 1, total: data.length }
  return { data: [], current_page: 1, last_page: 1, total: 0 }
}

// ── Small UI atoms ───────────────────────────────────────────────────────────

// The type label plus, on a non-deducting row, the badge saying so — an
// approver reviewing a queue needs to see which requests are free.
//
// Both come off the row: `leave_type_name`/`type` for the label (the stored
// `leave_type` string is the type's Arabic label on new rows but raw free text
// on older ones, so it is never switched on), and the `deducts_balance`
// snapshot for the policy.
function LeaveTypePill({ item }) {
  const deducts = deductsBalance(item)
  return (
    <div className="sn-cellstack">
      <span className="sn-pill sn-pill-icon sn-tone-sky">{leaveTypeName(item)}</span>
      {deducts === false && <DeductsBalanceBadge deducts={false} compact short />}
    </div>
  )
}

// Days cell: the deducted working-day count (requested_days) as the headline,
// with the full calendar span shown underneath when it differs (non-working days
// inside the leave aren't charged, so the two numbers diverge). The server
// calendar is currently all seven days, so they usually match and the second
// line stays hidden — it reappears once a day off is configured. Both figures
// come from the server; nothing is counted here.
function DaysCell({ item }) {
  const days = getLeaveDays(item)
  const calendar = getLeaveCalendarDays(item)
  if (days == null) return <span className="sn-muted">—</span>
  return (
    <div className="sn-titlecell" style={{ whiteSpace: 'nowrap' }}>
      <b style={{ fontWeight: 600 }}>{days} يوم عمل</b>
      {calendar != null && calendar !== days && <small>{calendar} يوم تقويمي</small>}
    </div>
  )
}

function PeriodCell({ item }) {
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {formatDate(getLeaveStart(item))} — {formatDate(getLeaveEnd(item))}
    </span>
  )
}

function ReasonCell({ reason }) {
  return reason
    ? <div className="sn-clamp2" style={{ fontSize: 12.5, maxWidth: 240 }} title={reason}>{reason}</div>
    : <span className="sn-muted">—</span>
}

// ── Leave balance ────────────────────────────────────────────────────────────

const fmtDays = v => (v == null ? '—' : String(v).padStart(2, '0'))

function BalanceWidget({ balance, loading }) {
  return (
    <>
      <div className="sn-metricgrid">
        <MetricCard icon={Wallet} tone="sage" label="الرصيد السنوي المخصص" loading={loading} value={fmtDays(balance?.allocated)} sub="يوم" />
        <MetricCard icon={CalendarClock} tone="rose" label="الأيام المستخدمة" loading={loading} value={fmtDays(balance?.used)} sub="يوم" />
        {/* Approved days that justified an absence without costing the
            allocation. Deliberately labelled apart from "الأيام المستخدمة": it
            is excluded from used_days by design, and reading it as part of the
            allocation is exactly the mistake to prevent. */}
        <div title={LEAVE_COPY.nonDeductingDaysHint} style={{ display: 'grid' }}>
          <MetricCard icon={CalendarCheck} tone="lav" label={LEAVE_COPY.nonDeductingDays} loading={loading} value={fmtDays(balance?.nonDeducting)} sub="يوم" />
        </div>
        <MetricCard icon={CalendarDays} tone="sky" label="الأيام المتبقية" loading={loading} value={fmtDays(balance?.remaining)} sub="يوم" />
      </div>
      {/* One block per allocated day while that stays readable, else tenths. */}
      {!loading && balance?.allocated > 0 && balance?.used != null && (
        <section className="sn-card is-pad sn-balancebar">
          <div className="sn-balancebar-head">
            <span>المستخدم من الرصيد السنوي</span>
            <span className="num">{balance.used} / {balance.allocated}</span>
          </div>
          <BlockProgress
            value={balance.used} max={balance.allocated}
            blocks={Number.isInteger(balance.allocated) && balance.allocated <= 31 ? balance.allocated : 10}
            label="المستخدم من الرصيد السنوي"
          />
        </section>
      )}
      {!loading && Number(balance?.overBalance ?? 0) > 0 && (
        <div className="sn-note is-error" role="status">
          <AlertTriangle size={14} /><span>تجاوز الرصيد بـ {balance.overBalance} يوم</span>
        </div>
      )}
    </>
  )
}

// `manager_id` is no longer "the manager responsible for this request" — it
// tracks whoever must act NOW, advancing with the chain and coming to rest on
// whoever made the final decision. So a pending row names its current approver
// as such; a decided one shows the approver who closed it, unlabelled, because
// "current" would be a claim about a request nobody is holding any more. The
// full picture is the سير الاعتماد column.
function LeaveOriginCell({ item }) {
  if (item.is_excuse) {
    return (
      <div className="sn-cellstack">
        <LeaveExcuseBadge compact />
        <small style={{ whiteSpace: 'nowrap' }}>{item.creator?.name ?? 'الموارد البشرية'}</small>
      </div>
    )
  }
  const current = getCurrentApprover(item)
  // Once decided, the name to show is the step that actually decided — taken
  // from the chain, which every listing loads, rather than from `manager`,
  // which is a relation a payload may or may not carry.
  const decided = current ? null : getDecidingApprover(item)
  const name = current?.name ?? decided?.name ?? item.manager?.name ?? '—'
  return (
    <div className="sn-titlecell">
      <b style={{ fontWeight: 600 }}>طلب موظف</b>
      <small style={{ whiteSpace: 'nowrap' }}>{current ? `${LEAVE_COPY.currentApprover}: ${name}` : name}</small>
    </div>
  )
}

// ── Review (approve / reject) modal ──────────────────────────────────────────

// No note/comment field: PATCH …/review accepts `status` only, so anything else
// typed here would be silently dropped by the API.
function ReviewModal({ item, action, onClose, onConfirm }) {
  const [submitting, setSubmitting] = useState(false)
  const u = getLeaveUser(item)
  const isApprove = action === 'approve'
  const chain = getApprovalChain(item)
  // A rejection at any step is final: the request becomes `rejected` and every
  // step behind it becomes `skipped`. Worth saying out loud before the click,
  // but only when there is a later step for it to cost — counted over the steps
  // still PENDING, not the whole chain, because on the last step of a chain
  // whose earlier steps have all approved there is nothing left to skip.
  const endsChain = !isApprove && chain.filter(s => s.status === 'pending').length > 1

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  const confirm = async () => {
    setSubmitting(true)
    const ok = await onConfirm()
    if (!ok) setSubmitting(false) // keep modal open on failure; parent closes on success
  }

  return (
    <FormDialog
      icon={isApprove ? Check : X} tone={isApprove ? 'sage' : 'rose'}
      title={isApprove ? 'الموافقة على طلب الإجازة' : 'رفض طلب الإجازة'}
      subtitle={isApprove
        ? 'سيتم اعتماد الإجازة وإظهار الموظف ضمن قائمة الإجازات المعتمدة.'
        : 'سيتم رفض الطلب ولن يؤثر على سجل حضور الموظف.'}
      onClose={onClose} busy={submitting} width={480}
      footer={(
        <>
          <Button variant={isApprove ? 'primary' : 'solidDanger'} onClick={confirm} disabled={submitting}>
            {submitting ? <Loader2 size={14} className="animate-spin" /> : (isApprove ? <Check size={14} /> : <X size={14} />)}
            {isApprove ? 'اعتماد الموافقة' : 'تأكيد الرفض'}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>إلغاء</Button>
        </>
      )}
    >
          <div className="sn-person sn-dialogperson">
            <Avatar name={u?.name ?? '؟'} tone={toneFor(u?.name ?? '')} />
            <div className="sn-titlecell">
              <b>{u?.name ?? '—'}</b>
              <small>
                {leaveTypeName(item)} · {formatDate(getLeaveStart(item))} — {formatDate(getLeaveEnd(item))}
                {getLeaveDays(item) != null && ` · ${getLeaveDays(item)} يوم عمل`}
              </small>
            </div>
          </div>

          {chain.length > 0 && (
            <div className="sn-field">
              <label>{LEAVE_COPY.approvalChain}</label>
              <ApprovalChain item={item} />
            </div>
          )}

          {endsChain && (
            <div className="sn-note is-warn" style={{ marginBottom: 15 }}><AlertTriangle size={14} /><span>{LEAVE_COPY.chainRejectionHint}</span></div>
          )}

          {getLeaveReason(item) && (
            <div className="sn-field" style={{ marginBottom: 0 }}>
              <label>سبب الطلب</label>
              <div className="sn-quote">{getLeaveReason(item)}</div>
            </div>
          )}
    </FormDialog>
  )
}

// ── Table rows ───────────────────────────────────────────────────────────────

const SELF_APPROVAL_BLOCKED =
  'لا يمكن اعتماد طلب يظهر فيه مقدّم الطلب نفسه معتمِداً. يمكن رفض الطلب فقط.'

// A request whose own author holds the step that is currently up for decision.
// v10 refuses to APPROVE these whenever they were created (ReviewLeaveRequest's
// rule on `status`), which is what closes rows stored before submission-side
// enforcement existed. Rejection stays open on purpose — it is the only way
// such a row can be closed out at all.
//
// The comparison is against the CURRENT approver, not a fixed one: with a chain
// the question is only ever about the step being decided now, and that is
// exactly what the review gate asks.
function isSelfAssigned(item) {
  const userId = item?.user_id ?? getLeaveUser(item)?.id
  const currentApproverId = getCurrentApproverId(item)
  return userId != null && currentApproverId != null && String(userId) === String(currentApproverId)
}

// Shown in place of the buttons when the caller may not decide this request:
// an approver whose turn has not come, or an admin, who reads this queue as a
// supervisor and is never on a chain at all. Dead buttons would come back 422
// on every press; naming who is holding the request is the answer they actually
// need. `observer` only picks the wording — "not your turn yet" is a promise of
// a turn that an admin is never going to get.
function WaitingOnApprover({ item, observer }) {
  const current = getCurrentApprover(item)
  const name = current?.name ?? (current?.id != null ? `#${current.id}` : null)
  const fallback = observer ? LEAVE_COPY.observingOnly : LEAVE_COPY.notYourTurn
  return (
    <span className="sn-pill sn-pill-icon sn-tone-muted" title={fallback}>
      <Hourglass size={12} aria-hidden="true" />
      {name ? `${LEAVE_COPY.waitingOn}: ${name}` : fallback}
    </span>
  )
}

// `supervisor` is the admin's reading of this queue: they see every request but
// decide none of them, and reassignment is the one thing they may do. Both
// halves come from the same role, so they travel as one prop.
function ApprovalRow({ item, onReview, supervisor, onReassign }) {
  const u = getLeaveUser(item)
  const isPending = item.status === 'pending' && !item.is_excuse
  const selfAssigned = isSelfAssigned(item)
  // The approvals queue now lists every request the caller is anywhere on the
  // chain of, including steps whose turn has not come — so being in the queue
  // is not permission to decide. Only `can_review` is.
  const canReview = canReviewLeave(item)
  return (
    <tr>
      <td><PersonCell name={u?.name} sub={u?.department?.name} /></td>
      <td><LeaveTypePill item={item} /></td>
      <td><LeaveOriginCell item={item} /></td>
      <td><PeriodCell item={item} /></td>
      <td><DaysCell item={item} /></td>
      <td><ReasonCell reason={getLeaveReason(item)} /></td>
      <td><LeaveStatusBadge status={item.status} /></td>
      <td><ApprovalChain item={item} compact /></td>
      <td>
        {isPending ? (
          <div className="sn-cellstack" style={{ alignItems: 'flex-end' }}>
            {canReview ? (
              <>
                <div className="sn-rowactions" style={{ gap: 6 }}>
                  <Button
                    size="sm" onClick={() => { if (!selfAssigned) onReview(item, 'approve') }}
                    disabled={selfAssigned} title={selfAssigned ? SELF_APPROVAL_BLOCKED : 'موافقة'}
                  >
                    <Check size={13} /> موافقة
                  </Button>
                  <Button size="sm" variant="ghost" className="sn-btn-reject" onClick={() => onReview(item, 'reject')} title="رفض">
                    <X size={13} /> رفض
                  </Button>
                </div>
                {selfAssigned && <small style={{ maxWidth: 210 }}>{SELF_APPROVAL_BLOCKED}</small>}
              </>
            ) : (
              <WaitingOnApprover item={item} observer={supervisor} />
            )}
            {supervisor && (
              <Button size="sm" variant="ghost" onClick={() => onReassign(item)} title={LEAVE_COPY.reassignHint}>
                <UserCog size={13} /> {LEAVE_COPY.reassign}
              </Button>
            )}
          </div>
        ) : (
          <span className="sn-muted">—</span>
        )}
      </td>
    </tr>
  )
}

function MineRow({ item }) {
  return (
    <tr>
      <td><LeaveTypePill item={item} /></td>
      <td><LeaveOriginCell item={item} /></td>
      <td><PeriodCell item={item} /></td>
      <td><DaysCell item={item} /></td>
      <td><ReasonCell reason={getLeaveReason(item)} /></td>
      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(item.created_at)}</td>
      <td><LeaveStatusBadge status={item.status} /></td>
      {/* Own requests get the chain too: where a request has got to, and who is
          holding it, is the first thing the employee asks. Excuses HR filed
          have no chain and fall back to a dash. */}
      <td><ApprovalChain item={item} compact /></td>
    </tr>
  )
}

// `field` = sortable (leave-requests whitelist: created_at, start_date,
// end_date, requested_days, status, leave_type, reviewed_at, id; the approvals
// queue additionally allows employee_name / employee_email).
//
// The chain column carries no `field`: `approvals` is a relation the listing
// endpoints do not sort on, so offering a sort header would only earn a 422.
const APPROVAL_COLS = [
  { label: 'الموظف', field: 'employee_name' },
  { label: 'نوع الإجازة', field: 'leave_type' },
  { label: 'المصدر', field: 'is_excuse' },
  { label: 'الفترة', field: 'start_date' },
  { label: 'الأيام المحتسبة', field: 'requested_days' },
  { label: 'السبب' },
  { label: 'الحالة', field: 'status' },
  { label: LEAVE_COPY.approvalChain },
  { label: '' },
]
const MINE_COLS = [
  { label: 'نوع الإجازة', field: 'leave_type' },
  { label: 'المصدر', field: 'is_excuse' },
  { label: 'الفترة', field: 'start_date' },
  { label: 'الأيام المحتسبة', field: 'requested_days' },
  { label: 'السبب' },
  { label: 'تاريخ الطلب', field: 'created_at' },
  { label: 'الحالة', field: 'status' },
  { label: LEAVE_COPY.approvalChain },
]

// `?status=…` / `?statuses=a,b`. `cancelled` is the fourth lifecycle value — an
// HR excuse undone through DELETE …/excuse. Such rows drop out of every default
// listing by no longer being approved, so this option is the only way to find
// them again; it is never filtered out client-side.
const STATUS_OPTIONS = [
  { id: 'pending', name: 'قيد المراجعة' },
  { id: 'approved', name: 'موافَق عليها' },
  { id: 'rejected', name: 'مرفوضة' },
  { id: 'cancelled', name: 'ملغاة' },
]

// ── Main page ────────────────────────────────────────────────────────────────

export default function LeavePage() {
  const { user } = useAuth()
  const toast = useToast()
  const canApprove = ['admin', 'manager', 'chief'].includes(user?.role)
  // POST /leave-requests authorizes employee|manager|chief — admins are rejected
  // with a 403, so they get no submit button even though they can see the page.
  const canSubmit = ['employee', 'manager', 'chief'].includes(user?.role)
  // Same gate the attendance pages use: only admin / can_view_attendance users
  // may filter by department (managers/chiefs are dept-scoped server-side).
  const hasFullAccess = user?.role === 'admin' || !!user?.can_view_attendance

  const [tab, setTab] = useState(canApprove ? 'approvals' : 'mine')
  const tabs = [
    ...(canApprove ? [{ value: 'approvals', label: 'بانتظار موافقتي', icon: Inbox }] : []),
    { value: 'mine', label: 'طلباتي', icon: CalendarDays },
  ]

  // Leave balance (authenticated user)
  const [balance, setBalance] = useState(null)
  const [balanceLoading, setBalanceLoading] = useState(true)

  // List state (shared between the two tabs — refetched on tab switch)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)

  // Filters shared by both tabs (both endpoints accept them)
  const [statuses, setStatuses] = useState([])       // pending/approved/rejected/cancelled
  const [leaveType, setLeaveType] = useState('')
  const [excuseFilter, setExcuseFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')       // overlap semantics
  const [dateTo, setDateTo] = useState('')
  const [reviewed, setReviewed] = useState(false)
  // Approvals-only employee-side filters
  const [search, setSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [departments, setDepartments] = useState([])
  const [mineSort, setMineSort] = useState(null)
  const [approvalsSort, setApprovalsSort] = useState(null)
  const [showExtra, setShowExtra] = useState(false)

  // Managers/chiefs have no department picker (their queue is already scoped)
  // but may still filter by section — feed them their own department's sections.
  const sectionDeptId = hasFullAccess ? departmentId : (user?.department_id ?? '')
  const sections = useDeptSections(sectionDeptId, departments, { canFetch: user?.role === 'admin' })

  const [review, setReview] = useState(null) // { item, action }
  const [reassign, setReassign] = useState(null) // request whose step is moving
  const [submitting, setSubmitting] = useState(false) // new-request modal open

  // The admin's reading of the approvals queue. They are never on a chain, so
  // the listing hands them every request instead — read-only, `can_review` is
  // false on every row — and reassignment is the one action they get: it moves
  // one pending step to another approver and decides nothing, the review gate
  // still refusing admins, so it is never presented as an override.
  const isSupervisor = user?.role === 'admin'

  const reqRef = useRef(0)

  const isApprovals = tab === 'approvals'

  // Approvers only (the /attendance/departments route allows managers/chiefs
  // too — they need it for their own department's nested sections).
  useEffect(() => {
    if (!canApprove) return
    api.get('/attendance/departments')
      .then(res => setDepartments(res.data.departments ?? []))
      .catch(() => setDepartments([]))
  }, [canApprove])

  // Clear an orphan section whenever the department changes (422 otherwise).
  const changeDepartment = v => { setDepartmentId(v); setSectionId('') }

  const fetchBalance = useCallback(() => {
    setBalanceLoading(true)
    api.get('/attendance/leave-balance')
      .then(res => setBalance(readLeaveBalance(res.data)))
      .catch(() => setBalance(null))
      .finally(() => setBalanceLoading(false))
  }, [])

  // Filter params of the active tab, shared by the fetch and its XLSX export.
  const buildFilters = useCallback(() => {
    const params = {}
    if (statuses.length) params.statuses  = statuses.join(',')
    if (leaveType)       params.leave_type = leaveType
    if (excuseFilter !== '') params.is_excuse = excuseFilter
    if (dateFrom)        params.date_from  = dateFrom
    if (dateTo)          params.date_to    = dateTo
    if (reviewed)        params.reviewed   = 1
    if (isApprovals) {
      if (search.trim()) params.search        = search.trim()
      if (departmentId)  params.department_id = departmentId
      if (sectionId)     params.section_id    = sectionId
    }
    return { ...params, ...sortParams(isApprovals ? approvalsSort : mineSort) }
  }, [statuses, leaveType, excuseFilter, dateFrom, dateTo, reviewed, isApprovals,
      search, departmentId, sectionId, approvalsSort, mineSort])

  const fetchList = useCallback(async (targetPage) => {
    const reqId = ++reqRef.current
    setLoading(true)
    try {
      const url = isApprovals
        ? '/attendance/leave-requests/approvals'
        : '/attendance/leave-requests'
      const res = await api.get(url, { params: { ...buildFilters(), page: targetPage } })
      if (reqId !== reqRef.current) return
      const pag = pickPage(res.data, ['leave_requests', 'requests', 'approvals'])
      setRows(pag.data ?? [])
      setLastPage(pag.last_page ?? 1)
      setTotal(pag.total ?? (pag.data?.length ?? 0))
    } catch {
      if (reqId === reqRef.current) { setRows([]); setTotal(0); setLastPage(1) }
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [isApprovals, buildFilters])

  useEffect(() => { fetchBalance() }, [fetchBalance])

  // Reset to page 1 on tab switch or when any filter/sort changes, then fetch
  useEffect(() => {
    setPage(1)
    fetchList(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, statuses, leaveType, excuseFilter, dateFrom, dateTo, reviewed,
      search, departmentId, sectionId, mineSort, approvalsSort])

  // Fetch on page change (without resetting)
  useEffect(() => { fetchList(page) }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  // Topbar refresh button
  useEffect(() => {
    const handler = () => { fetchBalance(); fetchList(page) }
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchBalance, fetchList, page])

  const submitReview = async () => {
    if (!review) return false
    const status = review.action === 'approve' ? 'approved' : 'rejected'
    try {
      await api.patch(`/attendance/leave-requests/${review.item.id}/review`, { status })
      toast.success(review.action === 'approve' ? 'تمت الموافقة على طلب الإجازة' : 'تم رفض طلب الإجازة')
      setReview(null)
      fetchList(page)
      return true
    } catch (err) {
      toast.error(leaveApiMessage(err))
      return false
    }
  }

  // The 201 carries a refreshed balance, but for the *request's* year — booking
  // leave in a future year returns that year's figures, which must not replace
  // the current year's widget. Only adopt it when the years line up.
  const onSubmitted = (nextBalance) => {
    setSubmitting(false)
    toast.success('تم إرسال طلب الإجازة إلى المعتمد الأول في السلسلة')
    const sameYear = nextBalance?.year != null && balance?.year != null
      ? nextBalance.year === balance.year
      : false
    if (sameYear) setBalance(nextBalance)
    else fetchBalance()
    if (tab === 'mine') fetchList(page)
    else setTab('mine')
  }

  const cols = isApprovals ? APPROVAL_COLS : MINE_COLS
  // Past the main row, the rarer filters sit behind «فلاتر إضافية»; the chip
  // counts the ones on so a narrowed list never looks complete.
  const extraActive = [excuseFilter !== '', dateFrom, dateTo, reviewed].filter(Boolean).length
  const hasFilters = Boolean(
    statuses.length || leaveType || excuseFilter !== '' || dateFrom || dateTo || reviewed ||
    (isApprovals && (search || departmentId || sectionId))
  )
  const clearFilters = () => {
    setStatuses([]); setLeaveType(''); setExcuseFilter(''); setDateFrom(''); setDateTo(''); setReviewed(false)
    setSearch(''); setDepartmentId(''); setSectionId('')
  }
  const emptyMessage = hasFilters
    ? 'لا توجد طلبات مطابقة لهذه الفلاتر'
    : isApprovals
      // "awaiting YOUR review" would be wrong for the admin, whose queue is
      // every request in the company and none of them theirs to decide.
      ? (isSupervisor ? 'لا توجد طلبات إجازة' : 'لا توجد طلبات إجازة بانتظار مراجعتك')
      : 'لم تقم بإرسال أي طلبات إجازة بعد'

  return (
    <Page>
      <PageHeader
        title="إدارة الإجازات"
        subtitle={canApprove
          ? 'الطلبات التي تنتظر قرارك، ومتابعة طلباتك ورصيد إجازاتك الشخصي.'
          : 'متابعة طلبات إجازتك ورصيدك السنوي المتبقّي.'}
        actions={(
          <>
            {/* The leave-list workbook gained a `يُخصم من الرصيد` column right
                after `نوع الإجازة`, shifting every later column by one. Nothing
                here reads the file back, so there is no fixed index to update. */}
            <ExportButton
              url={isApprovals ? '/attendance/leave-requests/approvals' : '/attendance/leave-requests'}
              params={buildFilters()}
              filename={isApprovals ? 'leave-approvals.xlsx' : 'leave-requests.xlsx'}
            />
            {canSubmit && (
              <Button onClick={() => setSubmitting(true)}>
                <Plus size={15} /> طلب إجازة
              </Button>
            )}
          </>
        )}
      />

      <BalanceWidget balance={balance} loading={balanceLoading} />

      <Toolbar>
        {/* Employee-side filters — approvals queue only */}
        {isApprovals && <SearchInput value={search} onChange={setSearch} placeholder="ابحث باسم الموظف" />}
        {isApprovals && hasFullAccess && (
          <DepartmentSelect departments={departments} value={departmentId} onChange={changeDepartment} />
        )}
        {/* Managers/chiefs see it too — fed from their own department */}
        {isApprovals && (
          <SectionSelect sections={sections} value={sectionId} onChange={setSectionId} disabled={hasFullAccess && !departmentId} />
        )}

        {/* Status multi-filter (statuses=pending,approved,…) */}
        <MultiSelect label="الحالة" options={STATUS_OPTIONS} values={statuses} onChange={setStatuses} />

        {/* Leave type — fed from the HR vocabulary and sending the type's
            `code`. The filter accepts a code, an Arabic/English name or the
            legacy free text, so it keeps matching rows filed both before and
            after types existed.

            Which types are offered follows the source filter: the approvals
            queue only ever holds employee-filed requests, while "طلباتي" with
            no source filter can hold both, so it gets the union — otherwise
            excuse-only types would be missing from a list containing them. */}
        <LeaveTypeFilter
          forForm={isApprovals || excuseFilter === '0'
            ? 'requests'
            : excuseFilter === '1' ? 'excuses' : 'all'}
          value={leaveType} onChange={setLeaveType}
        />

        <button
          type="button" className="sn-chip" aria-pressed={showExtra} aria-expanded={showExtra}
          onClick={() => setShowExtra(v => !v)}
        >
          <SlidersHorizontal size={14} />
          فلاتر إضافية
          {extraActive > 0 && <span className="sn-tab-count">{extraActive.toLocaleString('ar-EG')}</span>}
        </button>

        {hasFilters && (
          <Button variant="ghost" onClick={clearFilters}><X size={14} /> مسح الفلاتر</Button>
        )}
      </Toolbar>

      {showExtra && (
        <div className="sn-toolbar sn-extrafilters">
          <FilterSelect label="المصدر" value={excuseFilter} onChange={setExcuseFilter}>
            <option value="">كل المصادر</option>
            <option value="0">طلبات الموظفين</option>
            <option value="1">أعذار إدارية</option>
          </FilterSelect>
          {/* Period window — matches any request whose leave overlaps it */}
          <div className="sn-range" title="أي طلب تتقاطع فترته مع هذا النطاق">
            <input type="date" className="sn-date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} aria-label="من تاريخ" />
            <span>—</span>
            <input type="date" className="sn-date" value={dateTo} onChange={e => setDateTo(e.target.value)} aria-label="إلى تاريخ" />
          </div>
          <ToggleChip
            label="تمت مراجعتها" icon={Check}
            active={reviewed} onChange={setReviewed}
            title="عرض الطلبات التي تمت مراجعتها فقط"
          />
        </div>
      )}

      <TableCard
        title="طلبات الإجازة"
        subtitle={loading ? ' ' : (
          <span title={isApprovals ? LEAVE_COPY.chainOrderHint : undefined}>
            {total.toLocaleString('ar-EG')} طلباً
            {isApprovals && ` · ${isSupervisor ? LEAVE_COPY.adminQueueHint : LEAVE_COPY.queueHint}`}
          </span>
        )}
        action={tabs.length > 1 && (
          <Tabs label="قائمة الطلبات" value={tab} onChange={setTab} items={tabs} />
        )}
        footer={rows.length > 0 && (
          <TableFoot shown={rows.length} total={total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        {!loading && rows.length === 0 ? (
          <EmptyState icon={Inbox} title={emptyMessage} />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>
                {cols.map((col, i) => (
                  <SortableTh
                    key={col.label || i} label={col.label} field={col.field}
                    sort={isApprovals ? approvalsSort : mineSort}
                    onSort={isApprovals ? setApprovalsSort : setMineSort}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={cols.length} />
                : tab === 'approvals'
                  ? rows.map((item, idx) => (
                      <ApprovalRow
                        key={item.id ?? idx} item={item}
                        onReview={(it, action) => setReview({ item: it, action })}
                        supervisor={isSupervisor} onReassign={setReassign}
                      />
                    ))
                  : rows.map((item, idx) => <MineRow key={item.id ?? idx} item={item} />)}
            </tbody>
          </table>
        )}
      </TableCard>

      {review && (
        <ReviewModal
          item={review.item} action={review.action}
          onClose={() => setReview(null)} onConfirm={submitReview}
        />
      )}

      {reassign && (
        <ReassignApproverModal
          item={reassign}
          onClose={() => setReassign(null)}
          onDone={() => { setReassign(null); toast.success(LEAVE_COPY.reassignDone); fetchList(page) }}
        />
      )}

      {submitting && (
        <SubmitLeaveModal onClose={() => setSubmitting(false)} onSubmitted={onSubmitted} />
      )}
    </Page>
  )
}
