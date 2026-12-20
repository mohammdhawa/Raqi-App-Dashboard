import { useState, useEffect } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import { extractErrorMessage } from '../components/documents/shared'
import {
  Megaphone, Send, AlertTriangle, Loader2, CheckCircle2, Users, X, UserCog,
} from 'lucide-react'
import Button from '../components/ui/Button'
import FormDialog from '../components/ui/FormDialog'
import { Card } from '../components/ui/sunaa'
import { Page, PageHeader } from '../components/ui/page'

// POST /admin/notifications/broadcast — admin-only. `audience` is 'all' (the
// default) or 'managers' (admin, chief, manager). Answers 202 (not 200): the
// per-user rows and pushes are produced by a queued job, so recipients don't
// appear in /notifications until a worker drains the queue.
const MAX_TITLE = 255
const MAX_BODY = 1500

// Who the broadcast reaches. `value` is the API's `audience`; `reach` is the
// phrase the warning and confirmation use after «إلى».
const AUDIENCES = [
  {
    value: 'all',
    label: 'جميع المستخدمين',
    hint: 'كل مستخدمي النظام، الموظفون والمديرون.',
    reach: 'جميع مستخدمي النظام',
    icon: Users,
  },
  {
    value: 'managers',
    label: 'المديرون فقط',
    hint: 'مدير النظام والرئيس الأعلى والمديرون، دون الموظفين.',
    reach: 'المديرين فقط (مدير النظام، الرئيس الأعلى، المديرون)',
    icon: UserCog,
  },
]
const audienceOf = value => AUDIENCES.find(a => a.value === value) ?? AUDIENCES[0]

function FieldWrap({ label, htmlFor, required, error, hint, count, max, children }) {
  return (
    <div className="sn-field">
      <div className="sn-countlabel">
        <label htmlFor={htmlFor}>{label}{required && <span className="sn-req">*</span>}</label>
        {max != null && <span className={`num ${count > max ? 'is-over' : ''}`}>{count} / {max}</span>}
      </div>
      {children}
      {hint && !error && <div className="sn-field-hint">{hint}</div>}
      {error && <div className="sn-field-error" role="alert">{error}</div>}
    </div>
  )
}

// ── Audience picker ───────────────────────────────────────────────────────────

function AudiencePicker({ value, onChange, error }) {
  return (
    <div className="sn-field">
      <label id="broadcast-audience-label">الجمهور<span className="sn-req">*</span></label>
      <div role="radiogroup" aria-labelledby="broadcast-audience-label" className="sn-rolegrid">
        {AUDIENCES.map(a => {
          const Icon = a.icon
          return (
            <button
              key={a.value} type="button" role="radio" aria-checked={a.value === value}
              className="sn-rolepick" onClick={() => onChange(a.value)}
            >
              <span className="sn-tile sn-tone-sage" style={{ width: 32, height: 32, borderRadius: 9 }} aria-hidden="true">
                <Icon size={15} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{a.label}</b>
                <small>{a.hint}</small>
              </span>
            </button>
          )
        })}
      </div>
      {error && <div className="sn-field-error" role="alert">{error}</div>}
    </div>
  )
}

// ── Live preview — mirrors how a row renders in the Topbar notifications panel ─

function Preview({ title, body, audience, sender }) {
  return (
    <Card title="معاينة الإشعار" subtitle="كما يظهر للمستلم">
      <div className="sn-notepreview">
        <span className="sn-tile sn-tone-sand" aria-hidden="true"><Megaphone size={17} /></span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <b>{title.trim() || <span className="sn-placeholder">عنوان الإشعار…</span>}</b>
          {body.trim() && <p>{body.trim()}</p>}
          <small>الآن</small>
        </div>
      </div>
      <dl className="sn-defs">
        <div><dt>المرسل</dt><dd>{sender ?? '—'}</dd></div>
        <div><dt>الجمهور</dt><dd>{audienceOf(audience).label}</dd></div>
      </dl>
      <p className="sn-field-hint" style={{ margin: '12px 0 0', lineHeight: 1.7 }}>
        يظهر الإشعار بهذا الشكل داخل التطبيق، ويُرسل أيضاً كإشعار فوري (Push) على أجهزة
        المستخدمين.
      </p>
    </Card>
  )
}

