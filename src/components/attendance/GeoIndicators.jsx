// The geographic indicators the server adds to the daily and monthly reports
// for reviewers (admin / HR) — `report.geo`. Absent for managers (D13), in
// which case nothing renders. Every figure counts distinct employees.

import { Link } from 'react-router-dom'
import { MapPinCheck, MapPinX, Hourglass, BadgeCheck, Ban, UserX } from 'lucide-react'

const TILES = [
  { key: 'checked_in_inside', label: 'حضور داخل النطاق', icon: MapPinCheck, tone: 'sage' },
  { key: 'checked_out_inside', label: 'انصراف داخل النطاق', icon: MapPinCheck, tone: 'sage' },
  { key: 'geo_refused', label: 'محاولات رُفضت جغرافياً', icon: MapPinX, tone: 'rose', to: '/admin/attendance/attempts' },
  { key: 'pending_justifications', label: 'تبريرات قيد المراجعة', icon: Hourglass, tone: 'sand', to: '/admin/attendance/justifications' },
  { key: 'approved_exceptions', label: 'استثناءات معتمدة', icon: BadgeCheck, tone: 'sky' },
  { key: 'rejected_justifications', label: 'تبريرات مرفوضة', icon: Ban, tone: 'rose' },
  { key: 'absent_pending_justification', label: 'غائبون بانتظار تبرير', icon: UserX, tone: 'sand', daily: true },
]

export default function GeoIndicators({ geo, daily = false }) {
  if (!geo) return null
  const tiles = TILES.filter(t => (daily || !t.daily) && geo[t.key] !== undefined)

  return (
    <section className="sn-card is-pad sn-geo" aria-label="مؤشرات التحقق الجغرافي">
      <div className="sn-cardhead">
        <div>
          <h2>التحقق الجغرافي</h2>
          <p>عدد الموظفين في كل حالة</p>
        </div>
      </div>
      <div className="sn-geogrid">
        {tiles.map(t => {
          const Icon = t.icon
          const body = (
            <>
              <span className={`sn-tile sn-tone-${t.tone}`} aria-hidden="true"><Icon size={16} /></span>
              <div style={{ minWidth: 0 }}>
                <b className="num">{geo[t.key]}</b>
                <small>{t.label}</small>
              </div>
            </>
          )
          return t.to
            ? <Link key={t.key} to={t.to} className="sn-geostat is-link">{body}</Link>
            : <div key={t.key} className="sn-geostat">{body}</div>
        })}
      </div>
    </section>
  )
}
