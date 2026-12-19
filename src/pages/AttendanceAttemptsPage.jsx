// «محاولات الحضور» — every check-in/check-out attempt and what the server made
// of it. HR and admins only: in monitoring mode this is the one place the
// geographic results are visible (decision D13), and the place to judge
// whether a location's radius and accuracy tolerance are set right.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Search, X, Radar } from 'lucide-react'
import Button from '../components/ui/Button'
import api from '../services/api'
import { formError } from '../components/ui/sideDrawerForm'
import { damascusToday } from '../utils/attendanceCapture'
import { liteWorkLocations } from '../components/workLocations/api'

const GEO_TONES = {
  inside: ['var(--c-approved)', 'var(--c-approved-bg)'],
  outside: ['var(--c-rejected)', 'var(--c-rejected-bg)'],
  uncertain: ['var(--c-pending)', 'var(--c-pending-bg)'],
  unavailable: ['var(--c-pending)', 'var(--c-pending-bg)'],
  not_checked: ['var(--c-text-3)', 'var(--c-surface-2)'],
}

const STATUS_TONES = {
  auto_accepted: ['var(--c-approved)', 'var(--c-approved-bg)'],
  exception_approved: ['var(--c-approved)', 'var(--c-approved-bg)'],
  geo_rejected: ['var(--c-rejected)', 'var(--c-rejected-bg)'],
  finally_rejected: ['var(--c-rejected)', 'var(--c-rejected-bg)'],
  rule_rejected: ['var(--c-text-2)', 'var(--c-surface-2)'],
  location_unverified: ['var(--c-pending)', 'var(--c-pending-bg)'],
  pending_review: ['var(--c-primary)', 'var(--c-primary-light)'],
  withdrawn: ['var(--c-text-3)', 'var(--c-surface-2)'],
}

const SOURCE_LABELS = { app: 'التطبيق', web: 'المتصفح', legacy_record: 'إصدار قديم', legacy_sync: 'إصدار قديم (مزامنة)' }

const COLS = ['الموظف', 'الوقت', 'النوع', 'النتيجة الجغرافية', 'المسافة / النطاق', 'الدقة / الحد', 'الحالة', 'المصدر']

const filterInput = {
  height: 38, padding: '0 10px', borderRadius: 4, background: 'var(--c-card)', border: '1px solid var(--c-border)',
  fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, outline: 'none', direction: 'rtl',
}

function Chip({ tones, children }) {
  const [color, bg] = tones ?? ['var(--c-text-2)', 'var(--c-surface-2)']
  return (
    <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 2, fontSize: 12, fontWeight: 800, color, background: bg, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  )
}

function fmtTime(value) {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleString('ar-SY', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Damascus' })
  } catch {
    return value
  }
}

const metres = v => (v == null ? '—' : `${Math.round(v)} م`)

