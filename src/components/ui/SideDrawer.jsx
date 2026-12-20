import { useEffect } from 'react'
import { X, AlertCircle } from 'lucide-react'

// A drawer pinned to the inline start (right in RTL), with the field, input
// and error pieces the admin drawers share.

export function Field({ label, children, hint }) {
  return (
    <div className="sn-field">
      <label>{label}</label>
      {children}
      {hint && <p className="sn-field-hint" style={{ margin: '5px 0 0' }}>{hint}</p>}
    </div>
  )
}

/**
 * `busy` blocks every way out (backdrop, Escape, the close button) while a
 * save is in flight, so it never loses the place to report its result.
 */
export function Drawer({ eyebrow, title, subtitle, onClose, footer, children, busy = false }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  return (
    <>
      <div className="sn-drawer-backdrop" onClick={() => { if (!busy) onClose() }} />
      <aside className="sn-drawer" role="dialog" aria-modal="true" aria-labelledby="sn-drawer-title">
        <header className="sn-drawer-head">
          <div style={{ minWidth: 0 }}>
            {eyebrow && <span className="sn-drawer-eyebrow">{eyebrow}</span>}
            <h2 id="sn-drawer-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="sn-iconbtn" onClick={onClose} disabled={busy} title={busy ? 'جارٍ الحفظ…' : 'إغلاق'} aria-label="إغلاق">
            <X size={16} />
          </button>
        </header>
        <div className="sn-drawer-body">{children}</div>
        {footer && <footer className="sn-drawer-foot">{footer}</footer>}
      </aside>
    </>
  )
}

export function ErrorBar({ error }) {
  if (!error) return null
  return (
    <div className="sn-drawer-error" role="alert">
      <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
      {error}
    </div>
  )
}
