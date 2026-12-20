// Admin-only reassignment of ONE pending approval step
// (PATCH /attendance/leave-requests/{id}/reassign).
//
// This is not an override. It cannot approve or reject anything — there is no
// `status` in the body and the review gate still refuses admins. All it does is
// change who decides a step, which is what unblocks a request whose assigned
// approver has been offboarded.

import { useState, useEffect } from 'react'
import { UserCog, Loader2, Check, AlertTriangle } from 'lucide-react'
import Button from '../ui/Button'
import FormDialog, { DialogField } from '../ui/FormDialog'
import api from '../../services/api'
import {
  LEAVE_COPY, leaveApiMessage, getApprovalChain, getCurrentApproverId, getLeaveUser,
} from '../../utils/leave'
import LeaveManagerSelect from './LeaveManagerSelect'

const MIN_REASON = 3
const MAX_REASON = 500

const Field = DialogField

/** `onDone()` fires after a 200 so the caller can refresh the list. */
export default function ReassignApproverModal({ item, onClose, onDone }) {
  const chain = getApprovalChain(item)
  // Only a pending step can move — an approved or rejected one is a decision
  // already made, and `skipped` belongs to a request that is already closed.
  const pendingSteps = chain.filter(step => step.status === 'pending')
  const currentId = getCurrentApproverId(item)
  const requesterId = item?.user_id ?? getLeaveUser(item)?.id ?? null

  const [order, setOrder] = useState(pendingSteps[0]?.order ?? null)
  const [userId, setUserId] = useState(null)
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  // The replacement may not be the requester, and may not already hold another
  // step on the same request — including the one being replaced.
  const excludeIds = [requesterId, ...chain.map(step => step.userId)]

  const validate = () => {
    const next = {}
    if (order == null) next.order = LEAVE_COPY.reassignNoSteps
    if (userId == null) next.userId = 'اختر المعتمد الجديد.'
    const trimmed = reason.trim()
    if (trimmed.length < MIN_REASON) next.reason = `السبب مطلوب (${MIN_REASON} أحرف على الأقل).`
    else if (trimmed.length > MAX_REASON) next.reason = `السبب يجب ألا يتجاوز ${MAX_REASON} حرفاً.`
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = async () => {
    setFormError('')
    if (!validate()) return
    setSubmitting(true)
    try {
      await api.patch(`/attendance/leave-requests/${item.id}/reassign`, {
        approval_order: order,
        user_id: userId,
        reason: reason.trim(),
      })
      onDone()
    } catch (err) {
      setFormError(leaveApiMessage(err, 'تعذّر إعادة إسناد خطوة الاعتماد، حاول مرة أخرى'))
      const fieldErrors = err?.response?.data?.errors ?? {}
      const first = key => {
        const value = fieldErrors[key]
        return Array.isArray(value) ? value[0] : value
      }
      if (fieldErrors.approval_order) setErrors(x => ({ ...x, order: first('approval_order') }))
      if (fieldErrors.user_id) setErrors(x => ({ ...x, userId: first('user_id') }))
      if (fieldErrors.reason) setErrors(x => ({ ...x, reason: first('reason') }))
      setSubmitting(false)
    }
  }

  return (
    <FormDialog
      icon={UserCog} title={LEAVE_COPY.reassignTitle} subtitle={LEAVE_COPY.reassignHint}
      onClose={onClose} busy={submitting} width={480}
      footer={(
        <>
          {pendingSteps.length > 0 && (
            <Button onClick={submit} disabled={submitting}>
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {submitting ? 'جارٍ الحفظ…' : LEAVE_COPY.reassign}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={submitting}>إلغاء</Button>
        </>
      )}
    >
          {formError && (
            <div className="sn-note is-error" role="alert" style={{ marginBottom: 15 }}>
              <AlertTriangle size={14} /><span>{formError}</span>
            </div>
          )}

          {pendingSteps.length === 0 ? (
            <div className="sn-note is-info"><AlertTriangle size={14} /><span>{LEAVE_COPY.reassignNoSteps}</span></div>
          ) : (
            <>
              <Field label={LEAVE_COPY.reassignStep} required error={errors.order}>
                <div className="sn-choicelist">
                  {pendingSteps.map(step => {
                    const active = step.order === order
                    const isCurrent = currentId != null && String(step.userId) === String(currentId)
                    return (
                      <button
                        key={step.order} type="button"
                        onClick={() => { setOrder(step.order); setErrors(x => ({ ...x, order: undefined })) }}
                        className="sn-choice" aria-pressed={active}
                      >
                        <i className="num">{step.order}</i>
                        <b>{step.name ?? `#${step.userId}`}</b>
                        {isCurrent && <span className="sn-pill sn-tone-sand">{LEAVE_COPY.currentApprover}</span>}
                      </button>
                    )
                  })}
                </div>
              </Field>

              <Field
                label={LEAVE_COPY.reassignTo} required error={errors.userId}
                hint="مدير أو رئيس نشِط، ليس مقدّم الطلب ولا معتمداً آخر على السلسلة نفسها."
              >
                <LeaveManagerSelect
                  value={userId} error={errors.userId} excludeIds={excludeIds}
                  placeholder="اختر المعتمد الجديد…"
                  onChange={id => { setUserId(id); setErrors(x => ({ ...x, userId: undefined })) }}
                />
              </Field>

              <Field
                label={LEAVE_COPY.reassignReason} required error={errors.reason}
                hint={LEAVE_COPY.reassignReasonHint}
              >
                <textarea
                  value={reason} rows={3} maxLength={MAX_REASON}
                  onChange={e => { setReason(e.target.value); setErrors(x => ({ ...x, reason: undefined })) }}
                  placeholder="سبب نقل الخطوة إلى معتمد آخر…"
                  className={`sn-input ${errors.reason ? 'is-error' : ''}`}
                />
              </Field>
            </>
          )}
    </FormDialog>
  )
}
