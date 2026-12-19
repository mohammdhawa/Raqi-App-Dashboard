// The geographic indicators the server adds to the daily and monthly reports
// for reviewers (admin / HR) — `report.geo`. Absent for managers (D13), in
// which case nothing renders. Every figure counts distinct employees.

import { Link } from 'react-router-dom'
import { MapPinCheck, MapPinX, Hourglass, BadgeCheck, Ban, UserX } from 'lucide-react'

const TILES = [
  { key: 'checked_in_inside', label: 'حضور داخل النطاق', icon: MapPinCheck, tone: 'var(--c-approved)' },
  { key: 'checked_out_inside', label: 'انصراف داخل النطاق', icon: MapPinCheck, tone: 'var(--c-approved)' },
  { key: 'geo_refused', label: 'محاولات رُفضت جغرافياً', icon: MapPinX, tone: 'var(--c-rejected)', to: '/admin/attendance/attempts' },
  { key: 'pending_justifications', label: 'تبريرات قيد المراجعة', icon: Hourglass, tone: 'var(--c-pending)', to: '/admin/attendance/justifications' },
  { key: 'approved_exceptions', label: 'استثناءات معتمدة', icon: BadgeCheck, tone: 'var(--c-primary)' },
  { key: 'rejected_justifications', label: 'تبريرات مرفوضة', icon: Ban, tone: 'var(--c-rejected)' },
  { key: 'absent_pending_justification', label: 'غائبون بانتظار تبرير', icon: UserX, tone: 'var(--c-pending)', daily: true },
]

export default function GeoIndicators({ geo, daily = false }) {
  if (!geo) return null
  const tiles = TILES.filter(t => (daily || !t.daily) && geo[t.key] !== undefined)

  return (
    <section aria-label="مؤشرات التحقق الجغرافي" style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--c-text-2)', marginBottom: 8 }}>
        التحقق الجغرافي
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
        {tiles.map(t => {
          const Icon = t.icon
          const body = (
            <>
              <Icon size={15} style={{ color: t.tone, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--c-text)', lineHeight: 1.1 }}>{geo[t.key]}</div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--c-text-2)' }}>{t.label}</div>
              </div>
            </>
          )
          const style = {
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 6,
            background: 'var(--c-card)', border: '1px solid var(--c-border)', textDecoration: 'none',
          }
          return t.to
            ? <Link key={t.key} to={t.to} style={style}>{body}</Link>
            : <div key={t.key} style={style}>{body}</div>
        })}
      </div>
    </section>
  )
}
