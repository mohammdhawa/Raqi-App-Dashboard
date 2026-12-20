// The employee turned up at work before their approved leave was over
// (POST /attendance/leave-requests/{id}/return-to-work).
//
// The sibling of UndoExcuseModal on the other half of the leave list, and the
// difference is the whole point of both:
//   • UndoExcuseModal retracts an HR entry that should never have existed, so
//     the entire row goes away and the absence comes back.
//   • this one ends a real leave a named manager granted. The days the employee
//     did take stay leave and stay approved; only the remainder is handed back.
//     Nothing about the approval is undone, which is why the confirm says so —
//     HR is recording an attendance fact, not reversing someone's decision.
//
// The outcome depends on the return date, so the modal states which one will
// happen before the click: returning mid-leave shortens it, returning on the
// first day leaves nothing to keep and cancels it. Both free the day for a
// check-in, which is what HR actually came here to do.
//
// The reason is optional, like the undo's: HR is recording something that
// happened, not justifying a decision. It reaches the employee when given.

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarCheck, Loader2, ShieldCheck, TriangleAlert } from 'lucide-react'
import Button from '../ui/Button'
import FormDialog from '../ui/FormDialog'
import { useToast } from '../ui/Toast'
import DeductsBalanceBadge from '../ui/DeductsBalanceBadge'
import {
  LEAVE_COPY, deductsBalance, leaveApiMessage, returnLeaveToWork,
} from '../../utils/leave'

const REASON_MAX = 2000

const dayKey = value => (value ? String(value).slice(0, 10) : '')

