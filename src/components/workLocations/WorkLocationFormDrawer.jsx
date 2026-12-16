// Create / edit one work location, with the map to place it.

import { Suspense, lazy, useState } from 'react'
import { LocateFixed, Loader2, Info } from 'lucide-react'
import Button from '../ui/Button'
import { Drawer, ErrorBar } from '../ui/SideDrawer'
import { inputStyle, formError } from '../ui/sideDrawerForm'
import { useToast } from '../ui/Toast'
import {
  ACCURACY_LIMITS, RADIUS_LIMITS, emptyLocationForm, locationFormToPayload, locationToForm,
  roundCoord, toleranceHint, validateLocationForm,
} from '../../utils/workLocationForm'
import { createWorkLocation, updateWorkLocation } from './api'

const LocationMap = lazy(() => import('./LocationMap'))

function FieldWrap({ label, required, error, hint, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--c-text)', marginBottom: 7 }}>
        {label}
        {required && <span style={{ color: 'var(--c-rejected)', marginInlineStart: 3 }}>*</span>}
      </label>
      {children}
      {error && <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c-rejected)', marginTop: 5 }}>{error}</div>}
      {!error && hint && <div style={{ fontSize: 12, color: 'var(--c-text-3)', marginTop: 5, lineHeight: 1.6 }}>{hint}</div>}
    </div>
  )
}

const errStyle = err => (err ? { ...inputStyle, borderColor: 'var(--c-rejected)' } : inputStyle)

