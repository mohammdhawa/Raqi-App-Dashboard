import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area,
  CartesianGrid, XAxis, YAxis, Tooltip,
} from 'recharts'
import api from '../../services/api'
import { Card, StatusPill } from '../ui/sunaa'
import { DOC_STATUS } from '../ui/sunaaMeta'
import { arCount } from '../../utils/arabic'

/**
 * The admin half of the home page: company-wide document activity, status,
 * recent documents and headcount per department.
 *
 * Its endpoints sit behind `dashboard.view`, which only admins hold, so the
 * home page mounts it for admins alone — and loads it as a separate chunk, so
 * nobody else downloads the charting library.
 */

const RANGES = [
  { value: '7d', label: 'آخر ٧ أيام' },
  { value: '30d', label: 'آخر ٣٠ يوماً' },
  { value: '90d', label: 'آخر ٩٠ يوماً' },
]

const SERIES = [
  { key: 'submitted', label: 'مرسلة', color: 'var(--c-chart-1)', width: 2.6 },
  { key: 'approved', label: 'معتمدة', color: 'var(--c-chart-2)', width: 2 },
  { key: 'rejected', label: 'مرفوضة', color: 'var(--c-chart-3)', width: 1.5 },
]

const STATUS_SLICES = [
  { key: 'approved', label: 'معتمدة', color: '#397457' },
  { key: 'pending', label: 'قيد الاعتماد', color: '#d4b77c' },
  { key: 'rejected', label: 'مرفوضة', color: '#c48677' },
]

// Axis dates as the design sets them: "18 NOV".
function axisDate(value) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }).toUpperCase()
}

function longDate(value) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })
}

function Empty({ height, children }) {
  return (
    <div style={{
      height, borderRadius: 'var(--r-md)', background: 'var(--c-surface)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 12.5, color: 'var(--c-text-3)',
    }}>
      {children}
    </div>
  )
}

