import { useState, useEffect, useCallback, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { ChevronDown, LogOut } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import api from '../../services/api'
import { NAV, canSee, linkMatches, menuMatches } from './nav'

const ROLE_LABELS = { admin: 'مدير النظام', chief: 'الرئيس الأعلى', manager: 'مدير', employee: 'موظف' }

function Count({ value }) {
  if (!value) return null
  return <span className="sb-count">{value > 99 ? '99+' : value}</span>
}

function TopLink({ entry, pathname, onNavigate }) {
  const Icon = entry.icon
  const sel = linkMatches(entry, pathname)
  return (
    <NavLink to={entry.path} end onClick={onNavigate} className={`sb-row ${sel ? 'is-sel' : ''}`} aria-current={sel ? 'page' : undefined}>
      <Icon size={17} strokeWidth={1.7} />
      <span>{entry.label}</span>
    </NavLink>
  )
}

function Menu({ menu, items, pathname, open, onToggle, onNavigate, badges }) {
  const Icon = menu.icon
  const sel = menuMatches(menu, pathname)
  const listId = `sb-menu-${menu.key}`
  const total = items.reduce((n, i) => n + (badges[i.badge] ?? 0), 0)
  return (
    <div>
      <button
        type="button" onClick={onToggle}
        className={`sb-row ${sel ? 'is-sel' : ''}`}
        aria-expanded={open} aria-controls={listId}
      >
        <Icon size={17} strokeWidth={1.7} />
        <span>{menu.label}</span>
        <span className="sb-end">
          {!open && <Count value={total} />}
          <ChevronDown size={16} className="sb-chev" />
        </span>
      </button>
      {open && (
        <div className="sb-sub" id={listId}>
          {items.map(item => {
            const on = linkMatches(item, pathname)
            return (
              <NavLink
                key={item.path} to={item.path} end onClick={onNavigate}
                className={on ? 'is-on' : ''} aria-current={on ? 'page' : undefined}
              >
                <span style={{ flex: 1 }}>{item.label}</span>
                <Count value={badges[item.badge]} />
              </NavLink>
            )
          })}
        </div>
      )}
    </div>
  )
}

function UserFooter({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const initials = (user?.name ?? 'م').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(' ')
  return (
    <div ref={ref} style={{ position: 'relative', marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(156,186,159,0.26)' }}>
      {open && (
        <div role="menu" style={{
          position: 'absolute', bottom: 'calc(100% + 6px)', insetInline: 0,
          background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 'var(--r-md)',
          boxShadow: 'var(--sh-card-lg)', padding: 4,
        }}>
          <button
            type="button" role="menuitem" onClick={onLogout}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '9px 10px',
              border: 0, borderRadius: 6, background: 'transparent', cursor: 'pointer',
              font: 'inherit', fontSize: 13, fontWeight: 700, color: 'var(--c-rejected)',
            }}
          >
            <LogOut size={15} />
            تسجيل الخروج
          </button>
        </div>
      )}
      <button
        type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px',
          border: 0, background: 'transparent', cursor: 'pointer', font: 'inherit', textAlign: 'start',
          color: 'var(--c-side-ink)',
        }}
      >
        <span className="sn-avatar" style={{ background: '#d9ccab', color: '#4c442d' }}>{initials}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user?.name ?? '—'}
          </b>
          <small style={{ display: 'block', fontSize: 11, color: 'var(--c-side-muted)' }}>
            {ROLE_LABELS[user?.role] ?? 'مستخدم'}
          </small>
        </span>
        <ChevronDown size={16} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
      </button>
    </div>
  )
}

export default function Sidebar({ isOpen, onNavigate }) {
  const auth = useAuth()
  const { user, logout, refreshUser } = auth
  const { pathname } = useLocation()

  // The signed-in user is cached from login, so read /me once per page load:
  // what an administrator changed since — a role, team-attendance access,
  // units granted for attendance tracking — then takes effect on a reload
  // instead of the next sign-in. It also fills in fields (`managed_unit`,
  // `attendance_view_scope`) that a session saved before the API sent them
  // lacks.
  const signedIn = user != null
  useEffect(() => {
    if (signedIn) refreshUser?.()
  }, [signedIn, refreshUser])

  const [inboxPendingCount, setInboxPendingCount] = useState(0)

  const fetchInboxCount = useCallback(() => {
    if (!['admin', 'chief', 'manager'].includes(user?.role)) return
    api.get('/documents', { params: { type: 'inbox', status: 'pending' } })
      .then(res => setInboxPendingCount(res.data?.documents?.total ?? 0))
      .catch(() => {})
  }, [user?.role])

  useEffect(() => { fetchInboxCount() }, [fetchInboxCount])

  useEffect(() => {
    window.addEventListener('topbar:refresh', fetchInboxCount)
    return () => window.removeEventListener('topbar:refresh', fetchInboxCount)
  }, [fetchInboxCount])

  // One menu open at a time; the one holding the current page opens itself.
  const activeMenu = NAV.flatMap(s => s.entries).find(e => e.items && menuMatches(e, pathname))?.key ?? null
  const [openMenu, setOpenMenu] = useState(activeMenu)
  const [lastActive, setLastActive] = useState(activeMenu)
  if (activeMenu !== lastActive) {
    setLastActive(activeMenu)
    if (activeMenu) setOpenMenu(activeMenu)
  }

  const badges = { inbox: inboxPendingCount }

  return (
    /* direction:ltr on the outer element moves the scrollbar to the right edge */
    <aside className={`adm-sidebar ${isOpen ? 'is-open' : ''}`} style={{ background: 'var(--c-sidebar)', color: 'var(--c-side-ink)' }}>
      <div style={{ direction: 'rtl', display: 'flex', flexDirection: 'column', minHeight: '100%', padding: '24px 16px 18px' }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '2px 7px 22px', borderBottom: '1px solid rgba(177,198,177,0.17)' }}>
          <img src="/assets/sunaa-mark-on-dark.png" alt="" style={{ width: 42, height: 42, objectFit: 'contain' }} />
          <div>
            <b style={{ display: 'block', font: '700 19px/1.2 var(--font-mono)', letterSpacing: 3.4 }}>SUNAA</b>
            <small style={{ fontSize: 11.5, color: 'var(--c-side-muted)' }}>صُنع للإنشاءات</small>
          </div>
        </div>

        <nav aria-label="القائمة الرئيسية" style={{ flex: 1, paddingBottom: 16 }}>
          {NAV.map(section => {
            const entries = section.entries
              .map(e => (e.items ? { ...e, visible: e.items.filter(i => canSee(i, auth)) } : e))
              .filter(e => (e.items ? e.visible.length > 0 : canSee(e, auth)))
            if (entries.length === 0) return null
            return (
              <div key={section.label}>
                <div style={{ color: 'var(--c-side-group)', fontSize: 11, margin: '20px 11px 7px' }}>{section.label}</div>
                {entries.map(e => (e.items ? (
                  <Menu
                    key={e.key} menu={e} items={e.visible} pathname={pathname} badges={badges}
                    open={openMenu === e.key}
                    onToggle={() => setOpenMenu(o => (o === e.key ? null : e.key))}
                    onNavigate={onNavigate}
                  />
                ) : (
                  <TopLink key={e.path} entry={e} pathname={pathname} onNavigate={onNavigate} />
                )))}
              </div>
            )
          })}
        </nav>

        <UserFooter user={user} onLogout={logout} />
      </div>
    </aside>
  )
}
