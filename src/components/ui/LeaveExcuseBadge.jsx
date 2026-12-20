import { ShieldCheck } from 'lucide-react'

export default function LeaveExcuseBadge({ compact = false }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: compact ? '2px 8px' : '4px 10px', borderRadius: 2,
      fontSize: 12, fontWeight: 800, lineHeight: 1.5,
      color: 'var(--c-pending)', background: 'var(--c-pending-bg)', border: '1px solid #E7C66A66',
      whiteSpace: 'nowrap',
    }}>
      <ShieldCheck size={compact ? 11 : 12} />
      عذر إداري
    </span>
  )
}
