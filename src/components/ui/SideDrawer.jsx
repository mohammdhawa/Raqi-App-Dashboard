import { useEffect } from 'react'
import { X, AlertCircle } from 'lucide-react'

// A drawer pinned to the inline start (right in RTL), with the field, input
// and error pieces the admin drawers share.

export function Field({ label, children, hint }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--c-text)', marginBottom: 7 }}>
        {label}
      </label>
      {children}
      {hint && <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--c-text-3)', lineHeight: 1.6 }}>{hint}</p>}
    </div>
  )
}

export function Drawer({ eyebrow, title, subtitle, onClose, footer, children }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 39, background: 'rgba(14,22,19,0.42)' }} />
      <div style={{
        position: 'fixed', top: 0, bottom: 0, insetInlineStart: 0, width: 'min(520px, 100vw)',
        background: 'var(--c-card)', zIndex: 40, display: 'flex', flexDirection: 'column',
        boxShadow: '-14px 0 40px rgba(14,22,19,0.22)',
      }}>
        <div style={{ padding: '22px 24px 18px', borderBottom: '1px solid var(--c-border)', position: 'relative' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--c-accent)', marginBottom: 6 }}>{eyebrow}</div>
          <h2 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 800, color: 'var(--c-text)' }}>{title}</h2>
          {subtitle && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--c-text-2)', lineHeight: 1.6 }}>{subtitle}</p>}
          <button onClick={onClose} title="إغلاق" style={{
            position: 'absolute', insetInlineStart: 18, top: 18, width: 34, height: 34, borderRadius: 4,
            background: 'var(--c-surface)', border: '1px solid var(--c-border)', color: 'var(--c-text-2)',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>{children}</div>
        <div style={{ borderTop: '1px solid var(--c-border)' }}>{footer}</div>
      </div>
    </>
  )
}

export function ErrorBar({ error }) {
  if (!error) return null
  return (
    <div style={{
      display: 'flex', gap: 9, alignItems: 'flex-start', padding: '10px 24px',
      background: 'var(--c-rejected-bg)', fontSize: 12.5, color: 'var(--c-rejected)', lineHeight: 1.6,
    }}>
      <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
      {error}
    </div>
  )
}
