import { Fragment, useState, useEffect, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  MapPin, X, Fingerprint, ArrowRight, Camera, AlertTriangle, ShieldAlert, ShieldX,
} from 'lucide-react'
import api from '../services/api'
import {
  damascusToday, formatTime, formatDate, parseApiDate, readAttendanceError,
  readRejectionMessage, ATT_TZ,
} from '../utils/attendanceCapture'
import { isRejected, readRejection, REJECTION_COPY } from '../utils/attendanceRejection'
import { ToggleChip } from '../components/attendance/controls'
import Button from '../components/ui/Button'
import {
  Page, PageHeader, Toolbar, TableCard, TableFoot, EmptyState, TitleCell, SkeletonRows,
} from '../components/ui/page'

/** A `Y-m-d` query param, or '' — never trust a URL into a date input. */
function isoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : ''
}

function pickPage(data, keys) {
  for (const k of keys) {
    const v = data?.[k]
    if (v && Array.isArray(v.data)) return v
  }
  if (data && Array.isArray(data.data)) return data
  if (Array.isArray(data)) return { data, current_page: 1, last_page: 1, total: data.length }
  return { data: [], current_page: 1, last_page: 1, total: 0 }
}

const TYPE_META = {
  check_in:  { label: 'الحضور' },
  check_out: { label: 'الانصراف' },
}

/** YYYY-MM-DD bucket key in Damascus time, so a record never lands on the
 *  viewer's local day instead of the day it was actually recorded. */
function dayKey(value) {
  const d = parseApiDate(value)
  if (!d) return 'unknown'
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ATT_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d)
}

function groupByDay(records) {
  const groups = []
  const index = new Map()
  for (const r of records) {
    const key = dayKey(r.recorded_at)
    if (!index.has(key)) {
      const group = { key, records: [] }
      index.set(key, group)
      groups.push(group)
    }
    index.get(key).records.push(r)
  }
  return groups
}

function dayTitle(key, today, yesterday) {
  if (key === today) return 'اليوم'
  if (key === yesterday) return 'أمس'
  const d = new Date(`${key}T12:00:00`)
  return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })
}

function weekday(key) {
  const d = new Date(`${key}T12:00:00`)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ar-EG', { weekday: 'long' })
}

/**
 * The day's counted work hours, refused rows excluded.
 *
 * The backend counts none of a refused event — refusing a check-in refuses that
 * day's check-out with it — so summing every row here would show the employee
 * hours no report will ever agree with.
 */
function countedHours(records) {
  const total = records
    .filter(r => !isRejected(r) && r.type === 'check_out' && r.work_hours != null)
    .reduce((sum, r) => sum + Number(r.work_hours), 0)
  if (!total) return null
  const mins = Math.round(total * 60)
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`
}

/** What a day row shows: the records that stand, and a status for the pill. */
function readDay(group, today) {
  const standing = group.records.filter(r => !isRejected(r))
  const checkIn = standing.find(r => r.type === 'check_in') ?? null
  const checkOut = [...standing].reverse().find(r => r.type === 'check_out') ?? null
  const refused = group.records.filter(isRejected)
  let pill
  if (checkIn && checkOut) pill = { tone: 'sage', label: 'مكتمل' }
  else if (checkIn && group.key === today) pill = { tone: 'sky', label: 'قيد الدوام' }
  else if (checkIn) pill = { tone: 'sand', label: 'بدون انصراف' }
  else if (checkOut) pill = { tone: 'sand', label: 'بدون حضور' }
  else pill = { tone: 'rose', label: REJECTION_COPY.badge }
  return { checkIn, checkOut, refused, pill }
}

// ── Record links ────────────────────────────────────────────────────────────

function RecordLinks({ record }) {
  if (!record) return null
  return (
    <>
      {record.selfie_url && (
        <a className="sn-iconbtn" href={record.selfie_url} target="_blank" rel="noopener noreferrer"
          title={`صورة ${TYPE_META[record.type]?.label ?? 'التسجيل'}`} aria-label={`صورة ${TYPE_META[record.type]?.label ?? 'التسجيل'}`}>
          <Camera size={14} />
        </a>
      )}
      {record.latitude != null && record.longitude != null && (
        <a className="sn-iconbtn" href={`https://www.google.com/maps?q=${record.latitude},${record.longitude}`}
          target="_blank" rel="noopener noreferrer" title="عرض الموقع" aria-label="عرض موقع التسجيل على الخريطة">
          <MapPin size={14} />
        </a>
      )}
    </>
  )
}

