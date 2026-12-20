// «تبريرات الحضور والانصراف» — HR's review queue for attempts the geographic
// check did not accept (outside the work location, or location unverified).
//
// Approving records the attempt at its ORIGINAL time, through the same rules
// as a live check-in; when the day already has the record it would create,
// the server answers 409 and HR may explicitly replace it (decision D7).

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Search, X, FileCheck2, Paperclip, Check, Ban, Loader2, MapPin } from 'lucide-react'
import Button from '../components/ui/Button'
import { Drawer, ErrorBar } from '../components/ui/SideDrawer'
import { useToast } from '../components/ui/Toast'
import { formError, inputStyle } from '../components/ui/sideDrawerForm'
import api from '../services/api'
import { liteWorkLocations } from '../components/workLocations/api'

const LocationMap = lazy(() => import('../components/workLocations/LocationMap'))

const STATUS_TONES = {
  pending: ['var(--c-primary)', 'var(--c-primary-light)'],
  approved: ['var(--c-approved)', 'var(--c-approved-bg)'],
  rejected: ['var(--c-rejected)', 'var(--c-rejected-bg)'],
  withdrawn: ['var(--c-text-3)', 'var(--c-surface-2)'],
}

const GEO_TONES = {
  inside: ['var(--c-approved)', 'var(--c-approved-bg)'],
  outside: ['var(--c-rejected)', 'var(--c-rejected-bg)'],
  uncertain: ['var(--c-pending)', 'var(--c-pending-bg)'],
  unavailable: ['var(--c-pending)', 'var(--c-pending-bg)'],
  not_checked: ['var(--c-text-3)', 'var(--c-surface-2)'],
}

const COLS = ['الموظف', 'وقت المحاولة', 'النوع', 'السبب', 'النتيجة الجغرافية', 'المسافة / النطاق', 'أُرسل', 'الحالة']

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
const typeLabel = t => (t === 'check_in' ? 'حضور' : 'انصراف')

function Row({ label, children }) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '7px 0', borderBottom: '1px dashed var(--c-border)', fontSize: 13 }}>
      <span style={{ width: 132, flexShrink: 0, color: 'var(--c-text-3)', fontWeight: 700 }}>{label}</span>
      <span style={{ color: 'var(--c-text)', fontWeight: 600, minWidth: 0 }}>{children}</span>
    </div>
  )
}

