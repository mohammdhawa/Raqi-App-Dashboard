import { Link } from 'react-router-dom'
import { initialsOf } from './sunaaMeta'

/**
 * SUNAA building blocks. The styling lives in index.css (`.sn-*`), so these
 * stay thin and pages can mix them with their own markup.
 */

export function Card({ title, subtitle, action, pad = true, className = '', children, ...rest }) {
  const head = (title || action) && (
    <CardHead title={title} subtitle={subtitle} action={action} />
  )
  return (
    <section className={`sn-card ${pad ? 'is-pad' : ''} ${className}`} {...rest}>
      {pad ? head : head && <div className="sn-cardtop">{head}</div>}
      {children}
    </section>
  )
}

export function CardHead({ title, subtitle, action }) {
  return (
    <div className="sn-cardhead">
      <div style={{ minWidth: 0 }}>
        {title && <h2>{title}</h2>}
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function IconTile({ icon: Icon, tone = 'sage', size = 18 }) {
  return (
    <span className={`sn-tile sn-tone-${tone}`} aria-hidden="true">
      <Icon size={size} strokeWidth={1.8} />
    </span>
  )
}

/** A figure with its label and a tinted icon; a link when `to` is given. */
export function MetricCard({ label, value, sub, icon, tone = 'sage', to, loading }) {
  const text = typeof value === 'string' && !/^[\d.+\-—%:]+$/.test(value)
  const body = (
    <>
      <div style={{ minWidth: 0 }}>
        <label>{label}</label>
        {loading
          ? <span className="sn-skel" style={{ width: 54, height: 30, marginTop: 6 }} />
          : <b className={text ? 'is-text' : ''}>{value ?? '—'}</b>}
        {sub && !loading && <small>{sub}</small>}
      </div>
      {icon && <IconTile icon={icon} tone={tone} />}
    </>
  )
  return to
    ? <Link to={to} className="sn-metric">{body}</Link>
    : <div className="sn-metric">{body}</div>
}

const PILL_TONES = {
  sage: 'sn-tone-sage', sand: 'sn-tone-sand', sky: 'sn-tone-sky', rose: 'sn-tone-rose', lav: 'sn-tone-lav',
}

export function StatusPill({ tone = 'sage', children }) {
  return <span className={`sn-pill ${PILL_TONES[tone] ?? PILL_TONES.sage}`}>{children}</span>
}

export function Avatar({ name, tone = 'sage', size }) {
  return (
    <span
      className={`sn-avatar sn-tone-${tone}`}
      style={size ? { width: size, height: size, fontSize: size * 0.35 } : undefined}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  )
}
