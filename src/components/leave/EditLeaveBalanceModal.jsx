import { useEffect, useState } from 'react'
import { Check, Info, Loader2, Wallet } from 'lucide-react'
import Button from '../ui/Button'
import FormDialog, { DialogField } from '../ui/FormDialog'
import api from '../../services/api'
import { useToast } from '../ui/Toast'
import { LEAVE_COPY } from '../../utils/leave'

export default function EditLeaveBalanceModal({ row, defaultDays, selectedYear, onClose, onSaved }) {
  const toast = useToast()
  const adjustment = Number(row.adjustment_days ?? 0)
  const effective = Number(row.allocated_days ?? defaultDays ?? 0)
  const [allocatedDays, setAllocatedDays] = useState(row.is_custom ? Math.max(0, effective - adjustment) : Number(defaultDays ?? effective))
  const [adjustmentDays, setAdjustmentDays] = useState(adjustment)
  const [note, setNote] = useState(row.note ?? '')
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  const validate = () => {
    const next = {}
    if (allocatedDays === '' || !Number.isInteger(Number(allocatedDays)) || Number(allocatedDays) < 0 || Number(allocatedDays) > 365) next.allocated_days = 'الرصيد السنوي يجب أن يكون عدداً صحيحاً بين ٠ و٣٦٥.'
    if (adjustmentDays !== '' && (!Number.isInteger(Number(adjustmentDays)) || Number(adjustmentDays) < -365 || Number(adjustmentDays) > 365)) next.adjustment_days = 'التسوية يجب أن تكون عدداً صحيحاً بين −٣٦٥ و٣٦٥.'
    if (note.length > 255) next.note = 'الملاحظة يجب ألا تتجاوز ٢٥٥ محرفاً.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = async () => {
    if (!validate()) return
    setSubmitting(true)
    try {
      const response = await api.put(`/attendance/users/${row.user.id}/leave-balance`, {
        allocated_days: Number(allocatedDays), year: Number(selectedYear),
        adjustment_days: Number(adjustmentDays || 0), note: note.trim() || null,
      })
      toast.success('تم تحديث الرصيد.')
      onSaved(response.data?.balance ?? {})
      onClose()
    } catch (error) {
      const status = error?.response?.status
      const data = error?.response?.data ?? {}
      if (status === 403) {
        toast.error('لا تملك صلاحية تعديل رصيد هذا الموظف.')
      } else if (status === 422 && data.message === 'Allocation is lower than the days already approved for this year.') {
        const used = Number(data.used_days ?? row.used_days ?? 0).toLocaleString('ar-EG')
        setErrors(value => ({ ...value, allocated_days: `لا يمكن أن يكون الرصيد أقل من الأيام المعتمدة بالفعل هذا العام (${used} أيام).` }))
      } else if (status === 422 && data.errors) {
        setErrors(Object.fromEntries(Object.entries(data.errors).map(([key, value]) => [key, Array.isArray(value) ? value.join('، ') : String(value)])))
      } else {
        toast.error(data.message ?? 'تعذّر تحديث الرصيد، حاول مرة أخرى.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const clear = key => setErrors(value => ({ ...value, [key]: undefined }))

  return (
    <FormDialog
      icon={Wallet} title={`تعديل رصيد الإجازات — ${row.user.name}`}
      subtitle={(
        <>
          السنة {selectedYear} · مستخدم {row.used_days} يوم · متبقي {row.remaining_days} يوم
          {/* Approved days under a non-deducting type — never part of
              used_days, so they are named apart from it. */}
          {Number(row.non_deducting_days ?? 0) > 0 && (
            <span title={LEAVE_COPY.nonDeductingDaysHint}> · {LEAVE_COPY.nonDeductingDays} {row.non_deducting_days} يوم</span>
          )}
        </>
      )}
      onClose={onClose} busy={submitting} width={540}
      footer={(
        <>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 size={14} className='animate-spin' /> : <Check size={14} />} حفظ التعديل
          </Button>
          <Button variant='ghost' onClick={onClose} disabled={submitting}>إلغاء</Button>
        </>
      )}
    >
      {!row.is_custom && (
        <div className='sn-note is-info' style={{ marginBottom: 15 }}><Info size={14} /><span>هذا الموظف يستخدم الرصيد الافتراضي حالياً.</span></div>
      )}
      <div className='sn-fieldpair'>
        <DialogField label='الرصيد السنوي' required error={errors.allocated_days}>
          <input type='number' min='0' max='365' step='1' value={allocatedDays} className={`sn-input ${errors.allocated_days ? 'is-error' : ''}`}
            onChange={event => { setAllocatedDays(event.target.value); clear('allocated_days') }} />
        </DialogField>
        <DialogField label='تسوية (ترحيل/خصم)' error={errors.adjustment_days} hint='رصيد مرحّل من العام السابق (+) أو خصم (−)'>
          <input type='number' min='-365' max='365' step='1' value={adjustmentDays} className={`sn-input ${errors.adjustment_days ? 'is-error' : ''}`}
            onChange={event => { setAdjustmentDays(event.target.value); clear('adjustment_days') }} />
        </DialogField>
      </div>
      <DialogField label='ملاحظة' error={errors.note} hint={`${note.length} / ٢٥٥`} style={{ marginBottom: 0 }}>
        <textarea value={note} maxLength={255} rows={3} className={`sn-input ${errors.note ? 'is-error' : ''}`}
          onChange={event => { setNote(event.target.value); clear('note') }} />
      </DialogField>
    </FormDialog>
  )
}
