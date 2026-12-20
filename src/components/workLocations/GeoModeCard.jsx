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
    <section className="sn-card is-pad sn-geomode" aria-label="وضع التحقق الجغرافي للحضور">
      <div className="sn-cardhead">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className="sn-tile sn-tone-sage" aria-hidden="true"><Radar size={17} /></span>
          <div style={{ minWidth: 0 }}>
            <h2>وضع التحقق الجغرافي للحضور</h2>
            {settings && <p>أقصى عمر لقراءة الموقع: <span className="num">{settings.max_fix_age_s}</span> ثانية</p>}
          </div>
        </div>
      </div>

      {error && <div className="sn-note is-error" role="alert"><AlertTriangle size={14} /><span>{error}</span></div>}
      {!settings && !error && (
        <div className="sn-geomode-grid">
          {[0, 1, 2].map(i => <span key={i} className="sn-skel" style={{ height: 118 }} />)}
        </div>
      )}

      {settings && (
        <div className="sn-geomode-grid">
          {settings.modes.map(m => {
            const on = m.value === settings.mode
            return (
              <div key={m.value} className={`sn-geomode-opt${on ? ' is-on' : ''}${m.available ? '' : ' is-unavailable'}`}>
                <b>{m.label}</b>
                <p>{DESCRIPTIONS[m.value]}</p>
                {on ? (
                  <span className="sn-pill sn-tone-sage">الوضع الحالي</span>
                ) : (
                  <Button variant="ghost" size="sm" disabled={!m.available || saving !== null} onClick={() => choose(m.value)}>
                    {saving === m.value && <Loader2 size={13} className="animate-spin" />}
                    تفعيل
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {settings?.enforcement_blockers?.length > 0 && (
        <div className="sn-note is-warn" style={{ marginTop: 12, marginBottom: 0 }}>
          <AlertTriangle size={14} />
          <span>
            قبل الوضع الإلزامي يجب إكمال إعداد: {settings.enforcement_blockers.map(b => `${b.name} (${b.users_count} موظفاً)`).join('، ')}.
          </span>
        </div>
      )}
    </section>
  )
}
