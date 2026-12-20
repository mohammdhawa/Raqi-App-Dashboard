import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Mail, Eye, EyeOff, AlertCircle, Timer, LogIn } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { readRemember } from '../services/authStorage'
import ArchDrawing from '../components/ui/ArchDrawing'

/** mm:ss for the lockout countdown. */
function formatCountdown(seconds) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function LoginPage() {
  const { login, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(() => readRemember())
  const [showPw, setShowPw]     = useState(false)
  const [error, setError]       = useState('')
  const [submitting, setSubmitting] = useState(false)
  // Seconds left on a login-throttle lockout (429 `retry_after`). While this
  // is above zero the endpoint refuses the request before the credentials are
  // ever checked, so submitting is pointless — the form stays disabled.
  const [lockout, setLockout]   = useState(0)

  const requestedPath = location.state?.from?.pathname
  const locked = lockout > 0

  useEffect(() => {
    if (!locked) return
    const id = setInterval(() => setLockout(s => (s <= 1 ? 0 : s - 1)), 1000)
    return () => clearInterval(id)
  }, [locked])

  async function handleSubmit(e) {
    e.preventDefault()
    if (locked) return
    if (!email || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور')
      return
    }
    setError('')
    setSubmitting(true)
    const result = await login(email, password, { remember })
    setSubmitting(false)
    if (result.ok) {
      setLockout(0)
      const defaultPath = result.user?.role === 'employee' && result.user?.attendance_check
        ? '/attendance'
        : '/dashboard'
      navigate(requestedPath || defaultPath, { replace: true })
    } else {
      if (result.code === 'too_many_attempts') setLockout(result.retryAfter ?? 60)
      setError(result.message)
    }
  }

  const busy = submitting || loading
  const fieldBox = {
    display: 'flex', alignItems: 'center', gap: 10, height: 51,
    background: 'var(--c-card)', border: `1px solid ${error ? 'var(--c-rejected-border)' : 'var(--c-border)'}`,
    borderRadius: 'var(--r-md)', padding: '0 14px',
    transition: 'border-color .15s',
  }
  const inputStyle = {
    flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent',
    fontFamily: 'var(--font-mono)', fontSize: 14,
    color: 'var(--c-text)', direction: 'ltr', textAlign: 'right',
  }
  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--c-text)', marginBottom: 6 }

  return (
    <div
      dir="rtl"
      className="grid grid-cols-1 lg:grid-cols-2 gap-8 p-5 sm:p-8"
      style={{ minHeight: '100vh', fontFamily: 'var(--font-sans)', background: 'var(--c-bg)' }}
    >
      {/* ── Form (first in DOM = right in RTL) ─────────────────────────── */}
      <div className="flex items-center justify-center py-6">
        <div style={{ width: '100%', maxWidth: 392 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src="/assets/sunaa-mark.png" alt="" className="sn-mark-light" style={{ width: 50, height: 50, objectFit: 'contain' }} />
            <img src="/assets/sunaa-mark-on-dark.png" alt="" className="sn-mark-dark" style={{ width: 50, height: 50, objectFit: 'contain' }} />
            <div>
              <b style={{ display: 'block', font: '700 19px/1.2 var(--font-mono)', letterSpacing: 3.4, color: 'var(--c-ink)' }}>SUNAA</b>
              <small style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>صُنع للإنشاءات</small>
            </div>
          </div>

          <h1 style={{ fontSize: 38, lineHeight: 1.45, fontWeight: 700, color: 'var(--c-ink)', margin: '44px 0 0' }}>
            تسجيل الدخول
          </h1>
          <p style={{ fontSize: 14, color: 'var(--c-text-3)', margin: '2px 0 0' }}>
            ادخل إلى لوحة الإدارة باستخدام حساب الشركة.
          </p>

          {error && (
            <div role="alert" style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: '12px 14px', borderRadius: 'var(--r-md)',
              background: 'var(--c-rejected-bg)', border: '1px solid var(--c-rejected-border)',
              marginTop: 22,
            }}>
              <AlertCircle size={16} style={{ color: 'var(--c-rejected)', flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 13, color: 'var(--c-rejected)', lineHeight: 1.6 }}>
                {error}
                {locked && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6,
                    fontWeight: 800, fontVariantNumeric: 'tabular-nums',
                  }}>
                    <Timer size={14} />
                    يمكنك المحاولة بعد {formatCountdown(lockout)}
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div style={{ margin: '22px 0' }}>
              <label htmlFor="login-email" style={labelStyle}>البريد الإلكتروني</label>
              <div style={fieldBox}>
                <input
                  id="login-email"
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={e => { setEmail(e.target.value); if (!locked) setError('') }}
                  autoComplete="email"
                  style={inputStyle}
                />
                <Mail size={17} strokeWidth={1.7} style={{ color: 'var(--c-text-2)', flexShrink: 0 }} />
              </div>
            </div>

            <div style={{ margin: '22px 0 16px' }}>
              <label htmlFor="login-password" style={labelStyle}>كلمة المرور</label>
              <div style={fieldBox}>
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={e => { setPassword(e.target.value); if (!locked) setError('') }}
                  autoComplete="current-password"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  style={{
                    background: 'none', border: 0, padding: 2, cursor: 'pointer',
                    color: 'var(--c-text-2)', display: 'flex', alignItems: 'center', flexShrink: 0,
                  }}
                >
                  {showPw ? <EyeOff size={17} strokeWidth={1.7} /> : <Eye size={17} strokeWidth={1.7} />}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 22 }}>
              <input
                id="remember"
                type="checkbox"
                checked={remember}
                onChange={e => setRemember(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: 'var(--c-primary)', cursor: 'pointer' }}
              />
              <label htmlFor="remember" style={{ fontSize: 13, color: 'var(--c-text-2)', cursor: 'pointer' }}>
                تذكرني على هذا الجهاز
              </label>
            </div>

            <button
              type="submit"
              disabled={busy || locked}
              style={{
                width: '100%', height: 49, borderRadius: 'var(--r-md)', border: 0,
                background: 'var(--c-primary)', opacity: (busy || locked) ? 0.75 : 1,
                color: 'var(--c-on-primary)', fontSize: 13.5, fontWeight: 700,
                fontFamily: 'var(--font-sans)',
                cursor: locked ? 'not-allowed' : busy ? 'wait' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
                transition: 'background .15s, opacity .15s',
              }}
              className="hover:!bg-[var(--c-primary-hover)]"
            >
              {locked ? (
                <>
                  <Timer size={16} />
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    المحاولة متاحة بعد {formatCountdown(lockout)}
                  </span>
                </>
              ) : submitting ? (
                <>
                  <span style={{
                    width: 16, height: 16, borderRadius: '50%',
                    border: '2.5px solid color-mix(in srgb, var(--c-on-primary) 30%, transparent)',
                    borderTopColor: 'var(--c-on-primary)',
                    display: 'inline-block',
                    animation: 'spin .7s linear infinite',
                  }} />
                  جارٍ تسجيل الدخول...
                </>
              ) : (
                <>
                  <LogIn size={16} strokeWidth={1.8} style={{ transform: 'scaleX(-1)' }} />
                  دخول إلى لوحة الإدارة
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* ── Brand panel (left in RTL, hidden on narrow screens) ────────── */}
      <div className="sn-hero hidden lg:block" style={{ borderRadius: 20, minHeight: 'calc(100vh - 64px)' }}>
        <div style={{ position: 'absolute', top: 85, insetInlineStart: 58, insetInlineEnd: 40 }}>
          <div className="sn-overline">صُنع للإنشاءات</div>
          <h2 style={{ fontSize: 38, lineHeight: 1.45, fontWeight: 700, margin: '4px 0 0', color: 'var(--c-hero-ink)' }}>
            مساحة إدارة الشركة
          </h2>
          <p style={{ fontSize: 17, color: '#c6ddcc', margin: '6px 0 0' }}>
            المستندات والموارد البشرية والهيكل التنظيمي
          </p>
        </div>
        <ArchDrawing style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: '65%' }} />
      </div>
    </div>
  )
}
