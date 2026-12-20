import { useId } from 'react'
import { X } from 'lucide-react'

/**
 * The centred form modal: icon tile, title and subtitle, a scrolling body and
 * a footer of actions. `busy` blocks the backdrop and the close button while a
 * request is in flight; `lockBackdrop` blocks only the backdrop (a nested step
 * is open). Escape stays with the caller, which already owns it.
 */
export default function FormDialog({
  icon: Icon, tone = 'sage', title, subtitle, onClose, busy = false,
  width = 520, footer, children, role = 'dialog', lockBackdrop = false,
}) {
  const titleId = useId()
  return (
    <div className="sn-overlay" style={{ zIndex: 60 }} onMouseDown={e => { if (e.target === e.currentTarget && !busy && !lockBackdrop) onClose() }}>
      <div
        className="sn-dialog sn-formdialog" role={role} aria-modal="true" aria-labelledby={titleId}
        style={{ width: `min(${width}px, 100%)` }}
      >
        <div className="sn-formdialog-head">
          {Icon && <span className={`sn-tile sn-tone-${tone}`} aria-hidden="true"><Icon size={18} /></span>}
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 id={titleId}>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="sn-iconbtn" onClick={onClose} disabled={busy} title="إغلاق" aria-label="إغلاق">
            <X size={16} />
          </button>
        </div>
        <div className="sn-formdialog-body">{children}</div>
        {footer && <div className="sn-formdialog-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function DialogField({ label, required, error, hint, children, style }) {
  return (
    <div className="sn-field" style={style}>
      {label && <label>{label}{required && <span className="sn-req">*</span>}</label>}
      {children}
      {error && <div className="sn-field-error">{error}</div>}
      {!error && hint && <div className="sn-field-hint">{hint}</div>}
    </div>
  )
}
