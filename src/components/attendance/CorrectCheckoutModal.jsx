// The one dialog behind every missing-checkout correction, shared by the daily
// report and the per-employee day grid.
//
// A day the employee never closed is worth zero work hours until someone says
// when they actually left, so the fix has to be reachable from wherever HR
// notices it — the daily board on the day, or the monthly drill-down weeks
// later. Both open this.

import { useState, useEffect } from 'react'
import { AlertTriangle, ShieldCheck, Loader2 } from 'lucide-react'
import Button from '../ui/Button'
import FormDialog, { DialogField } from '../ui/FormDialog'
import api from '../../services/api'
import { useToast } from '../ui/Toast'
import { parseApiDate, formatTime } from '../../utils/attendanceCapture'

// datetime-local ("YYYY-MM-DDTHH:mm[:ss]") → backend "YYYY-MM-DD HH:mm:ss"
function toBackendDatetime(local) {
  if (!local) return null
  const [d, t = ''] = local.split('T')
  const time = t.length === 5 ? `${t}:00` : t
  return `${d} ${time}`
}

// The check-in timestamp as the input's `min`, sliced straight out of the API
// string rather than reformatted — the value is already in the attendance
// timezone, and re-deriving it through the viewer's would shift the bound.
function minAttribute(checkInTime) {
  if (!checkInTime) return undefined
  const s = String(checkInTime)
  return `${s.slice(0, 10)}T${s.slice(11, 16)}`
}

/**
 * @param {object} target { recordId, name, checkInTime, date }
 *                        `recordId` is the orphan check-in row, `date` the day
 *                        being corrected (defaults the picker to 17:00 on it).
 * @param {Function} onDone called after a success — and after a 403, where the
 *                        row that opened this may simply be stale — so the
 *                        caller refetches rather than patching a row.
 */
export default function CorrectCheckoutModal({ target, onClose, onDone }) {
  const toast = useToast()
  const recordId = target?.recordId ?? null
  const checkInDate = parseApiDate(target?.checkInTime)
  const day = target?.date ?? String(target?.checkInTime ?? '').slice(0, 10)

  // Default to the checkout-reminder time (17:00) on the day being corrected.
  const [datetime, setDatetime] = useState(day ? `${day}T17:00` : '')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  // Mirror the backend rule (وقت الانصراف يجب أن يكون بعد وقت الحضور) client-side so
  // we can disable the submit and warn live before the request is ever sent.
  const chosen = datetime ? new Date(datetime) : null
  const timeInvalid = !chosen || Number.isNaN(chosen.getTime()) || (checkInDate && chosen <= checkInDate)
  const liveError = datetime && checkInDate && chosen && chosen <= checkInDate
    ? 'وقت الانصراف يجب أن يكون بعد وقت الحضور'
    : ''

  const submit = async () => {
    setError('')
    if (!datetime) { setError('يرجى تحديد وقت الخروج'); return }
    if (timeInvalid) { setError('وقت الانصراف يجب أن يكون بعد وقت الحضور'); return }
    if (!recordId) { setError('تعذّر تحديد سجل الدخول المراد تصحيحه'); return }
    setSubmitting(true)
    try {
      const body = { checked_out_at: toBackendDatetime(datetime) }
      if (note.trim()) body.note = note.trim()
      await api.patch(`/attendance/records/${recordId}/checkout`, body)
      toast.success('تم تسجيل الخروج وتصحيح السجل')
      onDone()
      onClose()
    } catch (err) {
      const data = err.response?.data

      // 403 covers both "you may not touch this record" and "this record does
      // not exist": the route pins its missing-model handler to the same 403 as
      // the authorization middleware, so the two are indistinguishable by
      // design and neither may be reported as a missing record. The row that
      // opened this dialog may simply be stale, so the view is pulled again.
      if (err.response?.status === 403) {
        setError('ليس لديك صلاحية لتصحيح هذا السجل، أو لم يعد السجل متاحاً. تم تحديث التقرير.')
        onDone()
      } else {
        // 422 keeps carrying the field validation and the business rules
        // (wrong record type, nothing to correct, checkout before check-in).
        setError(data?.errors
          ? Object.values(data.errors).flat().join('، ')
          : (data?.message ?? 'تعذّر تصحيح السجل، حاول مرة أخرى'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const disabled = submitting || timeInvalid || !recordId

  return (
    <FormDialog
      icon={ShieldCheck} title="تصحيح الخروج المنسي"
      subtitle={`${target?.name ?? '—'} — دخول ${formatTime(target?.checkInTime) || '—'}`}
      onClose={onClose} busy={submitting} width={440}
      footer={(
        <>
          <Button onClick={submit} disabled={disabled}>
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
            تأكيد التصحيح
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>إلغاء</Button>
        </>
      )}
    >
      <div className="sn-note is-warn" style={{ marginBottom: 15 }}>
        <AlertTriangle size={14} />
        <span>
          لم يُسجِّل الموظف خروجه وأُغلق اليوم تلقائياً. حدّد وقت الخروج الفعلي ليُحتسب وقت العمل،
          وسيُسجَّل اسمك ووقت التصحيح في سجل المراجعة.
        </span>
      </div>

      <DialogField label="وقت الخروج الفعلي" error={liveError}>
        <input
          type="datetime-local" value={datetime} min={minAttribute(target?.checkInTime)}
          onChange={e => setDatetime(e.target.value)}
          className={`sn-input ${liveError ? 'is-error' : ''}`}
        />
      </DialogField>

      <DialogField label="ملاحظة (اختياري)" style={{ marginBottom: error ? 15 : 0 }}>
        <textarea
          value={note} onChange={e => setNote(e.target.value)} rows={2}
          placeholder="سبب التصحيح أو مرجعه..." className="sn-input"
        />
      </DialogField>

      {error && <div className="sn-note is-error" role="alert"><AlertTriangle size={14} /><span>{error}</span></div>}
    </FormDialog>
  )
}