export default function WorkLocationFormDrawer({ location, onClose, onSaved }) {
  const toast = useToast()
  const editing = Boolean(location)
  const [form, setForm] = useState(() => (editing ? locationToForm(location) : emptyLocationForm()))
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)
  const [locating, setLocating] = useState(false)

  const set = (field, value) => {
    setForm(f => ({ ...f, [field]: value }))
    setErrors(e => ({ ...e, [field]: undefined }))
  }

  const pick = (lat, lng) => {
    setForm(f => ({ ...f, latitude: String(roundCoord(lat)), longitude: String(roundCoord(lng)) }))
    setErrors(e => ({ ...e, latitude: undefined, longitude: undefined }))
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setServerError('المتصفح لا يدعم تحديد الموقع.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false)
        pick(pos.coords.latitude, pos.coords.longitude)
        toast?.info?.(`تم تحديد موقعك بدقة تقارب ${Math.round(pos.coords.accuracy)} متر. تحقّق من النقطة على الخريطة قبل الحفظ.`)
      },
      () => {
        setLocating(false)
        setServerError('تعذّر تحديد موقعك. اسمح للمتصفح بالوصول إلى الموقع أو اختر النقطة من الخريطة.')
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  async function submit() {
    const found = validateLocationForm(form)
    setErrors(found)
    setServerError('')
    if (Object.keys(found).length) return

    setSaving(true)
    try {
      const body = locationFormToPayload(form)
      const res = editing ? await updateWorkLocation(location.id, body) : await createWorkLocation(body)
      toast?.success?.(res.message ?? 'تم الحفظ.')
      onSaved(res.work_location)
    } catch (e) {
      const fieldErrors = e?.response?.data?.errors
      if (fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [k, v[0]])))
      }
      setServerError(formError(e))
    } finally {
      setSaving(false)
    }
  }

  const lat = form.latitude === '' ? NaN : Number(form.latitude)
  const lng = form.longitude === '' ? NaN : Number(form.longitude)
  const hint = toleranceHint(form)

  return (
    <Drawer
      eyebrow="أماكن العمل"
      title={editing ? `تعديل «${location.name}»` : 'مكان عمل جديد'}
      subtitle="انقر على الخريطة لتحديد موقع المكان. الدائرة هي نطاق الحضور المسموح."
      onClose={onClose}
      footer={(
        <>
          <ErrorBar error={serverError} />
          <div style={{ display: 'flex', gap: 10, padding: '14px 24px', justifyContent: 'flex-start' }}>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {editing ? 'حفظ التعديلات' : 'إنشاء مكان العمل'}
            </Button>
            <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
          </div>
        </>
      )}
    >
      <FieldWrap label="اسم مكان العمل" required error={errors.name}>
        <input value={form.name} onChange={e => set('name', e.target.value)} style={errStyle(errors.name)} maxLength={150} />
      </FieldWrap>

      <FieldWrap label="الرمز" required error={errors.code} hint="رمز فريد بالأحرف اللاتينية، مثل ALEPPO.">
        <input value={form.code} onChange={e => set('code', e.target.value.toUpperCase())} style={{ ...errStyle(errors.code), direction: 'ltr', textAlign: 'right' }} maxLength={32} />
      </FieldWrap>

      <FieldWrap label="العنوان" error={errors.address}>
        <input value={form.address} onChange={e => set('address', e.target.value)} style={errStyle(errors.address)} maxLength={255} />
      </FieldWrap>

      <div style={{ marginBottom: 10 }}>
        <Suspense fallback={<div style={{ height: 280, borderRadius: 6, background: 'var(--c-surface-2)' }} />}>
          <LocationMap latitude={lat} longitude={lng} radius={Number(form.radius_m)} picking onPick={pick} />
        </Suspense>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
        <Button variant="ghost" onClick={useMyLocation} disabled={locating} style={{ height: 32, fontSize: 12 }}>
          {locating ? <Loader2 size={13} className="animate-spin" /> : <LocateFixed size={13} />}
          استخدام موقعي الحالي
        </Button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <FieldWrap label="خط العرض" error={errors.latitude}>
          <input value={form.latitude} onChange={e => set('latitude', e.target.value)} inputMode="decimal" style={{ ...errStyle(errors.latitude), direction: 'ltr' }} placeholder="36.2021047" />
        </FieldWrap>
        <FieldWrap label="خط الطول" error={errors.longitude}>
          <input value={form.longitude} onChange={e => set('longitude', e.target.value)} inputMode="decimal" style={{ ...errStyle(errors.longitude), direction: 'ltr' }} placeholder="37.1342603" />
        </FieldWrap>
      </div>
      {form.latitude === '' && form.longitude === '' && (
        <p style={{ margin: '-4px 0 14px', fontSize: 12, color: 'var(--c-pending, #9a6700)', lineHeight: 1.6 }}>
          بلا إحداثيات يبقى المكان «غير مكتمل الإعداد»، ولا يمكن تفعيل التحقق الجغرافي الإلزامي قبل إكماله.
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <FieldWrap
          label="نطاق الحضور المسموح (متر)" required error={errors.radius_m}
          hint={`المسافة القصوى من المكان لقبول الحضور. الافتراضي 100 (من ${RADIUS_LIMITS.min} إلى ${RADIUS_LIMITS.max}).`}
        >
          <input value={form.radius_m} onChange={e => set('radius_m', e.target.value)} inputMode="numeric" style={{ ...errStyle(errors.radius_m), direction: 'ltr' }} />
        </FieldWrap>
        <FieldWrap
          label="الحد الأقصى المقبول لدقة الموقع (متر)" required error={errors.max_accuracy_m}
          hint={`أسوأ دقة GPS تُقبل للتحقق. الافتراضي 100 (من ${ACCURACY_LIMITS.min} إلى ${ACCURACY_LIMITS.max}).`}
        >
          <input value={form.max_accuracy_m} onChange={e => set('max_accuracy_m', e.target.value)} inputMode="numeric" style={{ ...errStyle(errors.max_accuracy_m), direction: 'ltr' }} />
        </FieldWrap>
      </div>
      {hint && (
        <div style={{ display: 'flex', gap: 8, padding: '10px 12px', borderRadius: 4, background: 'var(--c-surface)', border: '1px solid var(--c-border)', fontSize: 12, color: 'var(--c-text-2)', lineHeight: 1.7, marginBottom: 14 }}>
          <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
          {hint}
        </div>
      )}

      <FieldWrap label="ملاحظات" error={errors.notes}>
        <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} style={{ ...inputStyle, height: 'auto', padding: 10, resize: 'vertical' }} maxLength={2000} />
      </FieldWrap>
    </Drawer>
  )
}
