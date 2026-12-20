import { useState, useEffect, useCallback } from 'react'
import {
  Stamp, Umbrella, Fingerprint, Clock, CalendarDays, WalletCards,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import api from '../../services/api'
import { damascusToday, formatTime, readDayStatus } from '../../utils/attendanceCapture'
import { canReviewLeave, readLeaveBalance } from '../../utils/leave'

/**
 * "Waiting for you": the figures at the top of the home page, for every role.
 *
 * The statistics below it are behind `dashboard.view`, which only admins hold,
 * so without this a manager or employee landed on a page of dashes. Each card
 * is one thing the signed-in person can act on or needs to know today, and
 * links to the page where they do it.
 *
 * Every card mirrors the gate of the page it links to, so nobody is shown a
 * number they cannot open. A request that fails drops its card rather than
 * showing a zero that would read as "nothing to do".
 */

// Paginated payloads arrive under different keys; find the page object.
function pickPage(data, keys) {
  for (const k of keys) {
    const v = data?.[k]
    if (v && Array.isArray(v.data)) return v
  }
  if (data && Array.isArray(data.data)) return data
  if (Array.isArray(data)) return { data, last_page: 1, total: data.length }
  return null
}

const days = n => (Number.isInteger(n) ? String(n) : n.toFixed(1))

// Each card is reported through `onCard` as soon as its own request settles,
// so a slow endpoint holds back one card, not the whole row.
function loadCards({ user, canCheckAttendance, canViewAttendance }, onCard) {
  const role = user?.role
  const jobs = []
  const add = (order, run) => jobs.push(
    run().then(card => { if (card) onCard({ order, ...card }) }, () => {})
  )

  // Documents waiting on this person's signature.
  if (['admin', 'chief', 'manager'].includes(role)) {
    add(1, async () => {
      const res = await api.get('/documents', { params: { type: 'inbox', status: 'pending' } })
      const total = res.data?.documents?.total
      if (total == null) return null
      return {
        key: 'docs', to: '/documents/inbox', icon: Stamp, tone: 'sand', count: total,
        value: total, label: 'مستندات بانتظار اعتمادك',
        sub: total > 0 ? 'افتح الوارد للمراجعة' : 'لا شيء بانتظارك في الوارد',
      }
    })
  }

  // Leave requests. A manager or chief sees every request whose chain they sit
  // on, so only the ones at their own step (`can_review`) count as theirs. An
  // admin is never on a chain: for them it is the company-wide pending total.
  if (['manager', 'chief'].includes(role)) {
    add(2, async () => {
      const res = await api.get('/attendance/leave-requests/approvals', { params: { statuses: 'pending', per_page: 100 } })
      const page = pickPage(res.data, ['leave_requests', 'requests', 'approvals'])
      if (!page) return null
      const mine = page.data.filter(canReviewLeave).length
      const more = (page.last_page ?? 1) > 1
      return {
        key: 'leave', to: '/admin/leave', icon: Umbrella, tone: 'sky', count: mine, more, mine: true,
        value: more ? `${mine}+` : mine, label: 'طلبات إجازة بانتظار مراجعتك',
        sub: mine > 0 ? 'وافق أو ارفض من صفحة الإجازات' : 'لا توجد طلبات عند دورك الآن',
      }
    })
  } else if (role === 'admin') {
    add(2, async () => {
      const res = await api.get('/attendance/leave-requests/approvals', { params: { statuses: 'pending', per_page: 100 } })
      const page = pickPage(res.data, ['leave_requests', 'requests', 'approvals'])
      if (!page) return null
      return {
        key: 'leave', to: '/admin/leave', icon: Umbrella, tone: 'sky', count: page.total ?? page.data.length,
        value: page.total ?? page.data.length, label: 'طلبات إجازة قيد المراجعة',
        sub: 'على مستوى الشركة',
      }
    })
  }

  // Own attendance today.
  if (canCheckAttendance) {
    add(3, async () => {
      const res = await api.get('/attendance/my-records', { params: { date: damascusToday() } })
      const rows = pickPage(res.data, ['records'])?.data ?? res.data?.records ?? []
      const status = readDayStatus(Array.isArray(rows) ? rows : [])
      const card = { key: 'me', to: '/attendance', icon: Fingerprint, tone: 'sage', label: 'حضورك اليوم' }
      if (status.hasCheckOut) return { ...card, value: formatTime(status.last?.recorded_at), sub: 'سُجّل انصرافك' }
      if (status.lastCheckIn) return { ...card, value: formatTime(status.lastCheckIn.recorded_at), sub: 'سُجّل حضورك، لم تسجّل الانصراف بعد' }
      return { ...card, value: '—', sub: 'لم تسجّل حضورك اليوم' }
    })
  }

  // Team attendance today.
  if (canViewAttendance) {
    add(4, async () => {
      const res = await api.get('/attendance/absent-today', { params: { per_page: 1 } })
      const total = res.data?.employees?.total
      if (total == null) return null
      const working = res.data?.working_day ?? true
      return {
        key: 'absent', to: '/admin/attendance', icon: Clock, tone: 'rose',
        value: working ? total : '—', label: 'غائبون اليوم',
        sub: working ? 'لم يسجّلوا حضوراً حتى الآن' : 'اليوم ليس يوم عمل',
      }
    })
    add(5, async () => {
      const res = await api.get('/attendance/approved-leave-users', { params: { per_page: 1 } })
      const total = res.data?.users?.total
      if (total == null) return null
      return {
        key: 'onleave', to: '/admin/attendance', icon: CalendarDays, tone: 'sage',
        value: total, label: 'في إجازة اليوم', sub: 'إجازات معتمدة تشمل اليوم',
      }
    })
  }

  // Own leave balance — the roles that can submit a request.
  if (['employee', 'manager', 'chief'].includes(role)) {
    add(6, async () => {
      const res = await api.get('/attendance/leave-balance')
      const b = readLeaveBalance(res.data)
      if (b.remaining == null) return null
      return {
        key: 'balance', to: '/admin/leave', icon: WalletCards, tone: 'lav',
        value: days(b.remaining), label: 'رصيد إجازاتك المتبقي',
        sub: b.allocated != null ? `من أصل ${days(b.allocated)} يوماً هذا العام` : 'يوم',
      }
    })
  }

  return Promise.all(jobs)
}

/** The cards for the signed-in person, each added as its request settles. */
export function useTodayCards() {
  const { user, canCheckAttendance, canViewAttendance } = useAuth()
  const [cards, setCards] = useState([])
  const [loading, setLoading] = useState(true)

  const role = user?.role
  const refresh = useCallback(() => {
    let live = true
    const seen = new Set()
    loadCards({ user: { role }, canCheckAttendance, canViewAttendance }, card => {
      if (!live) return
      seen.add(card.key)
      // Replace in place on a refresh, so figures update without the row
      // collapsing to skeletons first.
      setCards(prev => [...prev.filter(c => c.key !== card.key), card].sort((a, b) => a.order - b.order))
    }).then(() => {
      if (!live) return
      // Drop cards whose request failed this time round.
      setCards(prev => prev.filter(c => seen.has(c.key)))
      setLoading(false)
    })
    return () => { live = false }
  }, [role, canCheckAttendance, canViewAttendance])

  useEffect(() => refresh(), [refresh])

  useEffect(() => {
    window.addEventListener('topbar:refresh', refresh)
    return () => window.removeEventListener('topbar:refresh', refresh)
  }, [refresh])

  return { cards, loading }
}

