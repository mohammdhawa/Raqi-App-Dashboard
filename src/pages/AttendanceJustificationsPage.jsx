// «تبريرات الحضور والانصراف» — HR's review queue for attempts the geographic
// check did not accept (outside the work location, or location unverified).
//
// Approving records the attempt at its ORIGINAL time, through the same rules
// as a live check-in; when the day already has the record it would create,
// the server answers 409 and HR may explicitly replace it (decision D7).

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { X, FileCheck2, Paperclip, Check, Ban, Loader2, MapPin, AlertTriangle } from 'lucide-react'
import Button from '../components/ui/Button'
import { useToast } from '../components/ui/Toast'
import { formError } from '../components/ui/sideDrawerForm'
import { Avatar } from '../components/ui/sunaa'
import { toneFor } from '../components/ui/sunaaMeta'
import {
  Page, PageHeader, Toolbar, SearchField, FilterSelect, Tabs, TableCard, TableFoot,
  EmptyState, PersonCell, SkeletonRows, IconButton,
} from '../components/ui/page'
import api from '../services/api'
import { liteWorkLocations } from '../components/workLocations/api'

const LocationMap = lazy(() => import('../components/workLocations/LocationMap'))

const STATUS_TONES = { pending: 'sand', approved: 'sage', rejected: 'rose', withdrawn: 'muted' }

const GEO_TONES = {
  inside: 'sage', outside: 'rose', uncertain: 'sand', unavailable: 'sand', not_checked: 'muted',
}

const STATUS_TABS = [
  ['pending', 'قيد المراجعة'], ['approved', 'مقبولة'], ['rejected', 'مرفوضة'], ['withdrawn', 'مسحوبة'], ['', 'الكل'],
]

const COLS = ['الموظف', 'وقت المحاولة', 'النوع', 'السبب', 'النتيجة الجغرافية', 'الحالة']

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
const typeLabel = t => (t === 'check_in' ? 'حضور' : 'انصراف')
const unitOf = user => [user?.department, user?.section, user?.office].filter(Boolean).join(' / ')

function Row({ label, children }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>
}

