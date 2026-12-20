import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  LogIn, LogOut, MapPin, MapPinOff, RotateCw, History, Loader2, CalendarOff,
  AlertTriangle, Fingerprint, ShieldAlert, Camera, ServerCrash,
} from 'lucide-react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import SelfieCaptureModal from '../components/attendance/SelfieCaptureModal'
import Button from '../components/ui/Button'
import { Page, PageHeader, EmptyState } from '../components/ui/page'
import { MapArt } from '../components/ui/sunaa'
import { workedMinutes, formatClock } from '../utils/attendanceShift'
import {
  damascusToday, formatTime, readDayStatus, checkoutWaitMs, formatCountdown,
  getPosition, submitAttendance, readAttendanceError, watchGeoPermission,
  isBlockedByPermissionsPolicy, MIN_CHECKOUT_GAP_MINUTES, isSecureContextOk,
  readRejectionMessage,
} from '../utils/attendanceCapture'
import { getLeaveStart, getLeaveEnd, leaveTypeLabel, getLeaveType } from '../utils/leave'
import {
  LEGACY_CONTEXT, buildAttemptForm, classifyAttemptAnswer, needsFreshFix, newRequestId, readAttendanceContext,
} from '../utils/attendanceAttempt'

// Laravel paginators arrive under different wrapper keys depending on the
// resource; read the common ones and fall back to a flat array.
function pickRows(data, keys) {
  for (const k of keys) {
    const v = data?.[k]
    if (Array.isArray(v)) return v
    if (Array.isArray(v?.data)) return v.data
  }
  if (Array.isArray(data?.data)) return data.data
  if (Array.isArray(data)) return data
  return []
}

const TYPE_META = {
  check_in:  { label: 'تسجيل الحضور',  icon: LogIn,  tone: 'sage' },
  check_out: { label: 'تسجيل الانصراف', icon: LogOut, tone: 'sand' },
}

// ── Notice strip ────────────────────────────────────────────────────────────

function Notice({ icon: Icon, tone = 'warn', children }) {
  return (
    <div className={`sn-note is-${tone}`} style={{ marginBottom: 12 }}>
      <Icon size={15} />
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  )
}

// ── Location permission recovery ────────────────────────────────────────────