// ── Confirmation modal ────────────────────────────────────────────────────────

function ConfirmModal({ title, body, audience, sending, onClose, onConfirm }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !sending) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, sending])

  return (
    <FormDialog
      icon={Megaphone} tone="sand" title="إرسال إشعار عام؟" onClose={onClose} busy={sending} width={480}
      footer={(
        <>
          <Button onClick={onConfirm} disabled={sending}>
            {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {sending ? 'جارٍ الإرسال…' : 'تأكيد الإرسال'}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={sending}>إلغاء</Button>
        </>
      )}
    >
      <p style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.8, color: 'var(--c-text-2)' }}>
        سيصل هذا الإشعار إلى <strong>{audienceOf(audience).reach}</strong> داخل التطبيق وكإشعار فوري
        على أجهزتهم. لا يمكن التراجع عن الإرسال.
      </p>
      <div className="sn-quote">
        <b style={{ display: 'block', overflowWrap: 'anywhere' }}>{title}</b>
        <span style={{ display: 'block', marginTop: 4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body}</span>
      </div>
    </FormDialog>
  )
}

// ── Queued-result panel ───────────────────────────────────────────────────────

function QueuedPanel({ result, onNew }) {
  return (
    <Card>
      <div style={{ padding: '18px 6px', textAlign: 'center' }}>
        <span className="sn-tile sn-tone-sage" style={{ width: 58, height: 58, borderRadius: 16, marginBottom: 14 }} aria-hidden="true">
          <CheckCircle2 size={26} />
        </span>
        <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700, color: 'var(--c-ink)' }}>
          تم قبول الإشعار وجارٍ إرساله
        </h3>
        {/* 202 = accepted, not delivered. Say so plainly: rows appear only as the
            queue worker processes them, so an admin checking immediately sees none. */}
        <p style={{ margin: '0 auto', maxWidth: 420, fontSize: 13, color: 'var(--c-text-2)', lineHeight: 1.7 }}>
          يجري إرسال الإشعار في الخلفية إلى المستخدمين، وقد يستغرق ظهوره لديهم بضع دقائق.
        </p>

        {result.recipients != null && (
          <div style={{ marginTop: 16 }}>
            <span className="sn-pill sn-pill-icon sn-tone-sage" style={{ fontSize: 13, padding: '6px 14px' }}>
              <Users size={14} aria-hidden="true" />
              {result.recipients.toLocaleString('ar-EG')} مستخدماً
              {result.audience === 'managers' && <> · {audienceOf(result.audience).label}</>}
            </span>
          </div>
        )}

        {result.broadcast_id && (
          <div style={{ marginTop: 14, fontSize: 12, color: 'var(--c-text-3)' }}>
            معرّف الإرسال: <span className="mono">{result.broadcast_id}</span>
          </div>
        )}

        <div style={{ marginTop: 20 }}>
          <Button variant="ghost" onClick={onNew}><Megaphone size={14} /> إرسال إشعار آخر</Button>
        </div>
      </div>
    </Card>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function BroadcastPage() {
  const toast = useToast()
  const { user } = useAuth()

  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState('all')
  const [errors, setErrors] = useState({})
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)

  const validate = () => {
    const next = {}
    if (!title.trim()) next.title = 'عنوان الإشعار مطلوب.'
    else if (title.trim().length > MAX_TITLE) next.title = `العنوان يجب ألا يتجاوز ${MAX_TITLE} حرفاً.`
    if (!body.trim()) next.body = 'نص الإشعار مطلوب.'
    else if (body.trim().length > MAX_BODY) next.body = `النص يجب ألا يتجاوز ${MAX_BODY} حرفاً.`
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const openConfirm = () => { if (validate()) setConfirming(true) }

  const send = async () => {
    setSending(true)
    try {
      const res = await api.post('/admin/notifications/broadcast', {
        title: title.trim(),
        body: body.trim(),
        audience,
      })
      setResult({
        broadcast_id: res.data?.broadcast_id ?? null,
        recipients: res.data?.recipients ?? null,
        audience: res.data?.audience ?? audience,
      })
      setConfirming(false)
      setTitle(''); setBody(''); setErrors({})
      toast.success(audience === 'managers'
        ? 'تم قبول الإشعار وجارٍ إرساله للمديرين'
        : 'تم قبول الإشعار وجارٍ إرساله للمستخدمين')
    } catch (e) {
      // 422 comes back per-field; surface it on the inputs, not just as a toast.
      const fieldErrors = e?.response?.data?.errors
      if (fieldErrors && typeof fieldErrors === 'object') {
        setErrors({
          title: fieldErrors.title?.[0],
          body: fieldErrors.body?.[0],
          audience: fieldErrors.audience?.[0],
        })
        setConfirming(false)
      }
      toast.error(extractErrorMessage(e, 'تعذّر إرسال الإشعار، حاول مرة أخرى.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <Page>
      <PageHeader
        title="إشعار عام"
        subtitle="أرسل إشعاراً يصل إلى المستخدمين داخل التطبيق وكإشعار فوري على أجهزتهم."
      />

      {result ? (
        <QueuedPanel result={result} onNew={() => setResult(null)} />
      ) : (
        <div className="sn-broadcast">
          <Card title="محتوى الإشعار" subtitle="العنوان والنص والجمهور">
            <div className="sn-note is-warn" style={{ marginBottom: 16, fontWeight: 400 }}>
              <AlertTriangle size={14} />
              <span>
                يصل الإشعار إلى <strong>{audienceOf(audience).reach}</strong> داخل التطبيق وكإشعار
                فوري على أجهزتهم. لا يمكن التراجع بعد الإرسال.
              </span>
            </div>

            <FieldWrap
              label="العنوان" htmlFor="broadcast-title" required error={errors.title}
              count={title.trim().length} max={MAX_TITLE}
            >
              <input
                id="broadcast-title" className={`sn-input ${errors.title ? 'is-error' : ''}`}
                value={title}
                onChange={e => { setTitle(e.target.value); setErrors(x => ({ ...x, title: undefined })) }}
                placeholder="مثال: تعطيل الدوام يوم الخميس"
              />
            </FieldWrap>

            <FieldWrap
              label="النص" htmlFor="broadcast-body" required error={errors.body}
              count={body.trim().length} max={MAX_BODY}
              hint="اكتب رسالة واضحة ومختصرة — تظهر أسفل العنوان مباشرة."
            >
              <textarea
                id="broadcast-body" className={`sn-input ${errors.body ? 'is-error' : ''}`}
                value={body} rows={7}
                onChange={e => { setBody(e.target.value); setErrors(x => ({ ...x, body: undefined })) }}
                placeholder="تفاصيل الإشعار…"
              />
            </FieldWrap>

            <AudiencePicker
              value={audience} error={errors.audience}
              onChange={v => { setAudience(v); setErrors(x => ({ ...x, audience: undefined })) }}
            />

            <div className="sn-formactions">
              {(title || body) && (
                <Button variant="ghost" onClick={() => { setTitle(''); setBody(''); setErrors({}) }}>
                  <X size={14} /> مسح
                </Button>
              )}
              <Button onClick={openConfirm}><Send size={14} /> مراجعة وإرسال</Button>
            </div>
          </Card>

          <Preview title={title} body={body} audience={audience} sender={user?.name} />
        </div>
      )}

      {confirming && (
        <ConfirmModal
          title={title.trim()} body={body.trim()} audience={audience} sending={sending}
          onClose={() => setConfirming(false)} onConfirm={send}
        />
      )}
    </Page>
  )
}
