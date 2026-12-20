import { ShieldCheck } from 'lucide-react'

export default function LeaveExcuseBadge({ compact = false }) {
  return (
    <span className="sn-pill sn-pill-icon sn-tone-sand">
      <ShieldCheck size={compact ? 11 : 12} aria-hidden="true" />
      عذر إداري
    </span>
  )
}
