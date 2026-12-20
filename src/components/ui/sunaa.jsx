import { useId } from 'react'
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
  const text = typeof value === 'string' && !/^[\d.,+\-—%:]+$/.test(value)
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

/**
 * The design's map drawing: city blocks, a road and a work-location ring. It is
 * decoration only (aria-hidden) and shows no real place; screens that know the
 * coordinates use the Leaflet map (workLocations/LocationMap) instead.
 */
export function MapArt({ height = 260 }) {
  const id = useId().replace(/:/g, '')
  return (
    <div className="sn-mapart" style={{ height }} aria-hidden="true">
      <svg viewBox="0 0 750 350" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id={`lots-${id}`} width="70" height="52" patternUnits="userSpaceOnUse" patternTransform="rotate(-15)">
            <rect width="70" height="52" fill="var(--c-surface)" />
            <rect x="4" y="4" width="27" height="42" rx="3" fill="var(--c-border)" />
            <rect x="36" y="5" width="27" height="18" rx="2" fill="var(--c-border)" />
            <rect x="36" y="28" width="27" height="16" rx="2" fill="var(--c-border)" />
          </pattern>
        </defs>
        <rect width="750" height="350" fill={`url(#lots-${id})`} />
        <path d="M-20 183Q170 90 335 167T770 108M430 -30q-80 205 30 415" stroke="var(--c-card)" strokeWidth="18" fill="none" />
        <path d="M-20 183Q170 90 335 167T770 108" stroke="#c8aa70" strokeWidth="2" fill="none" />
        <circle cx="390" cy="160" r="72" fill="#6b9b7830" stroke="#689774" strokeWidth="2" strokeDasharray="5 5" />
        <circle cx="390" cy="160" r="12" fill="#387050" stroke="white" strokeWidth="4" />
      </svg>
    </div>
  )
}
