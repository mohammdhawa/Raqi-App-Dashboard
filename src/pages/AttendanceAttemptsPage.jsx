// «محاولات الحضور» — every check-in/check-out attempt and what the server made
// of it. HR and admins only: in monitoring mode this is the one place the
// geographic results are visible (decision D13), and the place to judge
// whether a location's radius and accuracy tolerance are set right.

import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Radar, AlertTriangle } from 'lucide-react'
import Button from '../components/ui/Button'
import api from '../services/api'
import { formError } from '../components/ui/sideDrawerForm'
import { damascusToday } from '../utils/attendanceCapture'
import { liteWorkLocations } from '../components/workLocations/api'
import {
  Page, PageHeader, Toolbar, SearchField, FilterSelect, Tabs, TableCard, TableFoot,
  EmptyState, PersonCell, SkeletonRows,
} from '../components/ui/page'

const GEO_TONES = {
  inside: 'sage', outside: 'rose', uncertain: 'sand', unavailable: 'sand', not_checked: 'muted',
}

const STATUS_TONES = {
  auto_accepted: 'sage',
  exception_approved: 'sage',
  geo_rejected: 'rose',
  finally_rejected: 'rose',
  rule_rejected: 'muted',
  location_unverified: 'sand',
  pending_review: 'sky',
  withdrawn: 'muted',
}

const GEO_KEYS = ['inside', 'outside', 'uncertain', 'unavailable', 'not_checked']

const SOURCE_LABELS = { app: 'التطبيق', web: 'المتصفح', legacy_record: 'إصدار قديم', legacy_sync: 'إصدار قديم (مزامنة)' }

const COLS = ['الموظف', 'الوقت', 'النوع', 'مكان العمل', 'المسافة / النطاق', 'النتيجة الجغرافية', 'الحالة', 'المصدر']

function Chip({ tone, children }) {
  return <span className={`sn-pill sn-tone-${tone ?? 'muted'}`}>{children}</span>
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
  const page_ = data?.attempts
  const rows = page_?.data ?? []
  const byGeo = data?.summary?.by_geo_status ?? {}
  const total = Object.values(byGeo).reduce((a, b) => a + Number(b), 0)
  const anyFilter = Boolean(filters.status || filters.type || filters.work_location_id || filters.search || filters.geo_status)

  return (
    <Page>
      <PageHeader
        title="محاولات الحضور"
        subtitle="كل محاولة تسجيل حضور أو انصراف ونتيجة التحقق من موقعها، مقبولة كانت أم لا. في وضع المراقبة التجريبية تظهر النتائج هنا فقط، وتساعد على ضبط نطاق كل مكان عمل والحد المقبول لدقة الموقع."
      />

      <Toolbar>
        <SearchField value={filters.search} onChange={v => set('search', v)} placeholder="ابحث باسم الموظف" label="بحث باسم الموظف" />
        <FilterSelect label="الحالة" value={filters.status} onChange={v => set('status', v)}>
          <option value="">كل الحالات</option>
          {Object.entries(labels.status).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </FilterSelect>
        <FilterSelect label="النوع" value={filters.type} onChange={v => set('type', v)}>
          <option value="">كل الأنواع</option>
          <option value="check_in">حضور</option>
          <option value="check_out">انصراف</option>
        </FilterSelect>
        <FilterSelect label="مكان العمل" value={filters.work_location_id} onChange={v => set('work_location_id', v)}>
          <option value="">كل أماكن العمل</option>
          {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </FilterSelect>
        <div className="sn-range" aria-label="الفترة">
          <input type="date" className="sn-date" value={filters.from} max={filters.to || undefined} onChange={e => set('from', e.target.value)} aria-label="من" />
          <span>—</span>
          <input type="date" className="sn-date" value={filters.to} min={filters.from || undefined} onChange={e => set('to', e.target.value)} aria-label="إلى" />
        </div>
        {anyFilter && (
          <Button variant="ghost"
            onClick={() => { setFilters(f => ({ ...f, status: '', geo_status: '', type: '', work_location_id: '', search: '' })); setPage(1) }}>
            <X size={14} /> مسح الفلاتر
          </Button>
        )}
      </Toolbar>

      <TableCard
        title="المحاولات المسجّلة"
        subtitle={loading && !data ? ' ' : `${total.toLocaleString('ar-EG')} محاولة في الفترة`}
        action={(
          /* Geographic summary of the filtered period — also the geo filter */
          <Tabs
            label="النتيجة الجغرافية" value={filters.geo_status} onChange={v => set('geo_status', v)}
            items={[
              { value: '', label: 'الكل', count: data ? total : undefined },
              ...GEO_KEYS.map(g => ({ value: g, label: labels.geo_status[g] ?? g, count: data ? Number(byGeo[g] ?? 0) : undefined })),
            ]}
          />
        )}
        banner={error && <div className="sn-banner is-error"><AlertTriangle size={14} />{error}</div>}
        footer={rows.length > 0 && (
          <TableFoot
            shown={rows.length} total={page_?.total}
            page={page_?.current_page ?? page} lastPage={page_?.last_page ?? 1} onPage={setPage}
          />
        )}
      >
        {!loading && rows.length === 0 && !error ? (
          <EmptyState icon={Radar} title="لا توجد محاولات في هذه الفترة" />
        ) : (
          <table className="sn-table">
            <thead><tr>{COLS.map(c => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {loading && rows.length === 0 && <SkeletonRows cols={COLS.length} />}
              {rows.map(a => {
                const wl = a.work_location
                return (
                  <tr key={a.id}>
                    <td>
                      <PersonCell
                        name={a.user?.name}
                        sub={[a.user?.department, a.user?.section, a.user?.office].filter(Boolean).join(' / ') || '—'}
                      />
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtTime(a.attempted_at)}</td>
                    <td>{a.type === 'check_in' ? 'حضور' : 'انصراف'}</td>
                    <td>{wl?.name ?? <span className="sn-muted">—</span>}</td>
                    <td>
                      <div className="sn-titlecell" style={{ whiteSpace: 'nowrap' }}>
                        <b style={{ fontWeight: 600 }}>{metres(a.distance_m)} / {metres(wl?.radius_m)}</b>
                        <small title="دقة الموقع / الحد المقبول">الدقة {metres(a.accuracy_m)} / {metres(wl?.max_accuracy_m)}</small>
                        {a.fix_age_s != null && <small>عمر القراءة {a.fix_age_s} ث</small>}
                      </div>
                    </td>
                    <td>
                      <div className="sn-cellstack">
                        <Chip tone={GEO_TONES[a.geo_status]}>{a.geo_status_label}</Chip>
                        {a.geo_reason_label && <small>{a.geo_reason_label}</small>}
                        {a.is_mocked && <small className="is-error">الجهاز أبلغ عن موقع وهمي</small>}
                      </div>
                    </td>
                    <td>
                      <div className="sn-cellstack">
                        <Chip tone={STATUS_TONES[a.status]}>{a.status_label}</Chip>
                        {a.rule_error && <small style={{ maxWidth: 220 }}>{a.rule_error}</small>}
                        <small>{a.geo_mode_label}</small>
                      </div>
                    </td>
                    <td>
                      <div className="sn-titlecell" style={{ whiteSpace: 'nowrap' }}>
                        <b style={{ fontWeight: 500 }}>{SOURCE_LABELS[a.source] ?? a.source}</b>
                        {a.app_version && <small className="mono">{a.app_version}</small>}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </TableCard>
    </Page>
  )
}