function fmtDay(value) {
  if (!value) return '—'
  const d = new Date(`${dayKey(value)}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('ar-EG', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Damascus',
  })
}

/** Inclusive calendar days between two Y-m-d keys, or 0 when the range is empty. */
function daysBetween(from, to) {
  const a = new Date(`${from}T00:00:00Z`)
  const b = new Date(`${to}T00:00:00Z`)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0
  return Math.max(0, Math.round((b - a) / 86400000) + 1)
}

/** The day before `key`, as a Y-m-d key. */
function dayBefore(key) {
  const d = new Date(`${key}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return key
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

function Note({ icon: Icon, tone = 'info', children }) {
  return (
    <div className={`sn-note ${tone === 'warn' ? 'is-warn' : 'is-info'}`}>
      <Icon size={14} /><span>{children}</span>
    </div>
  )
}

/**
 * @param {object} target  { leaveRequestId, name, email, startDate, endDate,
 *                           leaveTypeName, deductsBalance, approvedBy,
 *                           defaultReturnedOn }
 *                         `defaultReturnedOn` is the day the caller is looking
 *                         at — the leave tab is always keyed to one, and that
 *                         day is why the employee is standing there. It is
 *                         clamped into the leave below, so a stale view cannot
 *                         preselect a date the endpoint would refuse.
 * @param {Function} onDone  called with the API payload after a success, and
 *                           with `null` when the view is merely stale. Callers
 *                           refetch: one call moves the roster, the day's
 *                           counters and the balance at once.
 */
export default function ReturnToWorkModal({ target, onClose, onDone }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [reasonError, setReasonError] = useState('')
  // A business-rule refusal this dialog cannot argue with — the leave is no
  // longer approved, or was never this caller's to touch. Retrying fails the same.
  const [resolved, setResolved] = useState(false)

  const start = dayKey(target?.startDate)
  const end = dayKey(target?.endDate)

  // Default to the day on screen, but never outside the leave: the endpoint
  // refuses those, and offering one would be a 422 the user cannot read off the
  // form. Falls back to the leave's own start when there is no day in hand.
  const initial = useMemo(() => {
    const wanted = dayKey(target?.defaultReturnedOn)
    if (!wanted || !start || !end) return wanted || start || ''
    if (wanted < start) return start
    if (wanted > end) return end
    return wanted
  }, [target?.defaultReturnedOn, start, end])

  // Seeded once. The caller keys this modal by leave id, so a different row
  // mounts a fresh instance rather than leaving a previous row's date in place —
  // which is why no effect syncs this back to `initial`.
  const [returnedOn, setReturnedOn] = useState(initial)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  const leaveRequestId = target?.leaveRequestId
  // The leave's own snapshot, read the one way the dashboard reads it: `null`
  // is a row filed before the flag existed, so no refund is promised.
  const deducts = deductsBalance({ deducts_balance: target?.deductsBalance })
  const refunds = deducts === true

  // Which of the two endings this date produces, and what it costs — computed
  // here so the confirm states it before the click rather than after. Under the
  // shipped calendar every day is a working day, so calendar days are the
  // chargeable days; the response's own `days_returned` is still what the toast
  // reports, so a configured day off can only make this preview generous, never
  // the record wrong.
  const inRange = Boolean(start && end && returnedOn >= start && returnedOn <= end)
  const willCancel = inRange && returnedOn === start
  const newEnd = inRange && !willCancel ? dayBefore(returnedOn) : ''
  const daysReturned = inRange ? daysBetween(returnedOn, end) : 0

  const canSubmit = Boolean(leaveRequestId) && inRange && !resolved

  const submit = async () => {
    if (submitting || !canSubmit) return
    setError('')
    setReasonError('')

    if (!leaveRequestId) { setError(LEAVE_COPY.returnToWorkNoTarget); return }
    // Mirrors the endpoint's own field rules so the obvious cases don't need a
    // round-trip; the server's 422s are still handled below.
    if (!inRange) { setError(LEAVE_COPY.returnToWorkDateOutside); return }
    if (reason.trim().length > REASON_MAX) { setReasonError(LEAVE_COPY.returnToWorkReasonMax); return }

    setSubmitting(true)
    try {
      const data = await returnLeaveToWork(leaveRequestId, { returnedOn, reason })
      toast.success(data?.cancelled ? LEAVE_COPY.returnToWorkDoneCancelled : LEAVE_COPY.returnToWorkDone)
      onDone(data)
      onClose()
    } catch (err) {
      const status = err?.response?.status
      const data = err?.response?.data ?? {}
      if (data.errors && typeof data.errors === 'object') {
        // `returned_on` and `reason` are the only fields that can fail, and
        // only `reason` has a message worth putting under the textarea.
        const msg = leaveApiMessage(err, LEAVE_COPY.returnToWorkFailed)
        if (data.errors.reason) setReasonError(msg)
        else setError(msg)
        return
      }
      // A scope denial, not a capability one: the body is `{"message":
      // "Unauthorized."}` with no `error` code, and no amount of retrying
      // brings this employee inside the caller's departments.
      setError(status === 403
        ? LEAVE_COPY.returnToWorkUnauthorized
        : leaveApiMessage(err, LEAVE_COPY.returnToWorkFailed))
      if (status === 403 || status === 422) setResolved(true)
      // Two HR users on the same screen and the other clicked first, or the
      // leave was decided out from under this view: the screen is stale rather
      // than broken, so it is refreshed behind the message. A 403 refreshes for
      // the same reason — the action should not have been on offer. The success
      // toast never fires here, so neither case can double up on one.
      if (status === 403 || status === 422) onDone(null)
    } finally {
      setSubmitting(false)
    }
  }

  const refundLine = refunds && daysReturned > 0
    ? ` ${LEAVE_COPY.returnToWorkRefunds.replace('{n}', LEAVE_COPY.returnToWorkDays(daysReturned))}`
    : ''

  return (
    <FormDialog
      icon={CalendarCheck} title={LEAVE_COPY.returnToWorkTitle}
      subtitle={`${target?.name ?? '—'} · ${fmtDay(start)} — ${fmtDay(end)}`}
      onClose={onClose} busy={submitting} width={460}
      footer={(
        <>
          <Button onClick={submit} disabled={submitting || !canSubmit}>
            {submitting ? <Loader2 size={15} className='animate-spin' /> : <CalendarCheck size={15} />}
            {LEAVE_COPY.returnToWork}
          </Button>
          <Button variant='ghost' onClick={onClose} disabled={submitting}>إلغاء</Button>
        </>
      )}
    >
      <div className='sn-stack'>

          {/* The leave being ended, and who granted it — the decision that is
              deliberately NOT being undone here. */}
          <div className='sn-excusecard' style={{ '--tone': 'var(--c-primary)', background: 'var(--c-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--c-primary)' }}>
                {target?.leaveTypeName ?? 'إجازة معتمدة'}
              </span>
              <DeductsBalanceBadge deducts={deducts} compact short />
            </div>
            <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>
              اعتمدها: {target?.approvedBy ?? '—'}
            </span>
          </div>

          <Note icon={CalendarCheck}>{LEAVE_COPY.returnToWorkHint}</Note>

          {/* Return date — bounded by the leave, so the form cannot offer a
              date the endpoint would refuse. */}
          <div>
            <label className='sn-countlabel'>
              {LEAVE_COPY.returnToWorkDate}
            </label>
            <input
              type='date' value={returnedOn} min={start} max={end}
              onChange={e => { setReturnedOn(e.target.value); setError('') }}
              className={`sn-input ${inRange ? '' : 'is-error'}`}
            />
            <div className='sn-field-hint'>
              {LEAVE_COPY.returnToWorkDateHint}
              </div>
          </div>

          {/* Which of the two endings this date produces, and the refund only
              when the type actually deducts. */}
          {inRange && (
            <Note icon={TriangleAlert} tone='warn'>
              {willCancel
                ? LEAVE_COPY.returnToWorkCancels
                : LEAVE_COPY.returnToWorkShortens
                  .replace('{end}', fmtDay(newEnd))
                  .replace('{was}', fmtDay(end))}
              {refundLine}
            </Note>
          )}

          {/* The distinction the endpoint rests on, stated where it is acted on. */}
          <Note icon={ShieldCheck}>{LEAVE_COPY.returnToWorkKeepsApproval}</Note>

          {/* Optional — see the header comment. */}
          <div>
            <label className='sn-countlabel'>
              {LEAVE_COPY.returnToWorkReason}
              <span className='num'>{reason.length}/{REASON_MAX}</span>
            </label>
            <textarea
              value={reason} maxLength={REASON_MAX} rows={3}
              onChange={e => { setReason(e.target.value); setReasonError('') }}
              placeholder={LEAVE_COPY.returnToWorkReasonPlaceholder}
              className={`sn-input ${reasonError ? 'is-error' : ''}`}
            />
            {reasonError
              ? <div className='sn-field-error'>{reasonError}</div>
              : <div className='sn-field-hint'>{LEAVE_COPY.returnToWorkReasonHint}</div>}
          </div>

          {error && <div className='sn-note is-error' role='alert'><AlertTriangle size={14} /><span>{error}</span></div>}
      </div>
    </FormDialog>
  )
}