export default function AttendanceAttemptsPage() {
  const today = damascusToday()
  const [filters, setFilters] = useState({ from: today, to: today, status: '', geo_status: '', type: '', work_location_id: '', search: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [locations, setLocations] = useState([])
  const reqRef = useRef(0)

  const set = (key, value) => { setFilters(f => ({ ...f, [key]: value })); setPage(1) }

  const load = useCallback(async () => {
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const params = { page, per_page: 25 }
      for (const [k, v] of Object.entries(filters)) if (v) params[k] = v
      const res = await api.get('/attendance/attempts', { params })
      if (reqId === reqRef.current) setData(res.data)
    } catch (e) {
      if (reqId === reqRef.current) { setData(null); setError(formError(e)) }
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [filters, page])

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  useEffect(() => { liteWorkLocations().then(setLocations).catch(() => {}) }, [])

  useEffect(() => {
    window.addEventListener('topbar:refresh', load)
    return () => window.removeEventListener('topbar:refresh', load)
  }, [load])

  const labels = data?.labels ?? { status: {}, geo_status: {}, geo_reason: {} }
  const rows = data?.attempts?.data ?? []
  const byGeo = data?.summary?.by_geo_status ?? {}
  const total = Object.values(byGeo).reduce((a, b) => a + Number(b), 0)

  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 28px) 48px', maxWidth: 1300, margin: '0 auto' }}>
      <div style={{ marginBottom: 18 }}>
        <h1 style={{ margin: '0 0 5px', fontSize: 26, fontWeight: 800, color: 'var(--c-text)', letterSpacing: -0.5 }}>محاولات الحضور</h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.6, maxWidth: 760 }}>
          كل محاولة تسجيل حضور أو انصراف ونتيجة التحقق من موقعها، مقبولة كانت أم لا. في وضع المراقبة التجريبية تظهر النتائج هنا فقط، وتساعد على ضبط نطاق كل مكان عمل والحد المقبول لدقة الموقع.
        </p>
      </div>

      {/* Geographic summary of the filtered period */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        {[['', 'الكل', total], ...['inside', 'outside', 'uncertain', 'unavailable', 'not_checked'].map(g => [g, labels.geo_status[g] ?? g, Number(byGeo[g] ?? 0)])]
          .map(([key, label, count]) => {
            const on = filters.geo_status === key
            return (
              <button key={key || 'all'} onClick={() => set('geo_status', key)} style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 110,
                padding: '10px 14px', borderRadius: 6, cursor: 'pointer', fontFamily: 'var(--font-sans)',
                border: on ? '2px solid var(--c-primary)' : '1px solid var(--c-border)', background: 'var(--c-card)',
              }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--c-text)' }}>{count}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)' }}>{label}</span>
              </button>
            )
          })}
      </div>

      <div style={{ background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, overflow: 'hidden', boxShadow: 'var(--sh-card)' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--c-border)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)' }}>من</label>
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={e => set('from', e.target.value)} style={filterInput} />
          <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)' }}>إلى</label>
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={e => set('to', e.target.value)} style={filterInput} />
          <select value={filters.status} onChange={e => set('status', e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">الحالة: الكل</option>
            {Object.entries(labels.status).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={filters.type} onChange={e => set('type', e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">النوع: الكل</option>
            <option value="check_in">حضور</option>
            <option value="check_out">انصراف</option>
          </select>
          <select value={filters.work_location_id} onChange={e => set('work_location_id', e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">مكان العمل: الكل</option>
            {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', insetInlineStart: 10, top: 12, color: 'var(--c-text-3)' }} />
            <input value={filters.search} onChange={e => set('search', e.target.value)} placeholder="بحث باسم الموظف" style={{ ...filterInput, width: 190, paddingInlineStart: 30 }} />
          </div>
          {(filters.status || filters.type || filters.work_location_id || filters.search || filters.geo_status) && (
            <Button variant="ghost" style={{ height: 38, fontSize: 12 }}
              onClick={() => { setFilters(f => ({ ...f, status: '', geo_status: '', type: '', work_location_id: '', search: '' })); setPage(1) }}>
              <X size={13} /> مسح
            </Button>
          )}
        </div>

        {error && (
          <div style={{ margin: 14, padding: '10px 12px', borderRadius: 4, background: 'var(--c-rejected-bg)', color: 'var(--c-rejected)', fontSize: 12.5, fontWeight: 700 }}>{error}</div>
        )}

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--c-surface)' }}>
                {COLS.map(c => (
                  <th key={c} style={{ padding: '11px 14px', textAlign: 'right', fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)', borderBottom: '1px solid var(--c-border)', whiteSpace: 'nowrap' }}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 && (
                <tr><td colSpan={COLS.length} style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--c-text-3)' }}>جارٍ التحميل…</td></tr>
              )}
              {!loading && rows.length === 0 && !error && (
                <tr><td colSpan={COLS.length} style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--c-text-3)' }}>
                  <Radar size={18} style={{ display: 'block', margin: '0 auto 6px' }} />
                  لا توجد محاولات في هذه الفترة.
                </td></tr>
              )}
              {rows.map(a => {
                const wl = a.work_location
                return (
                  <tr key={a.id} style={{ borderBottom: '1px solid var(--c-border)' }}>
                    <td style={{ padding: '10px 14px', minWidth: 170 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)' }}>{a.user?.name ?? '—'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>
                        {[a.user?.department, a.user?.section, a.user?.office].filter(Boolean).join(' / ') || '—'}
                      </div>
                      {wl?.name && <div style={{ fontSize: 11.5, color: 'var(--c-text-2)' }}>{wl.name}</div>}
                    </td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmtTime(a.attempted_at)}</td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5 }}>{a.type === 'check_in' ? 'حضور' : 'انصراف'}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <Chip tones={GEO_TONES[a.geo_status]}>{a.geo_status_label}</Chip>
                      {a.geo_reason_label && <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 3 }}>{a.geo_reason_label}</div>}
                      {a.is_mocked && <div style={{ fontSize: 11.5, color: 'var(--c-rejected)', marginTop: 3 }}>الجهاز أبلغ عن موقع وهمي</div>}
                    </td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}>{metres(a.distance_m)} / {metres(wl?.radius_m)}</td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}>
                      {metres(a.accuracy_m)} / {metres(wl?.max_accuracy_m)}
                      {a.fix_age_s != null && <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>عمر القراءة {a.fix_age_s} ث</div>}
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <Chip tones={STATUS_TONES[a.status]}>{a.status_label}</Chip>
                      {a.rule_error && <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 3, maxWidth: 220 }}>{a.rule_error}</div>}
                      <div style={{ fontSize: 11, color: 'var(--c-text-3)', marginTop: 3 }}>{a.geo_mode_label}</div>
                    </td>
                    <td style={{ padding: '10px 14px', fontSize: 12, color: 'var(--c-text-2)', whiteSpace: 'nowrap' }}>
                      {SOURCE_LABELS[a.source] ?? a.source}
                      {a.app_version && <div style={{ fontSize: 11, color: 'var(--c-text-3)' }}>{a.app_version}</div>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {data?.attempts?.last_page > 1 && (
          <div style={{ display: 'flex', gap: 8, padding: '12px 20px', alignItems: 'center', borderTop: '1px solid var(--c-border)' }}>
            <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ height: 32 }}>السابق</Button>
            <span style={{ fontSize: 12, color: 'var(--c-text-2)' }}>{data.attempts.current_page} / {data.attempts.last_page}</span>
            <Button variant="ghost" disabled={page >= data.attempts.last_page} onClick={() => setPage(p => p + 1)} style={{ height: 32 }}>التالي</Button>
          </div>
        )}
      </div>
    </div>
  )
}
