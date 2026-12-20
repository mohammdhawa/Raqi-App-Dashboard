import { useState, useEffect, useCallback, useRef } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import {
  Bell, BellOff, CheckCheck, RefreshCw, Menu, Check, ShieldX,
  LayoutGrid, ChevronLeft, CalendarDays, Sun, Moon,
} from 'lucide-react'
import api from '../../services/api'
import Button from '../ui/Button'
import { useToast } from '../ui/Toast'
import { REJECTION_REASONS } from '../../utils/attendanceRejection'
import { ATT_TZ } from '../../utils/attendanceCapture'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../utils/theme'
import { breadcrumbFor } from './nav'

// Pages not yet redesigned keep their primary action in the topbar; a
// redesigned page puts it in its own header and leaves this list.
const ACTION_LABELS = {
  '/admin/users':       '+ مستخدم جديد',
  '/admin/departments': '+ إدارة جديدة',
  '/admin/sections':    '+ قسم جديد',
  '/admin/org-structure': '+ إدارة جديدة',
  '/admin/templates':   '+ قالب جديد',
}

const IconBtn = ({ children, ...props }) => (
  <button
    type="button"
    style={{
      width: 34, height: 34, borderRadius: 'var(--r-md)',
      border: '1px solid var(--c-border)',
      background: 'var(--c-card)', color: 'var(--c-text-2)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      cursor: 'pointer',
    }}
    {...props}
  >
    {children}
  </button>
)

const todayLabel = () => new Date().toLocaleDateString('ar-EG', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ATT_TZ,
})

function pluralAr(n, singular, dual, plural) {
  if (n === 1) return singular
  if (n === 2) return dual
  if (n >= 3 && n <= 10) return plural
  return singular
}

function timeAgo(iso) {
  const d = new Date(iso)
  if (!iso || isNaN(d.getTime())) return ''
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000))
  if (sec < 60) return 'الآن'
  const min = Math.floor(sec / 60)
  if (min < 60) return `منذ ${min} ${pluralAr(min, 'دقيقة', 'دقيقتين', 'دقائق')}`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `منذ ${hr} ${pluralAr(hr, 'ساعة', 'ساعتين', 'ساعات')}`
  const day = Math.floor(hr / 24)
  if (day < 30) return `منذ ${day} ${pluralAr(day, 'يوم', 'يومين', 'أيام')}`
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })
}

// `type` arrives either as the short key the API documents
// (`attendance_rejected`) or as a Laravel notification class name — normalize
// both to the short key so one comparison covers every backend shape.
function notifKind(n) {
  const raw = String(n?.type ?? n?.data?.type ?? '').toLowerCase()
  if (raw.includes('attendance_rejected') || raw.includes('attendancerejected')) {
    return 'attendance_rejected'
  }
  return null
}

// Per-type presentation and where a click should land. `attendance_rejected`
// carries `{ record_id, date, reason }`, so it deep-links to the employee's own
// history filtered to the refused day — the one screen that shows the record
// and the reason together, whatever day it was.
const NOTIF_META = {
  attendance_rejected: {
    icon: ShieldX,
    color: 'var(--c-rejected)',
    bg: 'var(--c-rejected-bg)',
    title: 'لم يُقبل تسجيل الحضور',
    href: d => (d?.date
      ? `/attendance/history?from=${d.date}&to=${d.date}`
      : '/attendance/history?rejected=1'),
    body: d => (REJECTION_REASONS[d?.reason] ?? ''),
  },
}

// Laravel notification `data` payloads aren't documented per-type, so this
// reads the common field-name variants and falls back to the type's own copy,
// then to a generic label.
function notifText(n) {
  const d = (n && typeof n.data === 'object' && n.data) || {}
  const meta = NOTIF_META[notifKind(n)]
  const title = n?.title ?? d.title ?? d.subject ?? d.heading ?? meta?.title ?? 'إشعار جديد'
  const body = n?.body ?? d.message ?? d.body ?? d.text ?? d.description
    ?? meta?.body?.(d) ?? ''
  return { title, body }
}

function notifLink(n) {
  const meta = NOTIF_META[notifKind(n)]
  if (!meta) return null
  const d = (n && typeof n.data === 'object' && n.data) || {}
  return meta.href(d)
}

