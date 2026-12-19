import { MetricCard } from '../ui/sunaa'

// Counts read as two-digit figures ("06"), as on the design.
function figure(value) {
  return Number.isInteger(value) && value >= 0 && value < 10 ? `0${value}` : value
}

export default function TodayMetrics({ cards, loading }) {
  if (!loading && cards.length === 0) {
    return (
      <div className="sn-card is-pad" style={{ textAlign: 'center', fontSize: 13, color: 'var(--c-text-2)' }}>
        لا شيء بانتظارك اليوم
      </div>
    )
  }

  return (
    <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
      {cards.map(card => (
        <MetricCard
          key={card.key} to={card.to} label={card.label} value={figure(card.value)}
          sub={card.sub} icon={card.icon} tone={card.tone}
        />
      ))}
      {loading && (cards.length === 0 ? [0, 1, 2, 3] : [0]).map(i => (
        <MetricCard key={`skel-${i}`} label={<span className="sn-skel" style={{ width: 120, height: 12 }} />} loading />
      ))}
    </div>
  )
}
