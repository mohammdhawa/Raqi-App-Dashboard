// The geographic attendance switch (admins only): disabled → monitoring →
// enforced. The server refuses enforced (`available: false`) while a location
// that has employees lacks a point, a radius or a tolerance, and lists them.

import { useCallback, useEffect, useState } from 'react'
import { Radar, Loader2, AlertTriangle } from 'lucide-react'
import Button from '../ui/Button'
import { useToast } from '../ui/Toast'
import { formError } from '../ui/sideDrawerForm'
import api from '../../services/api'

const DESCRIPTIONS = {
  disabled: 'الحضور يعمل كما هو اليوم، دون أي تحقق من الموقع.',
  monitoring: 'يُحسب موقع كل محاولة ويُسجَّل للموارد البشرية، ولا يُرفض أحد بسببه. يتطلب الحضور اتصالاً بالإنترنت.',
  enforced: 'لا يُسجَّل الحضور خارج نطاق مكان العمل أو دون موقع موثوق، ويمكن للموظف إرسال تبرير تراجعه الموارد البشرية. الإصدارات القديمة من التطبيق تتوقف عن التسجيل.',
}

export default function GeoModeCard() {
  const toast = useToast()
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(null)

  const load = useCallback(() => {
    api.get('/admin/attendance/settings')
      .then(res => { setSettings(res.data.settings); setError('') })
      .catch(e => setError(formError(e)))
  }, [])

  useEffect(() => { load() }, [load])

  async function choose(mode) {
    if (!settings || mode === settings.mode) return
    const label = settings.modes.find(m => m.value === mode)?.label
    const warning = mode === 'enforced'
      ? '\n\nسيُرفض كل تسجيل خارج النطاق أو دون موقع موثوق، ولن يتمكن من يستخدم إصداراً قديماً من التطبيق من التسجيل حتى يحدّثه. تأكد من رفع الحد الأدنى لإصدار التطبيق أولاً.'
      : ''
    if (!window.confirm(`تغيير وضع التحقق الجغرافي إلى «${label}»؟ ينطبق فوراً على جميع الموظفين.${warning}`)) return
    setSaving(mode)
    try {
      const res = await api.put('/admin/attendance/settings', { mode })
      setSettings(res.data.settings)
      toast.success(res.data.message)
    } catch (e) {
      toast.error(formError(e))
    } finally {
      setSaving(null)
    }
  }

  return (
    <div style={{ background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, padding: '16px 20px', marginBottom: 16, boxShadow: 'var(--sh-card)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Radar size={16} style={{ color: 'var(--c-primary)' }} />
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>وضع التحقق الجغرافي للحضور</h2>
        {settings && (
          <span style={{ marginInlineStart: 'auto', fontSize: 12, color: 'var(--c-text-3)' }}>
            أقصى عمر لقراءة الموقع: {settings.max_fix_age_s} ثانية
          </span>
        )}
      </div>

      {error && <div style={{ fontSize: 12.5, color: 'var(--c-rejected)' }}>{error}</div>}
      {!settings && !error && <div style={{ fontSize: 12.5, color: 'var(--c-text-3)' }}>جارٍ التحميل…</div>}

      {settings && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
          {settings.modes.map(m => {
            const on = m.value === settings.mode
            return (
              <div key={m.value} style={{
                border: on ? '2px solid var(--c-primary)' : '1px solid var(--c-border)', borderRadius: 6,
                padding: on ? 11 : 12, background: on ? 'var(--c-primary-light)' : 'var(--c-card)', opacity: m.available ? 1 : 0.65,
              }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--c-text)', marginBottom: 4 }}>{m.label}</div>
                <div style={{ fontSize: 12, color: 'var(--c-text-2)', lineHeight: 1.6, minHeight: 58 }}>{DESCRIPTIONS[m.value]}</div>
                <div style={{ marginTop: 8 }}>
                  {on ? (
                    <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--c-primary)' }}>الوضع الحالي</span>
                  ) : (
                    <Button variant="ghost" disabled={!m.available || saving !== null} onClick={() => choose(m.value)} style={{ height: 32, fontSize: 12 }}>
                      {saving === m.value && <Loader2 size={13} className="animate-spin" />}
                      تفعيل
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {settings?.enforcement_blockers?.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, fontSize: 12.5, color: 'var(--c-pending)', lineHeight: 1.7 }}>
          <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 3 }} />
          <span>
            قبل الوضع الإلزامي يجب إكمال إعداد: {settings.enforcement_blockers.map(b => `${b.name} (${b.users_count} موظفاً)`).join('، ')}.
          </span>
        </div>
      )}
    </div>
  )
}
