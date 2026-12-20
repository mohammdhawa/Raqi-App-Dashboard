// HR retracts an excuse it filed by mistake — wrong employee, wrong dates,
// wrong type (DELETE /attendance/leave-requests/{id}/excuse).
//
// Two things separate this from undoing an attendance refusal, and both are in
// the copy rather than in a guard:
//   • the employee IS notified. Restoring a refused day is good news; this is
//     the opposite — their absence stops being justified and the right
//     paperwork may still be owed, so the confirm says so.
//   • it is not a delete. The row survives as «ملغاة», the period is free again
//     and the corrected excuse is filed straight after through ExcuseLeaveModal.
//     Nothing restores a cancelled entry, which is why the confirm says both.
//
// The reason is deliberately optional: HR is correcting its own slip, and
// demanding a justification for admitting one is friction on the wrong side of
// the mistake. It is passed on to the employee when given.

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, ShieldPlus, Undo2 } from 'lucide-react'
import Button from '../ui/Button'
import FormDialog from '../ui/FormDialog'
import { useToast } from '../ui/Toast'
import DeductsBalanceBadge from '../ui/DeductsBalanceBadge'
import {
  EXCUSE_ALREADY_UNDONE, EXCUSED_META, LEAVE_COPY,
  deductsBalance, leaveApiMessage, undoLeaveExcuse,
} from '../../utils/leave'

const REASON_MAX = 2000

function fmtDay(value) {
  if (!value) return '—'
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('ar-EG', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Damascus',
  })
}

function Warning({ icon: Icon, tone = 'warn', children }) {
  return (
    <div className={`sn-note ${tone === 'info' ? 'is-info' : 'is-warn'}`}>
      <Icon size={14} /><span>{children}</span>
    </div>
  )
}

/**
 * @param {object} target  { leaveRequestId, name, email, startDate, endDate,
 *                           date, leaveTypeName, deductsBalance, reason,
 *                           recordedBy }
 *                         `deductsBalance` comes from the excuse block the
 *                         caller already has — a refund is never promised for a
 *                         non-deducting excuse.
 *                         `startDate`/`endDate` are the excuse's own period
 *                         where the caller knows it; the day grid knows only
 *                         the day it was clicked on and passes `date` instead,
 *                         which is why the whole-span note is not conditional
 *                         on a range it cannot see.
 * @param {Function} onDone  called with the API payload after a success, and
 *                           with `null` when the view is merely stale (someone
 *                           else undid the same row first). Callers refetch:
 *                           one undo moves the day, the summary counters and
 *                           the balance at once. The payload's `balance` is the
 *                           employee's fresh balance where one is on screen.
 */