// Once an origin is blocked the browser never prompts again, and there is no
// API that can re-open the dialog — the only route back is the site-settings
// panel. Telling someone to "enable it in settings" is useless on a phone, so
// spell out the exact taps per browser family and detect which one they're on.
function detectBrowserFamily() {
  const ua = navigator.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // Every iOS browser is WebKit underneath, so the recovery path is Safari's
  // regardless of which one is installed.
  if (isIOS) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

const PERMISSION_STEPS = {
  android: [
    'اضغط على الأيقونة يسار عنوان الموقع في شريط المتصفح.',
    'اختر «الأذونات» أو «إعدادات الموقع».',
    'اضبط «الموقع الجغرافي» على «السماح».',
    'تأكد أيضاً من تفعيل خدمة الموقع (GPS) في إعدادات الهاتف، ومن السماح للمتصفح باستخدام الموقع.',
  ],
  ios: [
    'اضغط على أيقونة «ﺃﺍ» يسار شريط العنوان.',
    'اختر «إعدادات الموقع الإلكتروني».',
    'اضبط «الموقع الجغرافي» على «السماح».',
    'تأكد أيضاً من تفعيل خدمات الموقع للمتصفح من: الإعدادات ← الخصوصية ← خدمات الموقع.',
  ],
  desktop: [
    'اضغط على أيقونة القفل بجانب عنوان الموقع.',
    'اختر «إعدادات الموقع» أو «الأذونات».',
    'اضبط «الموقع الجغرافي» على «السماح».',
    'أعد تحميل الصفحة بعد التغيير.',
  ],
}

// Disabled by a `Permissions-Policy` response header. Nothing the employee can
// do — so this says so plainly and gives IT the exact header to change, rather
// than sending people into settings that will never help.
function ServerPolicyPanel({ features }) {
  return (
    <div className="sn-recover">
      <h3><ServerCrash size={16} /> {features.join(' و')} معطّل على مستوى الخادم</h3>
      <p>
        إعدادات المتصفح لن تحلّ هذه المشكلة — الخادم يرسل ترويسة
        {' '}<code>Permissions-Policy</code>{' '}
        تمنع استخدام الموقع والكاميرا في هذه الصفحة.
        <br />
        يرجى إبلاغ قسم تقنية المعلومات لتعديل الترويسة والسماح لنطاق الموقع نفسه.
      </p>
    </div>
  )
}

// Android refuses to show a permission dialog while another app draws over the
// screen (anti-tapjacking), reporting "This site can't ask for your permission".
// Tapping Cancel on it reaches us as an ordinary PERMISSION_DENIED, so there is
// no way to detect it — but it's common enough on employee phones that the
// recovery panel names it outright instead of leaving people stuck.
const PERMISSION_NOTES = {
  android: 'إذا ظهرت رسالة «This site can’t ask for your permission»، فالسبب تطبيق يرسم فوق الشاشة (فلتر إضاءة، مسجّل شاشة، أو فقاعات محادثة). أغلقه — أو عطّل «الظهور فوق التطبيقات الأخرى» له — ثم أعد المحاولة.',
}

function LocationBlockedPanel({ onRetry }) {
  const family = detectBrowserFamily()
  const steps = PERMISSION_STEPS[family]
  const note = PERMISSION_NOTES[family]
  return (
    <div className="sn-recover">
      <h3><MapPinOff size={16} /> إذن الموقع محظور لهذا الموقع</h3>
      <p>لهذا لم يظهر لك طلب السماح بالموقع. لتفعيله:</p>
      <ol>
        {steps.map((step, i) => <li key={i}>{step}</li>)}
      </ol>
      {note && <p className="sn-recover-note">{note}</p>}
      <Button variant="solidDanger" onClick={onRetry}>
        <RotateCw size={14} />
        تحققت من الإعداد — أعد المحاولة
      </Button>
    </div>
  )
}

// ── Today's record row ──────────────────────────────────────────────────────

function RecordRow({ record }) {
  const meta = TYPE_META[record.type]
  const rejected = Boolean(record.is_rejected)
  // A refused row is still shown — the employee needs to see the attempt they
  // made and why it didn't count — but it must never look like a record that
  // stands, so it loses the type's colour and gains a struck-through label.
  const Icon = rejected ? ShieldAlert : (meta?.icon ?? Fingerprint)
  const hours = record.work_hours_formatted ?? record.work_hours
  return (
    <li className={`sn-recrow ${rejected ? 'is-rejected' : ''}`}>
      <span className={`sn-tile sn-tone-${rejected ? 'rose' : meta?.tone ?? 'muted'}`} aria-hidden="true">
        <Icon size={16} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{meta?.label ?? record.type}</b>
        {rejected ? (
          <small className="is-error">{readRejectionMessage(record)}</small>
        ) : hours != null && record.type === 'check_out' && (
          <small>ساعات العمل: {hours}</small>
        )}
      </div>
      {record.latitude != null && record.longitude != null && (
        <a
          className="sn-iconbtn"
          href={`https://www.google.com/maps?q=${record.latitude},${record.longitude}`}
          target="_blank" rel="noopener noreferrer" title="عرض الموقع" aria-label="عرض الموقع على الخريطة"
        >
          <MapPin size={14} />
        </a>
      )}
      <time>{formatTime(record.recorded_at)}</time>
    </li>
  )
}

const DAY_PILLS = {
  check_in: { tone: 'sage', label: 'على رأس العمل' },
  check_out: { tone: 'muted', label: 'اكتمل الدوام' },
  none: { tone: 'sand', label: 'لم يبدأ الدوام' },
}

const todayLong = () => new Date().toLocaleDateString('ar-EG', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Damascus',
})

// ── Page ────────────────────────────────────────────────────────────────────