async function openAttachment(id) {
  const res = await api.get(`/attendance/justifications/${id}/attachment`, { responseType: 'blob' })
  const url = URL.createObjectURL(res.data)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// The review panel beside the list (the design's «مراجعة التبرير»). Keyed on
// the justification id by the page, so picking another row starts it fresh.
function JustificationPanel({ id, onClose, onDecided }) {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(null)
  const [conflict, setConflict] = useState(null)

  useEffect(() => {
    let alive = true
    api.get(`/attendance/justifications/${id}`)
      .then(res => { if (alive) setData(res.data) })
      .catch(e => { if (alive) setError(formError(e)) })
    return () => { alive = false }
  }, [id])

  async function decide(kind, replace = false) {
    setBusy(kind)
    setError('')
    try {
      const res = kind === 'approve'
        ? await api.post(`/attendance/justifications/${id}/approve`, { note: note.trim() || null, replace })
        : await api.post(`/attendance/justifications/${id}/reject`, { note: note.trim() })
      toast.success(res.data.message)
      onDecided()
    } catch (e) {
      const body = e?.response?.data
      if (e?.response?.status === 409 && body?.error === 'day_has_record') {
        setConflict(body)
      } else {
        setError(formError(e))
      }
    } finally {
      setBusy(null)
    }
  }

  const j = data?.justification
  const a = j?.attempt
  const wl = a?.work_location
  const pending = j?.status === 'pending'

  return (
    <section className="sn-card is-pad sn-reviewpanel" aria-label="مراجعة التبرير">
      <div className="sn-cardhead">
        <div style={{ minWidth: 0 }}>
          <h2>مراجعة التبرير</h2>
          <p>{j?.category_label ?? 'جارٍ التحميل…'}</p>
        </div>
        <div className="sn-rowactions">
          {j && <Chip tone={STATUS_TONES[j.status]}>{j.status_label}</Chip>}
          <IconButton label="إغلاق" onClick={onClose}><X size={15} /></IconButton>
        </div>
      </div>

      {error && <div className="sn-note is-error" role="alert"><AlertTriangle size={14} /><span>{error}</span></div>}
      {!data && !error && (
        <div className="sn-skelstack">
          <span className="sn-skel" style={{ width: '55%', height: 18 }} />
          <span className="sn-skel" style={{ width: '90%', height: 14 }} />
          <span className="sn-skel" style={{ width: '75%', height: 14 }} />
        </div>
      )}

      {conflict && (
        <div className="sn-note is-warn sn-conflict">
          <AlertTriangle size={14} />
          <div>
            <b>{conflict.message}</b>
            <p>
              التسجيل القائم: {typeLabel(conflict.existing_record?.type)} الساعة {fmtTime(conflict.existing_record?.recorded_at)}.
              عند الاستبدال يبقى محفوظاً في السجل لكن لا يُحتسب، ويُعاد حساب ساعات العمل.
            </p>
            <div className="sn-btnrow">
              <Button size="sm" onClick={() => decide('approve', true)} disabled={busy !== null}>
                {busy === 'approve' && <Loader2 size={14} className="animate-spin" />} استبدال واعتماد
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConflict(null)}>إلغاء</Button>
            </div>
          </div>
        </div>
      )}

      {j && a && (
        <>
          <div className="sn-person sn-empcard-head">
            <Avatar name={a.user?.name ?? '؟'} tone={toneFor(a.user?.name ?? '')} />
            <div className="sn-titlecell">
              <b>{a.user?.name ?? '—'}</b>
              <small>{unitOf(a.user) || '—'}</small>
            </div>
          </div>

          <div className="sn-pillrow">
            <Chip tone={GEO_TONES[a.geo_status]}>{a.geo_status_label}</Chip>
            {a.is_mocked && <Chip tone="rose">موقع وهمي</Chip>}
          </div>

          <dl className="sn-kvrows">
            <Row label="المحاولة">{typeLabel(a.type)} · {fmtTime(a.attempted_at)}</Row>
            <Row label="مكان العمل">{wl?.name ?? '—'}</Row>
            <Row label="المسافة / النطاق">{metres(a.distance_m)} / {metres(wl?.radius_m)}</Row>
            <Row label="دقة الموقع / الحد">{metres(a.accuracy_m)} / {metres(wl?.max_accuracy_m)}</Row>
            {a.geo_reason_label && <Row label="سبب النتيجة">{a.geo_reason_label}</Row>}
            {a.location_error && <Row label="خطأ الموقع">{a.location_error_label ?? a.location_error}</Row>}
          </dl>

          {(wl?.latitude != null || a.latitude != null) ? (
            <div className="sn-reviewmap">
              <Suspense fallback={<div style={{ height: 200 }} />}>
                <LocationMap
                  latitude={wl?.latitude} longitude={wl?.longitude} radius={wl?.radius_m}
                  reading={a.latitude != null ? { latitude: a.latitude, longitude: a.longitude, accuracy: a.accuracy_m } : null}
                  height={200}
                />
              </Suspense>
              <p className="sn-hint">الدائرة الخضراء: نطاق مكان العمل · النقطة الحمراء: موقع الموظف ودائرة دقته</p>
            </div>
          ) : (
            <p className="sn-hint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <MapPin size={14} /> لا توجد قراءة موقع لهذه المحاولة.
            </p>
          )}

          <h3 className="sn-subhead">شرح الموظف</h3>
          <dl className="sn-kvrows" style={{ marginBottom: 8 }}>
            <Row label="السبب">{j.category_label}</Row>
            <Row label="أُرسل">{fmtTime(j.submitted_at)}</Row>
          </dl>
          <p className="sn-explain">{j.explanation}</p>
          <div className="sn-btnrow">
            {j.has_attachment && (
              <Button size="sm" variant="ghost" onClick={() => openAttachment(j.id).catch(e => setError(formError(e)))}>
                <Paperclip size={14} /> {j.attachment_name || 'عرض المرفق'}
              </Button>
            )}
          </div>
          {a.selfie_url && <img className="sn-reviewselfie" src={a.selfie_url} alt="صورة المحاولة" />}

          {j.status === 'withdrawn' && (
            <>
              <h3 className="sn-subhead">القرار</h3>
              <p className="sn-hint">سحب الموظف التبرير مع محاولته قبل المراجعة.</p>
            </>
          )}

          {!pending && j.status !== 'withdrawn' && (
            <>
              <h3 className="sn-subhead">القرار</h3>
              <dl className="sn-kvrows">
                <Row label="المراجِع">{j.reviewer?.name ?? '—'}</Row>
                <Row label="التاريخ">{fmtTime(j.reviewed_at)}</Row>
                {j.review_note && <Row label="الملاحظة">{j.review_note}</Row>}
                {j.superseded_record_id && <Row label="استبدال">استُبدل تسجيل سابق لنفس اليوم</Row>}
              </dl>
            </>
          )}

          {data.same_day_attempts?.length > 0 && (
            <>
              <h3 className="sn-subhead">محاولات أخرى في اليوم نفسه</h3>
              <dl className="sn-kvrows">
                {data.same_day_attempts.map(o => (
                  <Row key={o.id} label={`${typeLabel(o.type)} ${fmtTime(o.attempted_at)}`}>
                    {o.status_label} · {o.geo_status_label}{o.distance_m != null ? ` · ${metres(o.distance_m)}` : ''}
                  </Row>
                ))}
              </dl>
            </>
          )}

          {pending && (
            <div className="sn-decide">
              <div className="sn-field" style={{ marginBottom: 12 }}>
                <label htmlFor="review-note">ملاحظة المراجعة</label>
                <textarea
                  id="review-note" className="sn-input" rows={2} maxLength={1000}
                  value={note} onChange={e => setNote(e.target.value)}
                  placeholder="أضف ملاحظة… (مطلوبة عند الرفض)"
                />
              </div>
              <div className="sn-btnrow">
                <Button onClick={() => decide('approve')} disabled={busy !== null}>
                  {busy === 'approve' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} اعتماد
                </Button>
                <Button variant="ghost" className="sn-btn-reject" onClick={() => decide('reject')} disabled={busy !== null || note.trim().length < 3}>
                  {busy === 'reject' ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />} رفض
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default function AttendanceJustificationsPage() {
  const [filters, setFilters] = useState({ status: 'pending', from: '', to: '', type: '', category: '', work_location_id: '', search: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [locations, setLocations] = useState([])
  const [openId, setOpenId] = useState(null)
  const reqRef = useRef(0)

  const set = (key, value) => { setFilters(f => ({ ...f, [key]: value })); setPage(1) }

  const load = useCallback(async () => {
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const params = { page, per_page: 25 }
      for (const [k, v] of Object.entries(filters)) if (v) params[k] = v
      const res = await api.get('/attendance/justifications', { params })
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

  const labels = data?.labels ?? { status: {}, category: {} }
  const summary = data?.summary ?? {}
  const page_ = data?.justifications
  const rows = page_?.data ?? []
  const anyFilter = Boolean(filters.from || filters.to || filters.type || filters.category || filters.work_location_id || filters.search)
  const countFor = key => (key ? Number(summary[key] ?? 0) : Object.values(summary).reduce((s, n) => s + Number(n), 0))

  return (
    <Page>
      <PageHeader
        title="تبريرات الحضور"
        subtitle="محاولات رُفضت لأن الموظف كان خارج نطاق مكان عمله أو تعذّر التحقق من موقعه، مع التبرير الذي أرسله. القبول يعتمد التسجيل بوقت المحاولة الأصلي ووفق قواعد الحضور نفسها."
      />

      <Toolbar>
        <SearchField value={filters.search} onChange={v => set('search', v)} placeholder="ابحث باسم الموظف" label="بحث باسم الموظف" />
        <FilterSelect label="النوع" value={filters.type} onChange={v => set('type', v)}>
          <option value="">كل الأنواع</option>
          <option value="check_in">حضور</option>
          <option value="check_out">انصراف</option>
        </FilterSelect>
        <FilterSelect label="السبب" value={filters.category} onChange={v => set('category', v)}>
          <option value="">كل الأسباب</option>
          {Object.entries(labels.category).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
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
            onClick={() => { setFilters(f => ({ ...f, from: '', to: '', type: '', category: '', work_location_id: '', search: '' })); setPage(1) }}>
            <X size={14} /> مسح الفلاتر
          </Button>
        )}
      </Toolbar>

      <div className={`sn-review${openId ? ' is-open' : ''}`}>
        <TableCard
          title="طلبات التبرير"
          subtitle={loading && !data ? ' ' : `${countFor(filters.status).toLocaleString('ar-EG')} طلب`}
          action={(
            <Tabs
              label="حالة التبرير" value={filters.status} onChange={v => set('status', v)}
              items={STATUS_TABS.map(([key, label]) => ({ value: key, label, count: data ? countFor(key) : undefined }))}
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
            <EmptyState icon={FileCheck2} title="لا توجد تبريرات مطابقة" />
          ) : (
            <table className="sn-table">
              <thead><tr>{COLS.map(c => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {loading && rows.length === 0 && <SkeletonRows cols={COLS.length} />}
                {rows.map(j => {
                  const a = j.attempt
                  const open = () => setOpenId(j.id)
                  return (
                    <tr
                      key={j.id} tabIndex={0} aria-selected={openId === j.id}
                      className={`is-click${openId === j.id ? ' is-selected' : ''}`}
                      onClick={open} onKeyDown={e => { if (e.key === 'Enter') open() }}
                    >
                      <td><PersonCell name={a?.user?.name} sub={unitOf(a?.user) || '—'} /></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtTime(a?.attempted_at)}</td>
                      <td>{typeLabel(a?.type)}</td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {j.category_label}
                          {j.has_attachment && <Paperclip size={12} className="sn-muted" aria-label="مرفق" />}
                        </span>
                      </td>
                      <td><Chip tone={GEO_TONES[a?.geo_status]}>{a?.geo_status_label}</Chip></td>
                      <td><Chip tone={STATUS_TONES[j.status]}>{j.status_label}</Chip></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </TableCard>

        {openId ? (
          <JustificationPanel
            key={openId}
            id={openId}
            onClose={() => setOpenId(null)}
            onDecided={() => { setOpenId(null); load() }}
          />
        ) : (
          <section className="sn-card sn-reviewpanel is-empty">
            <EmptyState icon={FileCheck2} title="اختر طلباً لمراجعته" hint="تظهر هنا تفاصيل المحاولة والموقع وشرح الموظف، مع أزرار الاعتماد والرفض." />
          </section>
        )}
      </div>
    </Page>
  )
}
