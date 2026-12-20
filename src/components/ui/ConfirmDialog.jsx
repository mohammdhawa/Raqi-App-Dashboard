import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import Button from './Button'

/**
 * A modal asking to confirm one action. `onConfirm` may return a promise; the
 * dialog stays open and shows `error` (the caller's message) if it rejects.
 */
export default function ConfirmDialog({
  title, children, confirmLabel, cancelLabel = 'إلغاء', tone = 'danger',
  icon: Icon = AlertTriangle, onConfirm, onClose,
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const confirm = async () => {
    setError('')
    setBusy(true)
    try {
      await onConfirm()
    } catch (e) {
      setError(e?.message || 'تعذّر تنفيذ الإجراء.')
      setBusy(false)
    }
  }

  const danger = tone === 'danger'
  return (
    <div className="sn-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="sn-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sn-confirm-title">
        <div style={{ padding: '26px 26px 20px', textAlign: 'center' }}>
          <span className={`sn-tile ${danger ? 'sn-tone-rose' : 'sn-tone-sage'}`} style={{ width: 54, height: 54, borderRadius: 16, marginBottom: 14 }}>
            <Icon size={24} strokeWidth={1.8} />
          </span>
          <h3 id="sn-confirm-title" style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 700, color: 'var(--c-ink)' }}>{title}</h3>
          <div style={{ fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.8 }}>{children}</div>
          {error && (
            <div role="alert" style={{
              marginTop: 12, padding: '8px 12px', borderRadius: 'var(--r-md)',
              background: 'var(--c-rejected-bg)', color: 'var(--c-rejected)', fontSize: 12.5,
            }}>
              {error}
            </div>
          )}
        </div>
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--c-border)', display: 'flex', gap: 10 }}>
          <Button
            onClick={confirm} disabled={busy} style={{ flex: 1, height: 42, opacity: busy ? 0.7 : 1 }}
            variant={danger ? 'solidDanger' : 'primary'}
          >
            {busy ? '...' : confirmLabel}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy} style={{ flex: 1, height: 42 }}>
            {cancelLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