export default function MyAttendancePage() {
  const { user, canViewAttendance } = useAuth()
  const toast = useToast()

  const [dateKey] = useState(() => damascusToday())
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [leaveToday, setLeaveToday] = useState(null)

  // 'idle' | 'locating' — the capture modal owns the rest of the flow.
  const [phase, setPhase] = useState('idle')
  const [pending, setPending] = useState(null) // { type, position, requestId }
  // The server's attendance policy (geo mode, work location). An older API
  // without /attendance/context means the classic flow.
  const [context, setContext] = useState(LEGACY_CONTEXT)
  const [actionError, setActionError] = useState('')

  const [now, setNow] = useState(() => Date.now())

  // 'granted' | 'prompt' | 'denied' | 'unknown' — read without prompting, so a
  // blocked origin is surfaced before the employee taps and hits a silent
  // rejection. `retryKey` re-runs the probe after they say they fixed it,
  // covering browsers that don't fire the permission `change` event.
  const [geoPermission, setGeoPermission] = useState('unknown')
  const [retryKey, setRetryKey] = useState(0)
  // Set when getCurrentPosition itself reports PERMISSION_DENIED — the only
  // signal available on browsers that don't implement navigator.permissions.
  const [geoDeniedByError, setGeoDeniedByError] = useState(false)

  const reqRef = useRef(0)

  const status = readDayStatus(records)
  const nextType = status.nextType
  const waitMs = nextType === 'check_out' ? checkoutWaitMs(status.lastCheckIn, now) : 0

  const fetchToday = useCallback(async () => {
    const reqId = ++reqRef.current
    setLoading(true)
    setLoadError('')
    try {
      const res = await api.get('/attendance/my-records', { params: { date: dateKey } })
      if (reqId !== reqRef.current) return
      setRecords(pickRows(res.data, ['records']))
    } catch (err) {
      if (reqId !== reqRef.current) return
      setRecords([])
      setLoadError(readAttendanceError(err, 'تعذّر تحميل سجلات اليوم، حاول مرة أخرى.'))
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [dateKey])

  // Approved leave covering today. The endpoint filters by overlap, but the
  // range is re-checked locally so a looser server-side interpretation can't
  // grey out the button on a day the employee is actually expected in.
  const fetchLeave = useCallback(async () => {
    try {
      const res = await api.get('/attendance/leave-requests', {
        params: { statuses: 'approved', date_from: dateKey, date_to: dateKey },
      })
      const rows = pickRows(res.data, ['leave_requests', 'requests'])
      const covering = rows.find(item => {
        const start = getLeaveStart(item)
        const end = getLeaveEnd(item) ?? start
        return start && String(start).slice(0, 10) <= dateKey && dateKey <= String(end).slice(0, 10)
      })
      setLeaveToday(covering ?? null)
    } catch {
      // Non-fatal: the leave banner is advisory, the server enforces the rule.
      setLeaveToday(null)
    }
  }, [dateKey])

  const fetchContext = useCallback(async () => {
    try {
      const res = await api.get('/attendance/context')
      setContext(readAttendanceContext(res.data))
    } catch {
      setContext(LEGACY_CONTEXT)
    }
  }, [])

  useEffect(() => {
    const initialFetch = window.setTimeout(() => { fetchToday(); fetchLeave(); fetchContext() }, 0)
    return () => window.clearTimeout(initialFetch)
  }, [fetchToday, fetchLeave, fetchContext])

  useEffect(() => watchGeoPermission(setGeoPermission), [retryKey])

  // The worked-time clock moves while the shift is open.
  const onShift = Boolean(status.lastCheckIn) && !status.hasCheckOut
  useEffect(() => {
    if (!onShift) return undefined
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [onShift])

  // Tick every second while a countdown is actually on screen.
  useEffect(() => {
    if (waitMs <= 0) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [waitMs])

  useEffect(() => {
    const handler = () => { fetchToday(); fetchLeave(); fetchContext() }
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchToday, fetchLeave, fetchContext])

  // ── Pre-flight gates ──────────────────────────────────────────────────────
  // Mirrors the app's client-side checks so a doomed round-trip (and a wasted
  // selfie) is avoided. The server still has the final say on all of them.
  let blockedReason = null
  if (!isSecureContextOk()) {
    blockedReason = 'تسجيل الحضور يتطلب فتح النظام عبر اتصال آمن (HTTPS). راجع قسم تقنية المعلومات.'
  } else if (nextType === null) {
    blockedReason = 'لقد أكملت دوام اليوم — لا يمكن تسجيل حضور آخر في نفس اليوم.'
  } else if (nextType === 'check_in' && leaveToday) {
    // Only blocks a *new* shift: someone already checked in must still be able
    // to close their day, whatever leave was approved afterwards.
    blockedReason = 'لديك إجازة معتمدة اليوم — لا حاجة لتسجيل الحضور.'
  } else if (waitMs > 0) {
    blockedReason = `يمكنك تسجيل الانصراف بعد ${formatCountdown(waitMs)} (الحد الأدنى ${MIN_CHECKOUT_GAP_MINUTES} دقيقة من وقت الحضور).`
  }

  // A blocked origin can't be un-blocked from JS, so this drives the recovery
  // panel rather than disabling the button — tapping it again is how the user
  // confirms they fixed the setting on browsers with no `change` event.
  const geoBlocked = geoPermission === 'denied' || geoDeniedByError

  // A Permissions-Policy header looks identical to a user denial from JS, but
  // has the opposite fix, so it's checked first and wins. Both features are
  // reported together: the camera is disabled by the same header and would fail
  // one step later, and sending someone to IT twice is one time too many.
  const policyBlocked = [
    isBlockedByPermissionsPolicy('geolocation') && 'الموقع',
    isBlockedByPermissionsPolicy('camera') && 'الكاميرا',
  ].filter(Boolean)

  const disabled = loading || Boolean(blockedReason) || phase !== 'idle'

  // ── Capture flow ──────────────────────────────────────────────────────────
  // GPS first, then the camera — same order as the app, and it keeps the two
  // permission prompts from stacking on top of each other.
  const startCapture = async () => {
    if (disabled || !nextType) return
    setActionError('')
    setPhase('locating')
    try {
      const position = await getPosition()
      setGeoDeniedByError(false)
      // One request id per tap: retries of this capture reuse it, so a retry
      // after a dropped response cannot record twice.
      setPending({ type: nextType, position, requestId: newRequestId() })
    } catch (err) {
      // code 1 = PERMISSION_DENIED → the recovery panel, not a toast-style error.
      if (err?.code === 1) setGeoDeniedByError(true)
      setActionError(err?.message ?? 'تعذّر تحديد موقعك الحالي.')
    } finally {
      setPhase('idle')
    }
  }

  // Throws on failure so the modal can show the message and offer a retry
  // without losing the shot the employee already took.
  const submit = async (selfie) => {
    if (!pending) return
    if (context.onlineOnly) return submitAttempt(selfie)
    try {
      await submitAttendance({
        type: pending.type,
        latitude: pending.position.latitude,
        longitude: pending.position.longitude,
        recordedAt: new Date().toISOString(),
        selfie,
      })
    } catch (err) {
      throw new Error(readAttendanceError(err), { cause: err })
    }
    setPending(null)
    toast.success(pending.type === 'check_in' ? 'تم تسجيل حضورك بنجاح' : 'تم تسجيل انصرافك بنجاح')
    fetchToday()
  }

  // Geographic attendance: the server stamps the time and judges the reading.
  // A definite answer (accepted or refused) closes the capture; only a request
  // that may not have arrived is retried, with the same request id.
  const submitAttempt = async (selfie) => {
    let position = pending.position
    if (needsFreshFix(position, context.maxFixAgeS)) {
      position = await getPosition()
      setPending(p => (p ? { ...p, position } : p))
    }

    let answer
    try {
      const res = await api.post('/attendance/attempts', buildAttemptForm({
        type: pending.type, position, selfie, clientRequestId: pending.requestId,
      }))
      answer = classifyAttemptAnswer(res.status, res.data)
    } catch (err) {
      answer = err?.response ? classifyAttemptAnswer(err.response.status, err.response.data) : { outcome: 'retry' }
      if (answer.outcome === 'retry') throw new Error(readAttendanceError(err), { cause: err })
    }

    setPending(null)
    if (answer.outcome === 'accepted') {
      toast.success(pending.type === 'check_in' ? 'تم تسجيل حضورك بنجاح' : 'تم تسجيل انصرافك بنجاح')
    } else {
      setActionError(answer.message)
    }
    fetchToday()
  }

  const actionMeta = nextType ? TYPE_META[nextType] : null
  const ActionIcon = actionMeta?.icon ?? Fingerprint
  const dayKey = status.hasCheckOut ? 'check_out' : status.lastCheckIn ? 'check_in' : 'none'
  const checkOut = status.ordered.find(r => r.type === 'check_out')
  const location = context.workLocation

  return (
    <Page>
      <PageHeader
        title="تسجيل الحضور"
        subtitle={`${user?.name ? `${user.name} · ` : ''}سجّل حضورك وانصرافك من المتصفح عند تعذّر استخدام التطبيق.`}
        actions={canViewAttendance && (
          <Link to="/attendance/history" className="sn-outbtn">
            <History size={15} />
            سجل دوامي
          </Link>
        )}
      />

      {/* Approved leave today */}
      {leaveToday && (
        <Notice icon={CalendarOff} tone="info">
          لديك إجازة معتمدة اليوم
          {getLeaveType(leaveToday) ? ` (${leaveTypeLabel(getLeaveType(leaveToday))})` : ''}.
        </Notice>
      )}

      {/* A refusal the employee has not yet put right. Sits above the blocked
          notice because it is the reason the button says «تسجيل الحضور» again
          on a day they believe they already recorded. */}
      {!loading && status.lastRejected && (
        <Notice icon={ShieldAlert} tone="error">
          {readRejectionMessage(status.lastRejected)}
          {nextType === 'check_in' && ' يرجى إعادة تسجيل حضورك بشكل صحيح.'}
        </Notice>
      )}
      {loadError && <Notice icon={AlertTriangle} tone="error">{loadError}</Notice>}

      {/* A blocked origin never prompts again, so the recovery steps replace the
          one-line error rather than sitting next to it. Server policy wins over
          the browser-settings panel — its instructions would be a dead end. */}
      {policyBlocked.length > 0 ? (
        <ServerPolicyPanel features={policyBlocked} />
      ) : geoBlocked ? (
        <LocationBlockedPanel
          onRetry={() => {
            setActionError('')
            setGeoDeniedByError(false)
            setRetryKey(k => k + 1) // re-probe navigator.permissions
          }}
        />
      ) : (
        actionError && <Notice icon={AlertTriangle} tone="error">{actionError}</Notice>
      )}

      <div className="sn-checkin">
        <div className="sn-stack">
          {location && (
            <section className="sn-card" style={{ overflow: 'hidden' }}>
              <MapArt />
              <div className="sn-cardtop">
                <div className="sn-cardhead">
                  <div style={{ minWidth: 0 }}>
                    <h2>{location.name}</h2>
                    <p>موقع التسجيل · يُسجَّل الحضور بوقت الخادم ويتطلب اتصالاً بالإنترنت</p>
                  </div>
                  {context.modeLabel && <span className="sn-pill sn-tone-sage">{context.modeLabel}</span>}
                </div>
                <dl className="sn-kvrows" style={{ marginTop: 12 }}>
                  {location.radius_m != null && (
                    <div><dt>نطاق الموقع المسموح</dt><dd><span className="num">{location.radius_m}</span> م</dd></div>
                  )}
                  {location.max_accuracy_m != null && (
                    <div><dt>دقة الموقع المقبولة</dt><dd><span className="num">{location.max_accuracy_m}</span> م</dd></div>
                  )}
                  {location.code && <div><dt>رمز الموقع</dt><dd className="num">{location.code}</dd></div>}
                </dl>
              </div>
            </section>
          )}

          <section className="sn-card">
            <div className="sn-cardtop">
              <div className="sn-cardhead">
                <div>
                  <h2>سجلات اليوم</h2>
                  <p>كل محاولات اليوم، والمرفوض منها مع سببه</p>
                </div>
              </div>
            </div>
            {loading ? (
              <SkeletonList />
            ) : status.all.length === 0 ? (
              <EmptyState icon={Fingerprint} title="لا توجد سجلات حضور لهذا اليوم بعد" />
            ) : (
              // `all`, not `ordered`: a refused attempt still belongs in the day's
              // history — hiding it would leave the employee with a notification
              // about a record they cannot find.
              <ul className="sn-reclist">
                {status.all.map((r, idx) => <RecordRow key={r.id ?? idx} record={r} />)}
              </ul>
            )}
          </section>
        </div>

        <section className="sn-card is-pad sn-today">
          <div className="sn-cardhead" style={{ alignItems: 'flex-start' }}>
            <div>
              <h2>دوامي اليوم</h2>
              <p>{todayLong()}</p>
            </div>
            {loading
              ? <span className="sn-skel" style={{ width: 90, height: 22 }} />
              : <span className={`sn-pill sn-tone-${DAY_PILLS[dayKey].tone}`}>{DAY_PILLS[dayKey].label}</span>}
          </div>

          <div className="sn-clock" aria-label="ساعات العمل المسجّلة اليوم">
            {loading ? '--:--' : formatClock(workedMinutes(status, now) ?? 0)}
          </div>
          <p className="sn-clock-label">ساعات العمل المسجّلة اليوم</p>

          <dl className="sn-kvrows">
            <div><dt>وقت الدخول</dt><dd>{status.lastCheckIn ? formatTime(status.lastCheckIn.recorded_at) : '—'}</dd></div>
            <div><dt>وقت الانصراف</dt><dd>{checkOut ? formatTime(checkOut.recorded_at) : '—'}</dd></div>
          </dl>

          {!loading && blockedReason && (
            <Notice icon={ShieldAlert} tone="warn">{blockedReason}</Notice>
          )}

          <Button onClick={startCapture} disabled={disabled} style={{ height: 42, minWidth: 170, opacity: disabled ? 0.5 : 1 }}>
            {phase === 'locating' ? (
              <><Loader2 size={16} className="animate-spin" /> جارٍ تحديد الموقع…</>
            ) : loading ? (
              <><Loader2 size={16} className="animate-spin" /> جارٍ التحميل…</>
            ) : (
              <><ActionIcon size={16} /> {actionMeta?.label ?? 'اكتمل دوام اليوم'}</>
            )}
          </Button>

          {/* Set expectations before the prompts fire. Dismissing the dialog is what
              gets an origin permanently blocked, so when we know a prompt is coming
              the copy asks for «السماح» outright instead of just listing needs. */}
          {!disabled && !geoBlocked && policyBlocked.length === 0 && (
            <p className="sn-hint">
              {geoPermission === 'prompt' ? (
                <span><MapPin size={12} /> سيطلب المتصفح إذن الموقع ثم الكاميرا — اضغط «السماح» في كل مرة</span>
              ) : (
                <>
                  <span><MapPin size={12} /> يتطلب إذن الموقع</span>
                  <span><Camera size={12} /> يتطلب إذن الكاميرا</span>
                </>
              )}
            </p>
          )}
        </section>
      </div>

      {pending && (
        <SelfieCaptureModal
          title={pending.type === 'check_in' ? 'صورة تسجيل الحضور' : 'صورة تسجيل الانصراف'}
          hint={`تم تحديد الموقع بدقة ${Math.round(pending.position.accuracy ?? 0)} متر`}
          onCancel={() => setPending(null)}
          onConfirm={submit}
        />
      )}
    </Page>
  )
}

function SkeletonList() {
  return (
    <div style={{ padding: '4px 18px 18px', display: 'grid', gap: 10 }}>
      {[0, 1].map(i => <span key={i} className="sn-skel" style={{ height: 38 }} />)}
    </div>
  )
}