function NotificationsPanel() {
  const toast = useToast()
  const navigate = useNavigate()
  const toastRef = useRef(toast)
  toastRef.current = toast

  const [open, setOpen] = useState(false)
  const openRef = useRef(open)
  openRef.current = open

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [markingAll, setMarkingAll] = useState(false)
  const wrapRef = useRef(null)
  const prevUnreadRef = useRef(null)

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  const fetchNotifications = useCallback(() => {
    setLoading(true)
    return api.get('/notifications')
      .then(res => {
        const pag = res.data?.notifications ?? res.data
        const list = pag?.data ?? (Array.isArray(pag) ? pag : [])
        setItems(list)
        return list
      })
      .catch(() => { setItems([]); return [] })
      .finally(() => setLoading(false))
  }, [])

  const fetchUnreadCount = useCallback(() => {
    api.get('/notifications/unread-count')
      .then(res => {
        const count = res.data?.unread_count ?? 0
        const prev = prevUnreadRef.current
        prevUnreadRef.current = count

        if (prev !== null && count > prev) {
          if (openRef.current) {
            fetchNotifications()
          } else {
            api.get('/notifications')
              .then(r => {
                const pag = r.data?.notifications ?? r.data
                const list = pag?.data ?? (Array.isArray(pag) ? pag : [])
                list.filter(n => !n.read_at).slice(0, count - prev).reverse().forEach(n => {
                  const { title, body } = notifText(n)
                  toastRef.current.info(body ? `${title} — ${body}` : title)
                })
              })
              .catch(() => {})
          }
        }

        setUnreadCount(count)
      })
      .catch(() => {})
  }, [fetchNotifications])

  useEffect(() => {
    fetchUnreadCount()
    const t = setInterval(fetchUnreadCount, 30000)
    return () => clearInterval(t)
  }, [fetchUnreadCount])

  const toggleOpen = () => {
    setOpen(o => {
      const next = !o
      if (next) fetchNotifications()
      return next
    })
  }

  const markRead = n => {
    if (n.read_at) return
    setItems(prev => prev.map(it => (it.id === n.id ? { ...it, read_at: new Date().toISOString() } : it)))
    setUnreadCount(c => Math.max(0, c - 1))
    api.post(`/notifications/${n.id}/read`).catch(() => { fetchNotifications(); fetchUnreadCount() })
  }

  // Marking read is the fallback behaviour; a notification that names a screen
  // opens it, because "what do I do about this?" is the whole reason it was sent.
  const openNotification = n => {
    markRead(n)
    const href = notifLink(n)
    if (href) { setOpen(false); navigate(href) }
  }

  const markAllRead = () => {
    if (!unreadCount || markingAll) return
    setMarkingAll(true)
    const now = new Date().toISOString()
    setItems(prev => prev.map(it => ({ ...it, read_at: it.read_at ?? now })))
    setUnreadCount(0)
    api.post('/notifications/read-all')
      .catch(() => { fetchNotifications(); fetchUnreadCount() })
      .finally(() => setMarkingAll(false))
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <IconBtn onClick={toggleOpen} aria-label="الإشعارات">
        <Bell size={15} strokeWidth={1.8} />
      </IconBtn>
      {unreadCount > 0 && (
        <span style={{
          position: 'absolute', top: -6, insetInlineEnd: -6,
          minWidth: 18, height: 18, padding: '0 4px', borderRadius: 9,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 12, fontWeight: 800, lineHeight: 1, color: 'var(--c-on-primary)',
          background: 'var(--c-rejected)', border: '1.5px solid var(--c-card)',
        }}>
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 10px)', insetInlineEnd: 0, zIndex: 30,
          width: 360, maxWidth: '90vw', maxHeight: 440,
          display: 'flex', flexDirection: 'column',
          background: 'var(--c-card)', borderRadius: 'var(--r-lg)',
          border: '1px solid var(--c-border)', boxShadow: 'var(--sh-card-lg)', overflow: 'hidden',
        }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 14px', borderBottom: '1px solid var(--c-border)', flexShrink: 0,
          }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)' }}>الإشعارات</span>
            {unreadCount > 0 && (
              <button
                type="button" onClick={markAllRead} disabled={markingAll}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  border: 'none', background: 'transparent', cursor: markingAll ? 'default' : 'pointer',
                  fontFamily: 'var(--font-sans)', fontSize: 12, fontWeight: 700,
                  color: 'var(--c-primary)', opacity: markingAll ? 0.5 : 1,
                }}
              >
                <CheckCheck size={13} />
                تحديد الكل كمقروء
              </button>
            )}
          </div>

          <div style={{ overflowY: 'auto', flex: 1 }}>
            {loading && (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--c-text-3)' }}>
                جارٍ التحميل...
              </div>
            )}
            {!loading && items.length === 0 && (
              <div style={{ padding: '32px 16px', textAlign: 'center' }}>
                <BellOff size={26} style={{ color: 'var(--c-text-3)', marginBottom: 8 }} />
                <div style={{ fontSize: 12, color: 'var(--c-text-3)' }}>لا توجد إشعارات حالياً</div>
              </div>
            )}
            {!loading && items.map(n => {
              const { title, body } = notifText(n)
              const meta = NOTIF_META[notifKind(n)]
              const Icon = meta?.icon
              const unread = !n.read_at
              const clickable = unread || Boolean(meta)
              return (
                <div
                  key={n.id}
                  onClick={() => openNotification(n)}
                  style={{
                    display: 'flex', gap: 10, padding: '12px 14px',
                    borderBottom: '1px solid var(--c-border)',
                    background: unread ? 'var(--c-accent-tint)' : 'transparent',
                    cursor: clickable ? 'pointer' : 'default',
                    transition: 'background .12s',
                  }}
                  onMouseEnter={e => { if (clickable) e.currentTarget.style.background = 'var(--c-accent-soft)' }}
                  onMouseLeave={e => { e.currentTarget.style.background = unread ? 'var(--c-accent-tint)' : 'transparent' }}
                >
                  <span style={{
                    flexShrink: 0, marginTop: 5, width: 7, height: 7, borderRadius: '50%',
                    background: unread ? 'var(--c-accent)' : 'transparent',
                  }} />
                  {Icon && (
                    <span style={{
                      flexShrink: 0, width: 26, height: 26, borderRadius: 4,
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      background: meta.bg, color: meta.color,
                    }}>
                      <Icon size={14} />
                    </span>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: meta?.color ?? 'var(--c-text)' }}>{title}</div>
                    {body && (
                      <div style={{
                        fontSize: 12, color: 'var(--c-text-2)', marginTop: 2, lineHeight: 1.5,
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      }}>
                        {body}
                      </div>
                    )}
                    <div style={{ fontSize: 12, color: 'var(--c-text-3)', marginTop: 4 }}>{timeAgo(n.created_at)}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default function Topbar({ onMenuToggle }) {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const { theme, toggle } = useTheme()
  const builderMatch = useMatch('/admin/templates/:id/edit')
  const newTplMatch = useMatch('/admin/templates/new')
  const isBuilder = !!builderMatch || !!newTplMatch
  const detailMatch = useMatch('/documents/:id')
  // useMatch('/documents/:id') also matches the static pages under /documents.
  const isDetail = !!detailMatch && !['inbox', 'sent', 'new'].includes(detailMatch.params.id)

  const [builderName, setBuilderName] = useState('')
  const [detailTitle, setDetailTitle] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [today, setToday] = useState(todayLabel)

  useEffect(() => {
    if (!isBuilder) setBuilderName('')
  }, [isBuilder])

  useEffect(() => {
    if (!isDetail) setDetailTitle('')
  }, [isDetail])

  // Roll the date over at midnight for a tab left open.
  useEffect(() => {
    const t = setInterval(() => setToday(todayLabel()), 60000)
    return () => clearInterval(t)
  }, [])

  const handleRefresh = () => {
    if (refreshing) return
    setRefreshing(true)
    window.dispatchEvent(new CustomEvent('topbar:refresh'))
    setTimeout(() => setRefreshing(false), 700)
  }

  useEffect(() => {
    const h = e => setBuilderName(e.detail?.name ?? '')
    window.addEventListener('topbar:builder-name', h)
    return () => window.removeEventListener('topbar:builder-name', h)
  }, [])

  useEffect(() => {
    const h = e => setDetailTitle(e.detail?.title ?? '')
    window.addEventListener('topbar:detail-title', h)
    return () => window.removeEventListener('topbar:detail-title', h)
  }, [])

  const crumb = breadcrumbFor(pathname)
  const pageName = isBuilder ? (builderName || crumb.name) : isDetail ? (detailTitle || crumb.name) : crumb.name
  const actionLabel = (isBuilder || isDetail) ? null : ACTION_LABELS[pathname]
  const initials = (user?.name ?? 'م').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(' ')

  return (
    <header
      className="adm-topbar"
      style={{
        background: 'var(--c-card)',
        borderBottom: '1px solid var(--c-border)',
        display: 'flex',
        alignItems: 'center',
        padding: '0 clamp(16px, 2.4vw, 32px)',
        gap: 12,
      }}
    >
      {/* Hamburger — mobile only, first in DOM = rightmost in RTL */}
      <span className="lg:hidden">
        <IconBtn onClick={onMenuToggle} aria-label="القائمة">
          <Menu size={17} strokeWidth={1.8} />
        </IconBtn>
      </span>

      <nav aria-label="مسار الصفحة" style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, fontSize: 12.5, color: 'var(--c-text-3)' }}>
        <LayoutGrid size={16} strokeWidth={1.7} className="hidden sm:block" style={{ flexShrink: 0 }} />
        <span className="hidden sm:inline" style={{ whiteSpace: 'nowrap' }}>{crumb.group}</span>
        <ChevronLeft size={15} className="hidden sm:block" style={{ flexShrink: 0 }} />
        <b aria-current="page" style={{ color: 'var(--c-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 }}>
          {pageName}
        </b>
      </nav>

      <div style={{ flex: 1 }} />

      {/* Actions — last in DOM = leftmost in RTL */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {isBuilder ? (
          <span className="hidden sm:inline-flex">
            <Button
              variant="primary"
              style={{ height: 34, fontSize: 12.5 }}
              onClick={() => window.dispatchEvent(new CustomEvent('topbar:builder-save'))}
            >
              حفظ القالب
              <Check size={14} />
            </Button>
          </span>
        ) : actionLabel && (
          <span className="hidden sm:inline-flex">
            <Button
              variant="primary" style={{ height: 34, fontSize: 12.5 }}
              onClick={() => window.dispatchEvent(new CustomEvent('topbar:action'))}
            >
              {actionLabel}
            </Button>
          </span>
        )}

        {!isBuilder && (
          <IconBtn onClick={handleRefresh} aria-label="تحديث" title="تحديث">
            <RefreshCw
              size={15}
              strokeWidth={1.8}
              style={{ animation: refreshing ? 'spin 0.7s linear' : 'none' }}
            />
          </IconBtn>
        )}

        <NotificationsPanel />

        <span aria-hidden="true" className="hidden md:block" style={{ width: 1, height: 19, background: 'var(--c-border)', margin: '0 6px' }} />

        <span className="hidden md:flex" style={{ alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--c-text-3)', whiteSpace: 'nowrap' }}>
          <CalendarDays size={16} strokeWidth={1.7} />
          {today}
        </span>

        <span aria-hidden="true" className="hidden md:block" style={{ width: 1, height: 19, background: 'var(--c-border)', margin: '0 6px' }} />

        <button
          type="button" onClick={toggle}
          aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
          title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
          style={{
            width: 34, height: 34, borderRadius: 'var(--r-md)', border: 0, background: 'transparent',
            color: 'var(--c-text-2)', display: 'grid', placeItems: 'center', cursor: 'pointer',
          }}
        >
          {theme === 'dark' ? <Moon size={17} strokeWidth={1.7} /> : <Sun size={17} strokeWidth={1.7} />}
        </button>

        <span className="sn-avatar sn-tone-sage hidden sm:inline-grid" title={user?.name} aria-hidden="true">{initials}</span>
      </div>
    </header>
  )
}