export default function UndoExcuseModal({ target, onClose, onDone }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [reasonError, setReasonError] = useState('')
  // A business-rule refusal this dialog cannot argue with — the excuse is
  // already undone, or was never HR's to undo. Retrying would fail identically.
  const [resolved, setResolved] = useState(false)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  const leaveRequestId = target?.leaveRequestId
  // The excuse's own snapshot, read the one way the dashboard reads it: `null`
  // is a row filed before the flag existed, so nothing is claimed about it and
  // no refund is promised.
  const deducts = deductsBalance({ deducts_balance: target?.deductsBalance })
  const refunds = deducts === true
  const canSubmit = Boolean(leaveRequestId) && !resolved

  const submit = async () => {
    if (submitting || !canSubmit) return
    setError('')
    setReasonError('')

    if (!leaveRequestId) { setError(LEAVE_COPY.undoExcuseNoTarget); return }
    // Mirrors the endpoint's only field rule so the obvious case doesn't need a
    // round-trip; the server's own 422 on `reason` is still handled below.
    if (reason.trim().length > REASON_MAX) { setReasonError(LEAVE_COPY.undoExcuseReasonMax); return }

    setSubmitting(true)
    try {
      const data = await undoLeaveExcuse(leaveRequestId, reason)
      toast.success(LEAVE_COPY.undoExcuseDone)
      onDone(data)
      onClose()
    } catch (err) {
      const status = err?.response?.status
      const data = err?.response?.data ?? {}
      if (data.errors && typeof data.errors === 'object') {
        // `reason` is the only field that can fail — the length limit.
        setReasonError(leaveApiMessage(err, LEAVE_COPY.undoExcuseReasonMax))
        return
      }
      // A scope denial, not a capability one: the body is `{"message":
      // "Unauthorized."}` with no `error` code, and no amount of retrying
      // brings this employee inside the caller's departments.
      setError(status === 403
        ? LEAVE_COPY.undoExcuseUnauthorized
        : leaveApiMessage(err, LEAVE_COPY.undoExcuseFailed))
      if (status === 403 || status === 422) setResolved(true)
      // Two HR users on the same screen and the other clicked first: the excuse
      // is gone, the screen is stale rather than broken, and the employee was
      // not notified a second time — so this is an answer, and the view is
      // refreshed behind the message. A 403 refreshes for the same reason: the
      // action should not have been on offer. The success toast never fires
      // here, so neither case can double up on one.
      if (status === 403 || data.message === EXCUSE_ALREADY_UNDONE) onDone(null)
    } finally {
      setSubmitting(false)
    }
  }

  // The excuse's own period when the caller knows it, otherwise the day it was
  // clicked on. Anything but a known single day is undone as a whole span.
  const spanKnown = Boolean(target?.startDate && target?.endDate)
  const oneDay = spanKnown && target.startDate === target.endDate
  const period = spanKnown && !oneDay
    ? `${fmtDay(target.startDate)} — ${fmtDay(target.endDate)}`
    : fmtDay(spanKnown ? target.startDate : target?.date)

  return (
    <FormDialog
      icon={Undo2} tone='sand' title={LEAVE_COPY.undoExcuseTitle}
      subtitle={`${target?.name ?? '—'} · ${period}`}
      onClose={onClose} busy={submitting} width={460}
      footer={(
        <>
          <Button variant='solidDanger' onClick={submit} disabled={submitting || !canSubmit}>
            {submitting ? <Loader2 size={15} className='animate-spin' /> : <Undo2 size={15} />}
            {LEAVE_COPY.undoExcuse}
          </Button>
          <Button variant='ghost' onClick={onClose} disabled={submitting}>إلغاء</Button>
        </>
      )}
    >
      <div className='sn-stack'>
          {/* The excuse being retracted, in the `excused` colour it is leaving. */}
          <div className='sn-excusecard' style={{ '--tone': EXCUSED_META.color, background: EXCUSED_META.bg }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: EXCUSED_META.color }}>
                {target?.leaveTypeName ?? LEAVE_COPY.excusedStatus}
              </span>
              <DeductsBalanceBadge deducts={deducts} compact short />
            </div>
            {target?.reason && (
              <span style={{ fontSize: 12, color: 'var(--c-text-2)', lineHeight: 1.6 }}>
                {target.reason}
              </span>
            )}
            <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>
              سجّلها: {target?.recordedBy ?? 'الموارد البشرية'}
            </span>
          </div>

          {/* All three consequences — and the refund only when it is true. */}
          <Warning icon={AlertTriangle}>
            {LEAVE_COPY.undoExcuseWarning}
            {refunds ? ` ${LEAVE_COPY.undoExcuseRefunds}` : ''}
            {!oneDay ? ` ${LEAVE_COPY.undoExcuseWholeSpan}` : ''}
          </Warning>
          <Warning icon={ShieldPlus} tone='info'>
            {LEAVE_COPY.undoExcuseRefile}
          </Warning>

          {/* Optional — see the header comment. */}
          <div>
            <label className='sn-countlabel'>
              {LEAVE_COPY.undoExcuseReason}
              <span className='num'>{reason.length}/{REASON_MAX}</span>
            </label>
            <textarea
              value={reason} maxLength={REASON_MAX} rows={3}
              onChange={e => { setReason(e.target.value); setReasonError('') }}
              placeholder={LEAVE_COPY.undoExcuseReasonPlaceholder}
              className={`sn-input ${reasonError ? 'is-error' : ''}`}
            />
            {reasonError
              ? <div className='sn-field-error'>{reasonError}</div>
              : <div className='sn-field-hint'>{LEAVE_COPY.undoExcuseReasonHint}</div>}
          </div>

          {error && <div className='sn-note is-error' role='alert'><AlertTriangle size={14} /><span>{error}</span></div>}
      </div>
    </FormDialog>
  )
}