function TimeCell({ record }) {
  if (!record) return '—'
  return (
    <span className="sn-timecell">
      {formatTime(record.recorded_at)}
      <RecordLinks record={record} />
    </span>
  )
}

// A refused attempt still belongs in the history — the employee was notified
// about it and has to be able to find it — but it must never look like a
// record that stands, so it sits under its day, struck through, with the reason.
function RefusedRow({ record, cols }) {
  const rejection = readRejection(record)
  return (
    <tr className="sn-subrow">
      <td colSpan={cols}>
        <div className="sn-refused">
          <ShieldX size={14} />
          <s>{TYPE_META[record.type]?.label ?? record.type} · {formatTime(record.recorded_at)}</s>
          <span>{readRejectionMessage(record)}</span>
          {rejection?.at && <small>{REJECTION_COPY.badge} — {formatDate(rejection.at)}</small>}
          <span className="sn-rowactions" style={{ marginInlineStart: 'auto' }}><RecordLinks record={record} /></span>
        </div>
      </td>
    </tr>
  )
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function MyAttendanceHistoryPage() {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState('')
  const [forbidden, setForbidden] = useState(false)

  // The query string is the single source of truth for every filter, not just
  // the initial one. An `attendance_rejected` notification deep-links here with
  // ?from=&to= set to the refused day, and React Router keeps this page mounted
  // when only the query changes — so reading these into state once would leave a
  // second notification showing the first one's date. Deriving them also means
  // clearing the filters clears the URL instead of stranding a stale query.
  const [urlParams, setUrlParams] = useSearchParams()
  const from = isoDate(urlParams.get('from'))
  const to = isoDate(urlParams.get('to'))
  // /my-records takes `rejected` only — narrowing by ground is an HR filter.
  const rejectedOnly = urlParams.get('rejected') === '1'
  // Paginating with the filters keeps the whole view in one place; a deep link
  // carries no `page`, so it always lands on the first page of its day.
  const page = Math.max(1, Number(urlParams.get('page')) || 1)

  // Filters are replaced rather than pushed: `back` should leave the history,
  // not walk every filter the employee tried. Any change but paging returns to
  // page 1, since the old page number rarely exists in the new result set.
  const updateQuery = (changes, { resetPage = true } = {}) => {
    const next = new URLSearchParams(urlParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (resetPage) next.delete('page')
    setUrlParams(next, { replace: true })
  }

  const setPage = p => updateQuery({ page: p > 1 ? String(p) : '' }, { resetPage: false })

  const reqRef = useRef(0)

  const [{ today, yesterday }] = useState(() => {
    const now = new Date()
    const previousDay = new Date(now)
    previousDay.setDate(previousDay.getDate() - 1)
    return { today: damascusToday(now), yesterday: damascusToday(previousDay) }
  })
  const rangeInvalid = Boolean(from && to && to < from)

  const fetchRecords = useCallback(async (targetPage) => {
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    setForbidden(false)
    try {
      const params = { page: targetPage }
      if (from) params.from = from
      if (to) params.to = to
      if (rejectedOnly) params.rejected = 1
      const res = await api.get('/attendance/my-records', { params })
      if (reqId !== reqRef.current) return
      const pag = pickPage(res.data, ['records'])
      setRecords(pag.data ?? [])
      setLastPage(pag.last_page ?? 1)
      setTotal(pag.total ?? (pag.data?.length ?? 0))
    } catch (err) {
      if (reqId !== reqRef.current) return
      setRecords([]); setTotal(0); setLastPage(1)
      if (err?.response?.status === 403) setForbidden(true)
      else setError(readAttendanceError(err, 'تعذّر تحميل سجلاتك، حاول مرة أخرى.'))
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [from, to, rejectedOnly])

  // Fetch whenever the page or the filters change — both now live in the query
  // string, so an in-app deep link to a different day re-runs this the same way
  // a filter edit does. `updateQuery` resets the page, which keeps this effect
  // single-purpose and avoids duplicate requests.
  useEffect(() => {
    const fetchTimer = window.setTimeout(() => {
      if (rangeInvalid) {
        reqRef.current++ // invalidate any in-flight request
        setRecords([]); setTotal(0); setLastPage(1); setLoading(false)
        return
      }
      fetchRecords(page)
    }, 0)
    return () => window.clearTimeout(fetchTimer)
  }, [fetchRecords, page, rangeInvalid])

  useEffect(() => {
    const handler = () => { if (!rangeInvalid) fetchRecords(page) }
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchRecords, page, rangeInvalid])

  const groups = groupByDay(records)
  const hasRange = Boolean(from || to)
  const hasFilters = hasRange || rejectedOnly
  const COLS = 5

  return (
    <Page>
      <PageHeader
        title="سجل دوامي"
        subtitle="أوقات حضورك وانصرافك، والتسجيلات المرفوضة مع سبب الرفض."
        actions={(
          <Link to="/attendance" className="sn-outbtn">
            <ArrowRight size={15} />
            تسجيل الحضور
          </Link>
        )}
      />

      <Toolbar>
        <input
          type="date" className="sn-date" value={from} max={today} aria-label="من تاريخ"
          onChange={e => updateQuery({ from: e.target.value })}
        />
        <span className="sn-muted">—</span>
        <input
          type="date" className={`sn-date ${rangeInvalid ? 'is-invalid' : ''}`} value={to} max={today} aria-label="إلى تاريخ"
          onChange={e => updateQuery({ to: e.target.value })}
        />
        <ToggleChip
          label={REJECTION_COPY.onlyRejected} icon={ShieldX}
          active={rejectedOnly} onChange={v => updateQuery({ rejected: v ? '1' : '' })}
          title="التسجيلات التي لم تُقبل — راجع سبب الرفض ثم أعد تسجيل يومها"
        />
        {hasFilters && (
          <Button variant="ghost" onClick={() => updateQuery({ from: '', to: '', rejected: '' })}>
            <X size={14} />
            مسح
          </Button>
        )}
      </Toolbar>

      <TableCard
        title="سجل الحضور والانصراف"
        subtitle={loading ? ' ' : `${total.toLocaleString('ar-EG')} تسجيلاً`}
        banner={rangeInvalid && (
          <div className="sn-banner is-error">تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية</div>
        )}
        footer={!loading && records.length > 0 && (
          <TableFoot shown={records.length} total={total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        {forbidden ? (
          <EmptyState icon={ShieldAlert} title="غير مصرح" hint="ليس لديك صلاحية عرض سجلات الحضور. راجع الموارد البشرية." />
        ) : error ? (
          <EmptyState icon={AlertTriangle} title={error} />
        ) : !loading && records.length === 0 ? (
          <EmptyState
            icon={Fingerprint}
            title={rejectedOnly
              ? 'لا توجد تسجيلات مرفوضة'
              : hasRange ? 'لا توجد سجلات في هذه الفترة' : 'لا توجد سجلات حضور بعد'}
          />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>
                <th>اليوم</th>
                <th>الدخول</th>
                <th>الخروج</th>
                <th>ساعات العمل</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows cols={COLS} rows={5} />
              ) : groups.map(group => {
                const day = readDay(group, today)
                // Refused rows are excluded — the server counts none of them,
                // so a total that included them would agree with no report.
                const hours = countedHours(group.records)
                return (
                  <Fragment key={group.key}>
                    <tr>
                      <td><TitleCell title={dayTitle(group.key, today, yesterday)} sub={weekday(group.key)} latinSub={false} /></td>
                      <td><TimeCell record={day.checkIn} /></td>
                      <td><TimeCell record={day.checkOut} /></td>
                      <td><span className="num">{hours ?? '—'}</span></td>
                      <td><span className={`sn-pill sn-tone-${day.pill.tone}`}>{day.pill.label}</span></td>
                    </tr>
                    {day.refused.map((r, i) => <RefusedRow key={r.id ?? `${group.key}-${i}`} record={r} cols={COLS} />)}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
      </TableCard>
    </Page>
  )
}
