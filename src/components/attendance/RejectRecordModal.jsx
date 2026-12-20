// The one confirm dialog behind every refusal, shared by the daily report and
// the admin records table.
//
// The decision is made on the evidence, so the selfie and the location are part
// of the dialog rather than something HR has to open first: "wrong place" is
// unanswerable without the map link, and "not the employee" without the photo.

import { useState, useEffect } from 'react'
import {
  ShieldX, ShieldCheck, AlertTriangle, Loader2, MapPin, ImageOff, ExternalLink, Bell,
} from 'lucide-react'
import Button from '../ui/Button'
import FormDialog from '../ui/FormDialog'
import {
  REJECTION_REASONS, REJECTION_REASON_KEYS, REJECTION_COPY,
  rejectRecord, undoRejection, readRejectionError, readRejection, formatRejectedAt,
} from '../../utils/attendanceRejection'
import { formatDate, formatTime } from '../../utils/attendanceCapture'

const TYPE_LABEL = {
  check_in:  'تسجيل حضور',
  check_out: 'تسجيل انصراف',
}

const NOTE_MAX = 500

function Warning({ icon: Icon, tone = 'warn', children }) {
  return (
    <div className={`sn-note ${tone === 'warn' ? 'is-warn' : tone === 'error' ? 'is-error' : 'is-info'}`}>
      <Icon size={14} /><span>{children}</span>
    </div>
  )
}

// Selfie + coordinates, side by side — what the refusal is judged on.
function EvidencePanel({ selfieUrl, latitude, longitude }) {
  const [imgFailed, setImgFailed] = useState(false)
  const hasLocation = latitude != null && longitude != null
  const showImage = Boolean(selfieUrl) && !imgFailed

  return (
    <div style={{
      display: 'flex', alignItems: 'stretch', gap: 12,
      padding: 10, borderRadius: 'var(--r-md)',
      background: 'var(--c-surface)', border: '1px solid var(--c-border)',
    }}>
      <div style={{
        width: 92, height: 92, borderRadius: 'var(--r-md)', flexShrink: 0, overflow: 'hidden',
        background: 'var(--c-surface-2)', color: 'var(--c-text-3)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {showImage ? (
          <img
            src={selfieUrl} alt="صورة التسجيل" onError={() => setImgFailed(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <ImageOff size={22} />
        )}
      </div>

      <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 7, justifyContent: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--c-text-3)' }}>
          {REJECTION_COPY.evidence}
        </span>

        {selfieUrl ? (
          <a
            href={selfieUrl} target="_blank" rel="noopener noreferrer"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700,
              color: 'var(--c-primary)', textDecoration: 'none',
            }}
          >
            <ExternalLink size={12} style={{ flexShrink: 0 }} />
            فتح الصورة بالحجم الكامل
          </a>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>{REJECTION_COPY.noSelfie}</span>
        )}

        {hasLocation ? (
          <a
            href={`https://www.google.com/maps?q=${latitude},${longitude}`}
            target="_blank" rel="noopener noreferrer" title="عرض الموقع على الخريطة"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700,
              color: 'var(--c-primary)', textDecoration: 'none', fontVariantNumeric: 'tabular-nums',
            }}
          >
            <MapPin size={12} style={{ flexShrink: 0 }} />
            {Number(latitude).toFixed(5)}, {Number(longitude).toFixed(5)}
          </a>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>{REJECTION_COPY.noLocation}</span>
        )}
      </div>
    </div>
  )
}

/**
 * @param {object}   target   { recordId, name, email, type, recordedAt,
 *                             selfieUrl, latitude, longitude, source }
 *                            `source` is the row/record the refusal details are
 *                            read from in undo mode.
 * @param {'reject'|'undo'} mode
 * @param {Function} onDone   called with the API payload after a success — the
 *                            caller refetches from `rejected_records` /
 *                            `restored_records`, never patching one row.
 */