async function openAttachment(id) {
  const res = await api.get(`/attendance/justifications/${id}/attachment`, { responseType: 'blob' })
  const url = URL.createObjectURL(res.data)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function JustificationDrawer({ id, onClose, onDecided }) {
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
    <Drawer
      eyebrow="تبرير حضور"
      title={a?.user?.name ?? '…'}
      subtitle={a ? [a.user?.department, a.user?.section, a.user?.office].filter(Boolean).join(' / ') : null}
      onClose={onClose}
      footer={pending && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 24px' }}>
          <textarea
            value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000}
            placeholder="ملاحظة المراجعة (مطلوبة عند الرفض)"
            style={{ ...inputStyle, height: 'auto', padding: 10, resize: 'vertical' }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <Button onClick={() => decide('approve')} disabled={busy !== null} style={{ flex: 1 }}>
              {busy === 'approve' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} قبول واعتماد
            </Button>
            <Button variant="ghost" onClick={() => decide('reject')} disabled={busy !== null || note.trim().length < 3}
              style={{ flex: 1, color: 'var(--c-rejected)' }}>
              {busy === 'reject' ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />} رفض
            </Button>
          </div>
        </div>
      )}
    >
      {error && <div style={{ margin: '-24px -24px 16px' }}><ErrorBar error={error} /></div>}
      {!data && !error && <div style={{ fontSize: 13, color: 'var(--c-text-3)' }}>جارٍ التحميل…</div>}

      {conflict && (
        <div style={{ border: '1px solid #E8C77A', background: 'var(--c-pending-bg)', borderRadius: 6, padding: 12, marginBottom: 14, fontSize: 13, lineHeight: 1.7 }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>{conflict.message}</div>
          <div style={{ color: 'var(--c-text-2)' }}>
            التسجيل القائم: {typeLabel(conflict.existing_record?.type)} الساعة {fmtTime(conflict.existing_record?.recorded_at)}.
            عند الاستبدال يبقى محفوظاً في السجل لكن لا يُحتسب، ويُعاد حساب ساعات العمل.
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <Button onClick={() => decide('approve', true)} disabled={busy !== null}>
              {busy === 'approve' && <Loader2 size={14} className="animate-spin" />} استبدال واعتماد
            </Button>
            <Button variant="ghost" onClick={() => setConflict(null)}>إلغاء</Button>
          </div>
        </div>
      )}

      {j && a && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
            <Chip tones={STATUS_TONES[j.status]}>{j.status_label}</Chip>
            <Chip tones={GEO_TONES[a.geo_status]}>{a.geo_status_label}</Chip>
            {a.is_mocked && <Chip tones={GEO_TONES.outside}>موقع وهمي</Chip>}
          </div>

          <Row label="المحاولة">{typeLabel(a.type)} — {fmtTime(a.attempted_at)}</Row>
          <Row label="مكان العمل">{wl?.name ?? '—'}</Row>
          <Row label="المسافة / النطاق">{metres(a.distance_m)} / {metres(wl?.radius_m)}</Row>
          <Row label="دقة الموقع / الحد">{metres(a.accuracy_m)} / {metres(wl?.max_accuracy_m)}</Row>
          {a.geo_reason_label && <Row label="سبب النتيجة">{a.geo_reason_label}</Row>}
          {a.location_error && <Row label="خطأ الموقع">{a.location_error_label ?? a.location_error}</Row>}

          <div style={{ marginTop: 14 }}>
            {(wl?.latitude != null || a.latitude != null) ? (
              <Suspense fallback={<div style={{ height: 240 }} />}>
                <LocationMap
                  latitude={wl?.latitude} longitude={wl?.longitude} radius={wl?.radius_m}
                  reading={a.latitude != null ? { latitude: a.latitude, longitude: a.longitude, accuracy: a.accuracy_m } : null}
                  height={240}
                />
              </Suspense>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--c-text-3)', display: 'flex', gap: 6, alignItems: 'center' }}>
                <MapPin size={14} /> لا توجد قراءة موقع لهذه المحاولة.
              </div>
            )}
            <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 6 }}>
              الدائرة الخضراء: نطاق مكان العمل · النقطة الحمراء: موقع الموظف ودائرة دقته
            </div>
          </div>

          <h3 style={{ margin: '20px 0 8px', fontSize: 14, fontWeight: 800 }}>التبرير</h3>
          <Row label="السبب">{j.category_label}</Row>
          <Row label="أُرسل">{fmtTime(j.submitted_at)}</Row>
          <p style={{ margin: '10px 0', fontSize: 13.5, lineHeight: 1.8, whiteSpace: 'pre-wrap', color: 'var(--c-text)' }}>{j.explanation}</p>
          {j.has_attachment && (
            <Button variant="ghost" onClick={() => openAttachment(j.id).catch(e => setError(formError(e)))} style={{ height: 34, fontSize: 12.5 }}>
              <Paperclip size={14} /> {j.attachment_name || 'عرض المرفق'}
            </Button>
          )}
          {a.selfie_url && (
            <div style={{ marginTop: 12 }}>
              <img src={a.selfie_url} alt="صورة المحاولة" style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--c-border)' }} />
            </div>
          )}

          {j.status === 'withdrawn' && (
            <>
              <h3 style={{ margin: '20px 0 8px', fontSize: 14, fontWeight: 800 }}>القرار</h3>
              <Row label="الحالة">سحب الموظف التبرير مع محاولته قبل المراجعة.</Row>
            </>
          )}

          {!pending && j.status !== 'withdrawn' && (
            <>
              <h3 style={{ margin: '20px 0 8px', fontSize: 14, fontWeight: 800 }}>القرار</h3>
              <Row label="المراجِع">{j.reviewer?.name ?? '—'}</Row>
              <Row label="التاريخ">{fmtTime(j.reviewed_at)}</Row>
              {j.review_note && <Row label="الملاحظة">{j.review_note}</Row>}
              {j.superseded_record_id && <Row label="استبدال">استُبدل تسجيل سابق لنفس اليوم</Row>}
            </>
          )}

          {data.same_day_attempts?.length > 0 && (
            <>
              <h3 style={{ margin: '20px 0 8px', fontSize: 14, fontWeight: 800 }}>محاولات أخرى في اليوم نفسه</h3>
              {data.same_day_attempts.map(o => (
                <Row key={o.id} label={`${typeLabel(o.type)} ${fmtTime(o.attempted_at)}`}>
                  {o.status_label} · {o.geo_status_label}{o.distance_m != null ? ` · ${metres(o.distance_m)}` : ''}
                </Row>
              ))}
            </>
          )}
        </>
      )}
    </Drawer>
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
  const rows = data?.justifications?.data ?? []

  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 28px) 48px', maxWidth: 1300, margin: '0 auto' }}>
      <div style={{ marginBottom: 18 }}>
        <h1 style={{ margin: '0 0 5px', fontSize: 26, fontWeight: 800, color: 'var(--c-text)', letterSpacing: -0.5 }}>تبريرات الحضور والانصراف</h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.6, maxWidth: 780 }}>
          محاولات رُفضت لأن الموظف كان خارج نطاق مكان عمله أو تعذر التحقق من موقعه، مع التبرير الذي أرسله.
          القبول يعتمد التسجيل بوقت المحاولة الأصلي ووفق قواعد الحضور نفسها.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        {[['pending', 'قيد المراجعة'], ['approved', 'مقبولة'], ['rejected', 'مرفوضة'], ['withdrawn', 'مسحوبة'], ['', 'الكل']].map(([key, label]) => {
          const on = filters.status === key
          const count = key ? Number(summary[key] ?? 0) : Object.values(summary).reduce((s, n) => s + Number(n), 0)
          return (
            <button key={key || 'all'} onClick={() => set('status', key)} style={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 120,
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
          <select value={filters.type} onChange={e => set('type', e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">النوع: الكل</option>
            <option value="check_in">حضور</option>
            <option value="check_out">انصراف</option>
          </select>
          <select value={filters.category} onChange={e => set('category', e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">السبب: الكل</option>
            {Object.entries(labels.category).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={filters.work_location_id} onChange={e => set('work_location_id', e.target.value)} style={{ ...filterInput, cursor: 'pointer' }}>
            <option value="">مكان العمل: الكل</option>
            {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', insetInlineStart: 10, top: 12, color: 'var(--c-text-3)' }} />
            <input value={filters.search} onChange={e => set('search', e.target.value)} placeholder="بحث باسم الموظف" style={{ ...filterInput, width: 190, paddingInlineStart: 30 }} />
          </div>
          {(filters.from || filters.to || filters.type || filters.category || filters.work_location_id || filters.search) && (
            <Button variant="ghost" style={{ height: 38, fontSize: 12 }}
              onClick={() => { setFilters(f => ({ ...f, from: '', to: '', type: '', category: '', work_location_id: '', search: '' })); setPage(1) }}>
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
                  <FileCheck2 size={18} style={{ display: 'block', margin: '0 auto 6px' }} />
                  لا توجد تبريرات مطابقة.
                </td></tr>
              )}
              {rows.map(j => {
                const a = j.attempt
                return (
                  <tr key={j.id} onClick={() => setOpenId(j.id)} style={{ borderBottom: '1px solid var(--c-border)', cursor: 'pointer' }}>
                    <td style={{ padding: '10px 14px', minWidth: 170 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)' }}>{a?.user?.name ?? '—'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>
                        {[a?.user?.department, a?.user?.section, a?.user?.office].filter(Boolean).join(' / ') || '—'}
                      </div>
                    </td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmtTime(a?.attempted_at)}</td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5 }}>{typeLabel(a?.type)}</td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5 }}>
                      {j.category_label}
                      {j.has_attachment && <Paperclip size={12} style={{ marginInlineStart: 6, color: 'var(--c-text-3)' }} />}
                    </td>
                    <td style={{ padding: '10px 14px' }}><Chip tones={GEO_TONES[a?.geo_status]}>{a?.geo_status_label}</Chip></td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}>{metres(a?.distance_m)} / {metres(a?.work_location?.radius_m)}</td>
                    <td style={{ padding: '10px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmtTime(j.submitted_at)}</td>
                    <td style={{ padding: '10px 14px' }}><Chip tones={STATUS_TONES[j.status]}>{j.status_label}</Chip></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {data?.justifications?.last_page > 1 && (
          <div style={{ display: 'flex', gap: 8, padding: '12px 20px', alignItems: 'center', borderTop: '1px solid var(--c-border)' }}>
            <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ height: 32 }}>السابق</Button>
            <span style={{ fontSize: 12, color: 'var(--c-text-2)' }}>{data.justifications.current_page} / {data.justifications.last_page}</span>
            <Button variant="ghost" disabled={page >= data.justifications.last_page} onClick={() => setPage(p => p + 1)} style={{ height: 32 }}>التالي</Button>
          </div>
        )}
      </div>

      {openId && (
        <JustificationDrawer
          key={openId}
          id={openId}
          onClose={() => setOpenId(null)}
          onDecided={() => { setOpenId(null); load() }}
        />
      )}
    </div>
  )
}
