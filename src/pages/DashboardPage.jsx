import { lazy, Suspense } from 'react'
import { useAuth } from '../context/AuthContext'
import TodayMetrics from '../components/dashboard/TodayMetrics'
import { useTodayCards } from '../components/dashboard/useTodayCards'
import ArchDrawing from '../components/ui/ArchDrawing'
import { ATT_TZ } from '../utils/attendanceCapture'
import { arCount } from '../utils/arabic'

// Statistics and charts are admin-only (`dashboard.view`), and they are the
// only use of the charting library, so they live in their own chunk: everyone
// else gets the figures alone, without a page of dashes or the download.
const AdminOverview = lazy(() => import('../components/dashboard/AdminOverview'))

function greetingNow() {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: ATT_TZ }))
  return hour < 12 ? 'صباح الخير' : hour < 18 ? 'مساء الخير' : 'مساء النور'
}

// "You have 6 documents and 3 leave requests waiting…", from the same cards
// the figures below show, so the sentence and the figures never disagree.
function summaryFrom(cards, loading) {
  const docs = cards.find(c => c.key === 'docs')
  const leave = cards.find(c => c.key === 'leave')
  if (loading && !docs && !leave) return '\u00a0'
  const parts = []
  if (docs?.count) {
    parts.push(`${arCount(docs.count, ['مستند واحد', 'مستندان', 'مستندات', 'مستنداً'])} بانتظار اعتمادك`)
  }
  if (leave?.count) {
    const n = arCount(leave.count, ['طلب إجازة واحد', 'طلبا إجازة', 'طلبات إجازة', 'طلب إجازة'])
    parts.push(leave.mine
      ? `${leave.more ? 'أكثر من ' : ''}${n} بانتظار مراجعتك`
      : `${n} قيد المراجعة في الشركة`)
  }
  if (parts.length) return `لديك ${parts.join('، و')}.`
  if (docs || leave) return 'لا شيء بانتظار مراجعتك اليوم.'
  return 'هنا ما ينتظرك اليوم.'
}

export default function DashboardPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const { cards, loading } = useTodayCards()
  const firstName = (user?.name ?? '').trim().split(/\s+/)[0]

  return (
    <div className="px-4 py-6 sm:px-7 sm:py-6" style={{ maxWidth: 1360, margin: '0 auto' }}>

      <div className="sn-hero" style={{ minHeight: 159, borderRadius: 'var(--r-xl)', padding: '18px 26px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <ArchDrawing className="hidden md:block" style={{ position: 'absolute', left: -10, top: 0, height: '100%', width: '48%', zIndex: -1 }} />
        <div className="sn-overline">لوحة المعلومات</div>
        <h1 style={{ margin: '3px 0', fontSize: 'clamp(26px, 3vw, 35px)', lineHeight: 1.45, fontWeight: 700, color: 'var(--c-hero-ink)' }}>
          {greetingNow()}{firstName ? `، ${firstName}` : ''}
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--c-hero-muted)' }}>{summaryFrom(cards, loading)}</p>
      </div>

      <section aria-label="بانتظارك اليوم" style={{ margin: '14px 0' }}>
        <TodayMetrics cards={cards} loading={loading} />
      </section>

      {isAdmin && (
        <Suspense fallback={null}>
          <AdminOverview />
        </Suspense>
      )}
    </div>
  )
}
