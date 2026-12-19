import {
  LayoutGrid, Clock, UsersRound, Folder, Umbrella, Network, Megaphone,
} from 'lucide-react'

/**
 * The navigation, shared by the sidebar and the topbar breadcrumb.
 *
 * Sections hold either plain links or menus (a collapsible group of links).
 * An entry is visible when its `show(auth)` passes, or failing that when the
 * user's role is in `roles`; a menu or section with nothing visible hides.
 * `also` lists other paths (regexes) that light the entry up.
 */
const MANAGERS = ['admin', 'chief', 'manager']

export const NAV = [
  {
    label: 'مساحة العمل',
    entries: [
      { label: 'لوحة المعلومات', icon: LayoutGrid, path: '/dashboard' },
      { label: 'تسجيل الحضور', icon: Clock, path: '/attendance', also: [/^\/attendance\/history$/], show: auth => auth.canCheckAttendance },
      // Whoever is the designated manager of a unit: who reports to them.
      { label: 'فريقي', icon: UsersRound, path: '/team', show: auth => Boolean(auth.user?.managed_unit) },
    ],
  },
  {
    label: 'إدارة العمليات',
    entries: [
      {
        label: 'المستندات', icon: Folder, key: 'documents',
        items: [
          { label: 'الوارد', path: '/documents/inbox', roles: MANAGERS, badge: 'inbox' },
          { label: 'الصادر', path: '/documents/sent', roles: MANAGERS },
          { label: 'مستند جديد', path: '/documents/new', roles: MANAGERS },
          { label: 'كل المستندات', path: '/admin/documents', roles: ['admin'] },
          { label: 'قوالب المستندات', path: '/admin/templates', also: [/^\/admin\/templates\//], roles: ['admin'] },
        ],
        // Document detail pages belong to the menu without lighting a link.
        owns: [/^\/documents\/[^/]+$/],
      },
      {
        label: 'الحضور', icon: Clock, key: 'attendance',
        items: [
          { label: 'الحضور والانصراف', path: '/admin/attendance', show: auth => auth.canViewAttendance },
          { label: 'التقرير اليومي', path: '/admin/attendance/report', show: auth => auth.canViewAttendance },
          { label: 'التقرير الشهري', path: '/admin/attendance/monthly', also: [/^\/admin\/attendance\/employee$/], show: auth => auth.canViewAttendance },
          { label: 'تبريرات الحضور', path: '/admin/attendance/justifications', show: auth => auth.canReviewJustification },
          { label: 'محاولات الحضور', path: '/admin/attendance/attempts', show: auth => auth.canViewAttempts },
          { label: 'أماكن العمل', path: '/admin/work-locations', show: auth => auth.canViewLocations },
        ],
      },
      {
        label: 'الإجازات', icon: Umbrella, key: 'leave',
        items: [
          { label: 'إدارة الإجازات', path: '/admin/leave', roles: ['admin', 'manager', 'chief', 'employee'] },
          { label: 'سجل الإجازات', path: '/admin/leave-register', show: auth => auth.canViewLeaveRegister },
          { label: 'أرصدة الإجازات', path: '/admin/leave-balances', show: auth => auth.canViewAttendance },
          { label: 'أنواع الإجازات', path: '/admin/leave-types', roles: ['admin'] },
        ],
      },
      {
        label: 'المؤسسة', icon: Network, key: 'org',
        items: [
          { label: 'الأشخاص والصلاحيات', path: '/admin/users', roles: ['admin'] },
          { label: 'الهيكل التنظيمي', path: '/admin/org-structure', roles: ['admin'] },
          { label: 'الإدارات', path: '/admin/departments', roles: ['admin'] },
          { label: 'الأقسام', path: '/admin/sections', roles: ['admin'] },
        ],
      },
    ],
  },
  {
    label: 'النظام',
    entries: [
      { label: 'إشعار عام', icon: Megaphone, path: '/admin/broadcast', roles: ['admin'] },
    ],
  },
]

export function canSee(entry, auth) {
  if (entry.show) return Boolean(entry.show(auth))
  if (entry.roles) return entry.roles.includes(auth.user?.role)
  return true
}

export function linkMatches(item, pathname) {
  return item.path === pathname || (item.also ?? []).some(re => re.test(pathname))
}

export function menuMatches(menu, pathname) {
  return menu.items.some(i => linkMatches(i, pathname)) || (menu.owns ?? []).some(re => re.test(pathname))
}

// Pages reached from inside another page, named for the breadcrumb.
const PAGE_NAMES = {
  '/attendance/history': 'سجل دوامي',
  '/admin/attendance/employee': 'تقرير الموظف',
  '/admin/templates/new': 'إنشاء قالب',
}

/** `{ group, name }` for the breadcrumb: the menu or section, then the page. */
export function breadcrumbFor(pathname) {
  for (const section of NAV) {
    for (const entry of section.entries) {
      if (entry.items) {
        const item = entry.items.find(i => linkMatches(i, pathname))
        if (item) return { group: entry.label, name: PAGE_NAMES[pathname] ?? (/\/edit$/.test(pathname) ? 'تحرير قالب' : item.label) }
        if (menuMatches(entry, pathname)) return { group: entry.label, name: 'تفاصيل المستند' }
      } else if (linkMatches(entry, pathname)) {
        return { group: section.label, name: PAGE_NAMES[pathname] ?? entry.label }
      }
    }
  }
  return { group: 'مساحة العمل', name: '' }
}