function Legend() {
  return (
    <div style={{ display: 'flex', gap: 15, flexWrap: 'wrap', marginTop: 6 }}>
      {SERIES.map(s => (
        <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--c-text-3)' }}>
          <i style={{ width: 8, height: 8, borderRadius: '50%', background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  )
}

function ActivityChart({ data }) {
  return (
    <div dir="ltr" style={{ height: 180 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
          <defs>
            <linearGradient id="sn-activity-shade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--c-chart-fill)" stopOpacity={0.23} />
              <stop offset="1" stopColor="var(--c-chart-fill)" stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--c-border)" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="date" tickFormatter={axisDate} minTickGap={36}
            tick={{ fontSize: 10, fill: 'var(--c-text-3)', fontFamily: 'var(--font-mono)' }}
            axisLine={false} tickLine={false}
          />
          <YAxis
            allowDecimals={false} width={40}
            tick={{ fontSize: 10, fill: 'var(--c-text-3)', fontFamily: 'var(--font-mono)' }}
            axisLine={false} tickLine={false}
          />
          <Tooltip
            labelFormatter={longDate}
            contentStyle={{
              direction: 'rtl', textAlign: 'right', borderRadius: 8, fontSize: 12,
              background: 'var(--c-card)', border: '1px solid var(--c-border)', color: 'var(--c-text)',
            }}
            cursor={{ stroke: 'var(--c-border-strong)' }}
          />
          {SERIES.map(s => (
            <Area
              key={s.key} type="monotone" dataKey={s.key} name={s.label}
              stroke={s.color} strokeWidth={s.width}
              fill={s.key === 'submitted' ? 'url(#sn-activity-shade)' : 'none'}
              dot={false} activeDot={{ r: 3.5 }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

function StatusDonut({ counts }) {
  const total = STATUS_SLICES.reduce((n, s) => n + counts[s.key], 0)
  // Slices with a hairline of the card colour between them.
  let at = 0
  const stops = []
  for (const s of STATUS_SLICES) {
    const share = total ? (counts[s.key] / total) * 100 : 0
    if (share <= 0) continue
    const gap = share > 2 ? 0.8 : 0
    stops.push(`${s.color} ${at}% ${at + share - gap}%`, `var(--c-card) ${at + share - gap}% ${at + share}%`)
    at += share
  }
  const background = total
    ? `conic-gradient(from 12deg, ${stops.join(', ')})`
    : 'var(--c-surface-2)'

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-evenly', gap: 16, padding: '12px 0', flexWrap: 'wrap' }}>
      <div
        role="img"
        aria-label={STATUS_SLICES.map(s => `${s.label}: ${counts[s.key]}`).join('، ')}
        style={{ width: 145, height: 145, borderRadius: '50%', position: 'relative', display: 'grid', placeItems: 'center', flex: 'none', background }}
      >
        <span style={{ position: 'absolute', inset: 14, borderRadius: '50%', background: 'var(--c-card)' }} />
        <span style={{ position: 'relative', textAlign: 'center' }}>
          <b style={{ display: 'block', font: '600 29px/1.2 var(--font-mono)', color: 'var(--c-ink)' }}>{total}</b>
          <small style={{ fontSize: 11, color: 'var(--c-text-3)' }}>{total === 1 ? 'مستند' : 'مستنداً'}</small>
        </span>
      </div>
      <div style={{ flex: 1, minWidth: 140, maxWidth: 180 }}>
        {STATUS_SLICES.map((s, i) => (
          <div key={s.key} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '9px 0',
            borderBottom: i < STATUS_SLICES.length - 1 ? '1px solid var(--c-border)' : 0,
          }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5 }}>
              <i style={{ width: 8, height: 8, borderRadius: '50%', background: s.color }} />
              {s.label}
            </span>
            <b className="num" style={{ fontSize: 14, fontWeight: 650 }}>{counts[s.key]}</b>
          </div>
        ))}
      </div>
    </div>
  )
}

function RecentDocuments({ docs, loading }) {
  const navigate = useNavigate()
  if (loading) {
    return (
      <div style={{ padding: '0 18px 16px', display: 'grid', gap: 12 }}>
        {[0, 1, 2, 3].map(i => <span key={i} className="sn-skel" style={{ height: 34 }} />)}
      </div>
    )
  }
  if (docs.length === 0) {
    return <div style={{ padding: '0 18px 18px' }}><Empty height={120}>لا توجد مستندات حديثة بعد</Empty></div>
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="sn-table is-dense">
        <thead>
          <tr><th>المستند</th><th>المرسل</th><th>الحالة</th></tr>
        </thead>
        <tbody>
          {docs.map(doc => {
            const status = DOC_STATUS[doc.status] ?? DOC_STATUS.pending
            return (
              <tr key={doc.id} className="is-link" onClick={() => navigate(`/admin/documents?search=${encodeURIComponent(doc.title ?? '')}`)}>
                <td>
                  <div className="sn-titlecell">
                    <b>
                      <Link to={`/admin/documents?search=${encodeURIComponent(doc.title ?? '')}`} onClick={e => e.stopPropagation()} style={{ color: 'inherit', textDecoration: 'none' }}>
                        {doc.title}
                      </Link>
                    </b>
                    <small className="num" style={{ textAlign: 'right', letterSpacing: 0.25 }}>DOC–{doc.id}</small>
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{doc.submittedBy ?? '—'}</td>
                <td><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// Headcount per department as horizontal bars, largest first: a dozen Arabic
// department names under a column chart's axis overlap into a strip.
function StaffBars({ rows }) {
  const sorted = [...rows].sort((x, y) => (y.userCount ?? 0) - (x.userCount ?? 0))
  const max = Math.max(1, ...sorted.map(r => r.userCount ?? 0))
  return (
    <div style={{ display: 'grid', gap: 16, marginTop: 4 }}>
      {sorted.map(row => {
        const count = row.userCount ?? 0
        return (
          <div key={row.id ?? row.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 115px) 1fr 30px', gap: 10, alignItems: 'center', fontSize: 12.5 }}>
            <span title={row.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</span>
            <span style={{ height: 7, background: 'var(--c-surface-2)', borderRadius: 9, overflow: 'hidden' }}>
              <span style={{
                display: 'block', height: '100%', borderRadius: 9, background: 'var(--c-bar)',
                // A non-empty department always shows a sliver.
                width: count > 0 ? `max(4px, ${(count / max) * 100}%)` : 0,
              }} />
            </span>
            <b className="num" style={{ textAlign: 'left' }}>{count}</b>
          </div>
        )
      })}
    </div>
  )
}

export default function AdminOverview() {
  const [range, setRange] = useState('30d')
  const [statusBreakdown, setStatusBreakdown] = useState(null)
  const [activity, setActivity] = useState([])
  const [activityLoading, setActivityLoading] = useState(true)
  const [recentDocs, setRecentDocs] = useState([])
  const [staffDistribution, setStaffDistribution] = useState([])
  const [loading, setLoading] = useState(true)
  // Bumped by the topbar refresh button to fetch everything again. Loading
  // flags are raised by whoever starts a fetch, so the effects below only set
  // state once a response is back.
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    Promise.allSettled([
      api.get('/admin/dashboard/documents/status-breakdown'),
      api.get('/admin/dashboard/documents/recent', { params: { limit: 5 } }),
      api.get('/admin/dashboard/departments/staff-distribution'),
    ]).then(([statusRes, recentRes, staffRes]) => {
      if (!live) return
      setStatusBreakdown(statusRes.status === 'fulfilled' ? statusRes.value.data : null)
      setRecentDocs(recentRes.status === 'fulfilled' ? (recentRes.value.data?.documents ?? []) : [])
      setStaffDistribution(staffRes.status === 'fulfilled' ? (staffRes.value.data?.departments ?? []) : [])
      setLoading(false)
    })
    return () => { live = false }
  }, [reload])

  useEffect(() => {
    let live = true
    api.get('/admin/dashboard/documents/activity', { params: { range } })
      .then(res => res.data?.data ?? [], () => [])
      .then(rows => {
        if (!live) return
        setActivity(rows)
        setActivityLoading(false)
      })
    return () => { live = false }
  }, [range, reload])

  useEffect(() => {
    const refresh = () => {
      setLoading(true)
      setActivityLoading(true)
      setReload(n => n + 1)
    }
    window.addEventListener('topbar:refresh', refresh)
    return () => window.removeEventListener('topbar:refresh', refresh)
  }, [])

  const counts = {
    pending: statusBreakdown?.pending ?? 0,
    approved: statusBreakdown?.approved ?? 0,
    rejected: statusBreakdown?.rejected ?? 0,
  }
  const staffTotal = staffDistribution.reduce((n, d) => n + (d.userCount ?? 0), 0)

  return (
    <>
      <div className="grid grid-cols-1 xl:grid-cols-[1.8fr_1fr] gap-3.5">
        <Card
          title="نشاط المستندات"
          subtitle="المستندات المرسلة والمعتمدة والمرفوضة"
          action={(
            <select
              className="sn-select" value={range} aria-label="الفترة"
              onChange={e => { setActivityLoading(true); setRange(e.target.value) }}
            >
              {RANGES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          )}
        >
          {activityLoading
            ? <span className="sn-skel" style={{ height: 180 }} />
            : activity.length === 0
              ? <Empty height={180}>لا يوجد نشاط مسجّل خلال هذه الفترة</Empty>
              : <ActivityChart data={activity} />}
          <Legend />
        </Card>

        <Card title="حالة المستندات" subtitle="إجمالي المستندات في النظام">
          {loading
            ? <span className="sn-skel" style={{ height: 170 }} />
            : <StatusDonut counts={counts} />}
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.8fr_1fr] gap-3.5" style={{ marginTop: 14 }}>
        <Card
          pad={false}
          title="آخر المستندات"
          action={<Link to="/admin/documents" className="sn-link">كل المستندات<ChevronLeft size={15} /></Link>}
        >
          <RecentDocuments docs={recentDocs} loading={loading} />
        </Card>

        <Card
          title="توزيع الموظفين"
          subtitle={!loading && staffDistribution.length > 0
            ? `${arCount(staffTotal, ['موظف واحد', 'موظفان', 'موظفين', 'موظفاً'])} موزّعين على ${arCount(staffDistribution.length, ['إدارة واحدة', 'إدارتين', 'إدارات', 'إدارة'])}`
            : null}
        >
          {loading
            ? <div style={{ display: 'grid', gap: 16 }}>{[0, 1, 2, 3, 4].map(i => <span key={i} className="sn-skel" style={{ height: 14 }} />)}</div>
            : staffDistribution.length === 0
              ? <Empty height={160}>لا توجد بيانات إدارات بعد</Empty>
              : <StaffBars rows={staffDistribution} />}
        </Card>
      </div>
    </>
  )
}
