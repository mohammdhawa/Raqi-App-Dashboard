import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  FileText, ExternalLink, Download, Loader2, FileX, Send, CheckCircle2, XCircle,
  ArrowRight, AlertCircle, FilePlus, Activity, Check, X, Paperclip,
} from 'lucide-react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import Button from '../components/ui/Button'
import { Avatar } from '../components/ui/sunaa'
import { toneFor } from '../components/ui/sunaaMeta'
import { Page, PageHeader, Tabs, EmptyState } from '../components/ui/page'
import { useTopbarRefresh } from '../components/ui/usePagedList'
import {
  formatDateTime, StatusBadge, OriginTag, TurnBadge, getApprovalContext, getCurrentActors,
  extractErrorMessage, openStampedPdf, fetchDocumentFileUrl, fetchAttachmentFileUrl,
} from '../components/documents/shared'

function formatFileSize(bytes) {
  if (bytes == null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function CardHead({ title, sub, action }) {
  return (
    <div className="sn-cardhead">
      <div style={{ minWidth: 0 }}>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  )
}

// ── Preview ──────────────────────────────────────────────────────────────────

function PreviewCard({ document, fileMime, hasDecisions }) {
  const toast = useToast()
  const [downloading, setDownloading] = useState(false)
  const filePath = document.stamped_file_path || document.file_path
  const fileKey = `${document.id}:${filePath ?? ''}`
  const [file, setFile] = useState({ key: null, url: null, failed: false })
  const mime = fileMime ?? ''
  const canPreview = mime.includes('pdf') || mime.startsWith('image/')

  useEffect(() => {
    if (!filePath) return undefined
    let live = true
    let objectUrl = null
    fetchDocumentFileUrl(document.id)
      .then(url => {
        if (!live) { URL.revokeObjectURL(url); return }
        objectUrl = url
        setFile({ key: fileKey, url, failed: false })
      })
      .catch(() => { if (live) setFile({ key: fileKey, url: null, failed: true }) })
    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [document.id, filePath, fileKey])

  const loading = Boolean(filePath) && file.key !== fileKey
  const url = file.key === fileKey ? file.url : null
  const failed = file.key === fileKey && file.failed
  const openInNewTab = () => { if (url) window.open(url, '_blank', 'noopener,noreferrer') }

  async function downloadStamped() {
    if (downloading) return
    setDownloading(true)
    try {
      await openStampedPdf(document.id)
    } catch (e) {
      toast.error(extractErrorMessage(e, 'تعذّر فتح النسخة المختومة.'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className="sn-card is-pad">
      <CardHead
        title="معاينة المستند"
        sub={document.document_number && <span className="num">{document.document_number}</span>}
        action={(
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {url && (
              <Button variant="ghost" size="sm" onClick={openInNewTab}>
                <ExternalLink size={14} /> فتح في تبويب جديد
              </Button>
            )}
            {hasDecisions && (
              <Button variant="ghost" size="sm" onClick={downloadStamped} disabled={downloading}>
                {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                تنزيل النسخة المختومة
              </Button>
            )}
          </div>
        )}
      />

      <div className="sn-paper">
        {!filePath && (
          <EmptyState icon={FileX} title="لا يوجد ملف مرفق لهذا المستند" />
        )}
        {loading && (
          <div className="sn-empty"><Loader2 size={26} className="animate-spin" /><p>...جارٍ تحميل الملف</p></div>
        )}
        {filePath && !loading && failed && (
          <EmptyState icon={FileX} title="تعذّر تحميل ملف المستند" />
        )}
        {url && canPreview && (
          <iframe src={url} title={document.title || 'معاينة المستند'} style={{ width: '100%', height: 640, border: 0, display: 'block' }} />
        )}
        {url && !canPreview && (
          <EmptyState icon={FileText} title="لا يمكن معاينة هذا النوع من الملفات مباشرة">
            <div style={{ marginTop: 12 }}>
              <Button onClick={openInNewTab}><Download size={15} /> تنزيل الملف</Button>
            </div>
          </EmptyState>
        )}
      </div>
    </section>
  )
}

// ── Facts ────────────────────────────────────────────────────────────────────

function DetailsCard({ document }) {
  const rows = [
    ['رقم المستند', document.document_number, true],
    ['النوع', <OriginTag key="o" doc={document} />],
    ['رقم الصادر', document.export_number, true],
    ['رقم الوارد', document.import_number, true],
    ['الإدارة', document.department?.name],
    ['القسم', document.section?.name],
    ['مقدّم الطلب', document.creator?.name],
    ['تاريخ الإنشاء', formatDateTime(document.created_at)],
    ['آلية الاعتماد', document.workflow_mode === 'sequential' ? 'تسلسلي' : 'متوازي'],
  ].filter(([, v]) => v != null && v !== '')

  return (
    <section className="sn-card is-pad">
      <CardHead title="بيانات المستند" />
      {document.description && (
        <p style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.8, color: 'var(--c-text-2)', whiteSpace: 'pre-wrap' }}>
          {document.description}
        </p>
      )}
      <dl className="sn-facts">
        {rows.map(([label, value, latin]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={latin ? 'num' : undefined}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

// ── Attachments ──────────────────────────────────────────────────────────────

function AttachmentsCard({ documentId, attachments }) {
  const toast = useToast()
  if (!attachments?.length) return null

  async function open(attachmentId) {
    try {
      const url = await fetchAttachmentFileUrl(documentId, attachmentId)
      window.open(url, '_blank', 'noopener,noreferrer')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      toast.error(extractErrorMessage(e, 'تعذّر فتح المرفق.'))
    }
  }

  return (
    <section className="sn-card is-pad">
      <CardHead title="المرفقات" sub={`${attachments.length.toLocaleString('ar-EG')} ملف`} />
      <ul className="sn-kvlist">
        {attachments.map(a => (
          <li key={a.id}>
            <button type="button" onClick={() => open(a.id)} className="sn-kvbtn">
              <Paperclip size={14} aria-hidden="true" style={{ color: 'var(--c-text-3)', flex: 'none' }} />
              <span className="sn-kvname">
                {a.file_name}
                {a.uploader?.name && <small>{a.uploader.name}</small>}
              </span>
              <b className="num">{formatFileSize(a.file_size)}</b>
              <Download size={14} aria-hidden="true" style={{ color: 'var(--c-text-3)', flex: 'none' }} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ── Approval path ────────────────────────────────────────────────────────────

function orderWorkflows(workflows) {
  return (workflows ?? [])
    .map((w, i) => ({ ...w, _idx: i }))
    .sort((a, b) => {
      if (a.role === 'chief' && b.role !== 'chief') return 1
      if (b.role === 'chief' && a.role !== 'chief') return -1
      if (a.order != null && b.order != null) return a.order - b.order
      return a._idx - b._idx
    })
}

function mapActionError(e) {
  const code = e?.response?.data?.error
  const map = {
    chief_cannot_act_yet: 'لا يمكن للرئيس الأعلى اتخاذ القرار قبل انتهاء جميع المدراء من اعتماداتهم.',
    not_your_turn: 'لم يحن دورك بعد لاتخاذ قرار بشأن هذا المستند.',
    document_already_finalized: 'تم اتخاذ قرار نهائي بشأن هذا المستند بالفعل.',
    no_pending_action: 'لا يوجد إجراء معلّق بانتظارك على هذا المستند.',
    forbidden: 'ليس لديك صلاحية لتنفيذ هذا الإجراء.',
    not_unit_manager: e?.response?.data?.message,
    unit_stamp_missing: e?.response?.data?.message,
  }
  return map[code] ?? extractErrorMessage(e, 'تعذّر تنفيذ الإجراء.')
}

// Why this approver cannot decide, from GET /documents/{id}'s stamp_status.
// The server enforces the same rule on approve/reject; this only explains it
// up front. A unit never borrows a parent's stamp.
function stampBlockMessage(stampStatus, stampMissing) {
  const state = stampStatus?.state ?? (stampMissing ? 'unit_stamp_missing' : 'ok')
  if (state === 'ok') return null
  const unit = stampStatus?.unit
  if (state === 'not_unit_manager') {
    return 'لا يمكنك الاعتماد أو الرفض لأنك لست المدير المعتمد لأي وحدة تنظيمية، ولا يُستخدم ختم وحدة أخرى بدلاً من ختم وحدتك.'
  }
  return unit
    ? `لم يتم إعداد ختم رسمي لـ${unit.label} «${unit.name}» التي تديرها، لذلك لا يمكنك الاعتماد أو الرفض حتى تضيف إدارة النظام ختمها.`
    : 'لم يتم إعداد ختم رسمي لوحدتك التنظيمية، لذلك لا يمكنك الاعتماد أو الرفض حتى تضيف إدارة النظام ختمها.'
}

function StampRequestButton() {
  const toast = useToast()
  const [state, setState] = useState('idle') // idle | sending | sent
  async function send() {
    setState('sending')
    try {
      const res = await api.post('/me/stamp-request')
      toast.success(res.data?.message ?? 'تم إرسال طلبك إلى إدارة النظام.')
      setState('sent')
    } catch (e) {
      toast.error(e?.response?.status === 429
        ? 'أرسلت طلبات كثيرة. حاول لاحقاً.'
        : extractErrorMessage(e, 'تعذّر إرسال الطلب.'))
      setState('idle')
    }
  }
  return (
    <Button variant="ghost" size="sm" onClick={send} disabled={state !== 'idle'} style={{ marginTop: 8 }}>
      {state === 'sent' ? 'تم إرسال الطلب' : state === 'sending' ? '...' : 'التواصل مع إدارة النظام لطلب إضافة الختم'}
    </Button>
  )
}

function stepState(w, currentIds) {
  if (w.status === 'approved') return 'done'
  if (w.status === 'rejected') return 'rejected'
  return currentIds.has(w.id) ? 'current' : 'waiting'
}

const STEP_TONE = { done: 'sage', rejected: 'rose', current: 'sand', waiting: 'sky' }

function Step({ w, n, state, isMe }) {
  const sub = state === 'done' ? `اعتمد · ${formatDateTime(w.signed_at)}`
    : state === 'rejected' ? `رفض · ${formatDateTime(w.signed_at)}`
      : state === 'current' ? (isMe ? 'بانتظار قرارك' : 'بانتظار القرار')
        : 'لم يحن دوره بعد'
  return (
    <li className="sn-step">
      <span className={`sn-stepdot sn-tone-${STEP_TONE[state]}`} aria-hidden="true">
        {state === 'done' ? <Check size={13} strokeWidth={2.4} />
          : state === 'rejected' ? <X size={13} strokeWidth={2.4} />
            : <span className="num">{n.toLocaleString('ar-EG')}</span>}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <b>
          {w.user?.name ?? '—'}
          <span className="sn-steprole">{w.role === 'chief' ? 'الرئيس الأعلى' : 'مدير'}</span>
          {isMe && <span className="sn-stepme">أنت</span>}
        </b>
        <small>{sub}</small>
        {w.note && <p className="sn-stepnote">{w.note}</p>}
      </div>
    </li>
  )
}

function ApprovalCard({ data, userId, onDecided }) {
  const toast = useToast()
  const { document, next_pending_users: pendingUsers, stamp_status: stampStatus, stamp_missing: legacyMissing } = data
  const { isMyTurn } = getApprovalContext(document, userId)
  const ordered = orderWorkflows(document.workflows)
  const currentIds = new Set(getCurrentActors(document).map(w => w.id))
  const doneCount = ordered.filter(w => w.status !== 'pending').length

  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(null)
  const blockMessage = isMyTurn ? stampBlockMessage(stampStatus, Boolean(legacyMissing)) : null

  async function act(action) {
    setSubmitting(action)
    try {
      const body = note.trim() ? { note: note.trim() } : {}
      const res = await api.post(`/documents/${document.id}/${action}`, body)
      onDecided(res.data)
      setNote('')
      toast.success(action === 'approve' ? 'تم اعتماد المستند بنجاح' : 'تم رفض المستند')
    } catch (e) {
      toast.error(mapActionError(e))
    } finally {
      setSubmitting(null)
    }
  }

  const mode = document.workflow_mode === 'sequential' ? 'تسلسلي' : 'متوازي'
  const progress = !ordered.length ? ''
    : document.status !== 'pending' ? 'مكتمل'
      : `الخطوة ${Math.min(doneCount + 1, ordered.length).toLocaleString('ar-EG')} من ${ordered.length.toLocaleString('ar-EG')}`

  return (
    <section className="sn-card is-pad">
      <CardHead title="مسار الاعتماد" sub={[mode, progress].filter(Boolean).join(' · ')} />

      {ordered.length === 0
        ? <p style={{ margin: 0, fontSize: 12.5, color: 'var(--c-text-3)' }}>لا يوجد مسار اعتماد</p>
        : (
          <ol className="sn-steps">
            {ordered.map((w, i) => (
              <Step key={w.id ?? i} w={w} n={i + 1} state={stepState(w, currentIds)} isMe={w.user_id === userId} />
            ))}
          </ol>
        )}

      {document.status === 'pending' && pendingUsers?.length > 0 && !isMyTurn && (
        <div className="sn-note is-warn" style={{ marginTop: 14, marginBottom: 0 }}>
          <AlertCircle size={15} aria-hidden="true" />
          <div>بانتظار اعتماد: {pendingUsers.map(u => u.name).join('، ')}</div>
        </div>
      )}

      {isMyTurn && (
        <>
          <div className="sn-divider" />
          <div className="sn-field">
            <label htmlFor="decision-note">ملاحظة (اختياري)</label>
            <textarea
              id="decision-note" className="sn-input" rows={3} maxLength={2000}
              value={note} onChange={e => setNote(e.target.value)} placeholder="أضف ملاحظة مع قرارك..."
            />
          </div>
          {blockMessage && (
            <div className="sn-note is-error" style={{ fontWeight: 400 }}>
              <AlertCircle size={15} aria-hidden="true" />
              <div>
                {blockMessage}
                <div><StampRequestButton /></div>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              onClick={() => act('approve')} disabled={Boolean(submitting) || Boolean(blockMessage)}
              style={blockMessage ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
            >
              <Check size={16} /> {submitting === 'approve' ? '...' : 'اعتماد المستند'}
            </Button>
            <Button
              variant="ghost" onClick={() => act('reject')} disabled={Boolean(submitting) || Boolean(blockMessage)}
              style={blockMessage ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
            >
              {submitting === 'reject' ? '...' : 'رفض'}
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

// ── Comments & activity ──────────────────────────────────────────────────────

const LOG_META = {
  created:  { label: 'تم إنشاء المستند',  icon: FilePlus,     tone: 'sky' },
  sent:     { label: 'تم إرساله للاعتماد', icon: Send,         tone: 'sky' },
  approved: { label: 'تمت الموافقة',       icon: CheckCircle2, tone: 'sage' },
  rejected: { label: 'تم الرفض',           icon: XCircle,      tone: 'rose' },
}

function Comments({ docId }) {
  const toast = useToast()
  const [reloads, setReloads] = useState(0)
  const key = `${docId}:${reloads}`
  const [res, setRes] = useState({ key: null, list: [] })
  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)

  useEffect(() => {
    let live = true
    const [id] = key.split(':')
    api.get(`/documents/${id}/comments`)
      .then(r => {
        const raw = r.data.comments ?? r.data
        if (live) setRes({ key, list: raw?.data ?? (Array.isArray(raw) ? raw : []) })
      })
      .catch(() => { if (live) setRes({ key, list: [] }) })
    return () => { live = false }
  }, [key])

  // Keep showing the old list while a refresh after posting is in flight.
  const loading = res.key === null
  const comments = res.list

  async function post() {
    const comment = text.trim()
    if (!comment) return
    setPosting(true)
    try {
      await api.post(`/documents/${docId}/comments`, { comment })
      setText('')
      setReloads(n => n + 1)
    } catch (e) {
      toast.error(extractErrorMessage(e, 'تعذّر إضافة التعليق.'))
    } finally {
      setPosting(false)
    }
  }

  return (
    <div>
      {loading && <p className="sn-muted">...جارِ التحميل</p>}
      {!loading && comments.length === 0 && <p className="sn-muted">لا توجد تعليقات بعد</p>}
      {comments.length > 0 && (
        <ul className="sn-feed">
          {comments.map((c, i) => (
            <li key={c.id ?? i}>
              <Avatar name={c.user?.name ?? '؟'} tone={toneFor(c.user?.name ?? '')} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <b>{c.user?.name ?? '—'} <time>{formatDateTime(c.created_at)}</time></b>
                <p>{c.comment}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="sn-field" style={{ margin: '14px 0 0' }}>
        <label htmlFor="new-comment">تعليق جديد</label>
        <textarea
          id="new-comment" className="sn-input" rows={2} maxLength={2000}
          value={text} onChange={e => setText(e.target.value)} placeholder="اكتب تعليقاً..."
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) post() }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
        <Button size="sm" onClick={post} disabled={!text.trim() || posting} style={!text.trim() || posting ? { opacity: 0.55 } : undefined}>
          <Send size={13} /> {posting ? '...' : 'إرسال'}
        </Button>
      </div>
    </div>
  )
}

function ActivityLog({ logs }) {
  const list = logs ?? []
  if (list.length === 0) return <p className="sn-muted">لا يوجد نشاط مسجّل</p>
  return (
    <ul className="sn-feed">
      {list.map((log, i) => {
        const meta = LOG_META[log.action] ?? { label: log.action, icon: Activity, tone: 'sky' }
        const Icon = meta.icon
        return (
          <li key={log.id ?? i}>
            <span className={`sn-tile sn-tone-${meta.tone}`} style={{ width: 30, height: 30, borderRadius: '50%' }}>
              <Icon size={14} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <b>{meta.label}</b>
              <small>{log.user?.name ?? log.done_by?.name ?? '—'} · {formatDateTime(log.created_at)}</small>
              {log.note && <p>{log.note}</p>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function ConversationCard({ document }) {
  const [tab, setTab] = useState('comments')
  return (
    <section className="sn-card is-pad">
      <CardHead
        title="التعليقات وسجل النشاط"
        action={(
          <Tabs
            label="التعليقات وسجل النشاط" value={tab} onChange={setTab}
            items={[{ value: 'comments', label: 'التعليقات' }, { value: 'log', label: 'النشاط' }]}
          />
        )}
      />
      {tab === 'comments' ? <Comments docId={document.id} /> : <ActivityLog logs={document.logs} />}
    </section>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function DocumentDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()

  const [reloads, setReloads] = useState(0)
  const key = `${id}:${reloads}`
  const [res, setRes] = useState({ key: null, id: null, data: null, error: null })

  useEffect(() => {
    let live = true
    const [docId] = key.split(':')
    api.get(`/documents/${docId}`)
      .then(r => { if (live) setRes({ key, id: docId, data: r.data, error: null }) })
      .catch(e => { if (live) setRes({ key, id: docId, data: null, error: e.response?.status ?? 500 }) })
    return () => { live = false }
  }, [key])

  useTopbarRefresh(() => setReloads(n => n + 1))

  // A refresh keeps the page up; only another document shows the spinner.
  const current = res.id === id ? res : { data: null, error: null }
  const data = current.data
  const errorStatus = current.error

  useEffect(() => {
    const title = data?.document?.title ?? ''
    window.dispatchEvent(new CustomEvent('topbar:detail-title', { detail: { title } }))
    return () => {
      window.dispatchEvent(new CustomEvent('topbar:detail-title', { detail: { title: '' } }))
    }
  }, [data?.document?.title])

  const onDecided = ({ document: updated, next_pending_users: npu }) => {
    setRes(prev => ({
      ...prev,
      data: { ...prev.data, document: updated, next_pending_users: npu ?? prev.data.next_pending_users },
    }))
  }

  if (!data && !errorStatus) {
    return (
      <Page>
        <div className="sn-empty" style={{ padding: '120px 0' }}>
          <Loader2 size={24} className="animate-spin" />
          <p>...جارِ التحميل</p>
        </div>
      </Page>
    )
  }

  if (errorStatus || !data?.document) {
    const message = errorStatus === 404
      ? 'هذا المستند غير موجود.'
      : errorStatus === 403
        ? 'ليس لديك صلاحية لعرض هذا المستند.'
        : 'حدث خطأ أثناء تحميل المستند.'
    return (
      <Page>
        <section className="sn-card">
          <EmptyState icon={AlertCircle} title={message}>
            <Link to="/documents/inbox" className="sn-link" style={{ display: 'inline-flex', marginTop: 14 }}>
              <ArrowRight size={15} /> العودة للوارد
            </Link>
          </EmptyState>
        </section>
      </Page>
    )
  }

  const { document, file_mime } = data
  const hasDecisions = (document.workflows ?? []).some(w => w.signed_at)
  const sub = [document.department?.name, document.section?.name, document.creator?.name].filter(Boolean).join(' · ')

  return (
    <Page>
      <PageHeader
        title={document.title || '—'}
        subtitle={sub || undefined}
        aside={(
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <TurnBadge doc={document} userId={user?.id} />
            <StatusBadge status={document.status} />
          </div>
        )}
      />

      <div className="sn-formsplit">
        <div className="sn-stack">
          <PreviewCard document={document} fileMime={file_mime} hasDecisions={hasDecisions} />
          <DetailsCard document={document} />
          <AttachmentsCard documentId={document.id} attachments={document.attachments} />
        </div>
        <div className="sn-stack">
          <ApprovalCard key={document.id} data={data} userId={user?.id} onDecided={onDecided} />
          <ConversationCard document={document} />
        </div>
      </div>
    </Page>
  )
}