export default function RejectRecordModal({ target, mode = 'reject', onClose, onDone }) {
  const isUndo = mode === 'undo'
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState(null)
  const [capabilityDenied, setCapabilityDenied] = useState(false)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  const existing = isUndo ? readRejection(target?.source) : null
  const noteRequired = reason === 'other'
  const noteMissing = noteRequired && !note.trim()
  // Refusing a check-in takes the day's check-out down with it, so the warning
  // is shown for every target but a check-out. Undo makes no such distinction —
  // see REJECTION_COPY.undoRestoreNote.
  const takesWholeDay = target?.type !== 'check_out'
  const canSubmit = !capabilityDenied && (isUndo
    ? Boolean(target?.recordId)
    : Boolean(target?.recordId) && Boolean(reason) && !noteMissing)

  const submit = async () => {
    if (submitting || capabilityDenied) return
    setError('')
    setFieldErrors(null)

    if (!target?.recordId) { setError('تعذّر تحديد السجل المطلوب.'); return }
    if (!isUndo && !reason) { setError('يرجى اختيار سبب الرفض.'); return }
    if (!isUndo && noteMissing) { setError(REJECTION_COPY.noteRequired); return }

    setSubmitting(true)
    try {
      const data = isUndo
        ? await undoRejection(target.recordId)
        : await rejectRecord(target.recordId, { reason, note })
      onDone(data)
      onClose()
    } catch (err) {
      const result = readRejectionError(err)
      const { message, errors, blocked } = result
      setError(message)
      setFieldErrors(errors)
      setCapabilityDenied(result.capabilityDenied)
      // A capability denial permanently disables this already-open modal.
      // Every 403 (capability / scope / gone) and the two "already re-recorded"
      // 422s also refresh the view so its actions match the server.
      if (blocked || err?.response?.status === 403) onDone(null)
    } finally {
      setSubmitting(false)
    }
  }

  const title = isUndo ? REJECTION_COPY.undoTitle : REJECTION_COPY.rejectTitle
  const HeaderIcon = isUndo ? ShieldCheck : ShieldX

  return (
    <FormDialog
      icon={HeaderIcon} tone={isUndo ? 'sage' : 'rose'} title={title}
      subtitle={(
        <>
          {target?.name ?? '—'} — {TYPE_LABEL[target?.type] ?? 'تسجيل'}
          {' · '}{formatDate(target?.recordedAt)} {formatTime(target?.recordedAt)}
        </>
      )}
      onClose={onClose} busy={submitting} width={480}
      footer={(
        <>
          <Button variant={isUndo ? 'primary' : 'solidDanger'} onClick={submit} disabled={submitting || !canSubmit}>
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <HeaderIcon size={15} />}
            {isUndo ? REJECTION_COPY.confirmUndo : REJECTION_COPY.confirmReject}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>{REJECTION_COPY.cancel}</Button>
        </>
      )}
    >
      <div className='sn-stack'>

          <EvidencePanel
            selfieUrl={target?.selfieUrl} latitude={target?.latitude} longitude={target?.longitude}
          />

          {isUndo ? (
            <>
              {existing && (
                <div className='sn-excusecard' style={{ '--tone': 'var(--c-rejected)', background: 'var(--c-rejected-bg)' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--c-rejected)' }}>
                    {existing.label}
                  </span>
                  {existing.note && (
                    <span style={{ fontSize: 12, color: 'var(--c-text-2)', lineHeight: 1.6 }}>
                      {REJECTION_COPY.note}: {existing.note}
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>
                    {existing.by ? `${REJECTION_COPY.by}: ${existing.by} · ` : ''}
                    {existing.at ? `${REJECTION_COPY.at}: ${formatRejectedAt(existing.at)}` : ''}
                  </span>
                </div>
              )}
              <Warning icon={ShieldCheck} tone="info">
                {REJECTION_COPY.undoRestoreNote} {REJECTION_COPY.undoNoNotify}
              </Warning>
              <Warning icon={AlertTriangle}>
                {REJECTION_COPY.undoBlockedNote}
              </Warning>
            </>
          ) : (
            <>
              {/* Reasons — the long, employee-facing wording, because this is
                  the sentence the notification will carry. */}
              <div>
                <label className='sn-countlabel'>
                  {REJECTION_COPY.reasonLabel}
                </label>
                <div className='sn-choicelist'>
                  {REJECTION_REASON_KEYS.map(key => {
                    const active = reason === key
                    return (
                      <label
                        key={key}
                        className={`sn-radiocard ${active ? 'is-active' : ''}`}
                      >
                        <input
                          type="radio" name="rejection-reason" value={key}
                          checked={active} onChange={() => setReason(key)}
                        />
                        <span>
                          {REJECTION_REASONS[key]}
                        </span>
                      </label>
                    )
                  })}
                </div>
                {fieldErrors?.reason && (
                  <p className='sn-field-error' style={{ marginBottom: 0 }}>
                    {[].concat(fieldErrors.reason).join('، ')}
                  </p>
                )}
              </div>

              {/* Note — required for `other`, and validated before we send. */}
              <div>
                <label className='sn-countlabel'>
                  {noteRequired ? REJECTION_COPY.noteLabel : REJECTION_COPY.noteOptional}
                  {noteRequired && <span className='sn-req'>*</span>}
                  <span className='num'>{note.length}/{NOTE_MAX}</span>
                </label>
                <textarea
                  value={note} onChange={e => setNote(e.target.value.slice(0, NOTE_MAX))}
                  rows={2} maxLength={NOTE_MAX} placeholder={REJECTION_COPY.notePlaceholder}
                  className={`sn-input ${noteMissing || fieldErrors?.note ? 'is-error' : ''}`}
                />
                {(noteMissing || fieldErrors?.note) && (
                  <p className='sn-field-error' style={{ marginBottom: 0 }}>
                    {fieldErrors?.note ? [].concat(fieldErrors.note).join('، ') : REJECTION_COPY.noteRequired}
                  </p>
                )}
              </div>

              {takesWholeDay && (
                <Warning icon={AlertTriangle}>
                  {REJECTION_COPY.checkoutWarning} {REJECTION_COPY.reRecordNote}
                </Warning>
              )}
              <Warning icon={Bell} tone="info">
                {REJECTION_COPY.notifyWarning}
              </Warning>
            </>
          )}

          {error && <div className='sn-note is-error' role='alert'><AlertTriangle size={14} /><span>{error}</span></div>}
      </div>
    </FormDialog>
  )
}
