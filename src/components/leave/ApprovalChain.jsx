// The approval chain of a leave request, read back as the decision sequence it
// is: step number, approver, and that STEP's own status.
//
// Nothing here is derived. `status` is what the server sent for each step, and
// the current step is whoever `current_approver_id` names — the chain advances
// under rules this side does not model. `skipped` (a rejection ahead of it
// means the step will never be asked) gets a neutral treatment so it never
// reads as outstanding work.

import { ChevronLeft, Bell } from 'lucide-react'
import {
  approvalStepLabel, getApprovalChain, getCurrentApproverId,
} from '../../utils/leave'

// The step whose turn it is is still `pending`, but "waiting for their turn" is
// the wrong thing to say about the person the request is sitting with.
const TURN_NOW = 'دوره الآن'

const STEP_TONES = { pending: 'sand', approved: 'sage', rejected: 'rose', skipped: 'muted' }

function Step({ step, current, compact }) {
  const tone = STEP_TONES[step.status] ?? STEP_TONES.pending
  const label = current ? TURN_NOW : approvalStepLabel(step.status)
  return (
    <span
      title={`${step.order}. ${step.name ?? `#${step.userId}`} — ${label}`}
      className={`sn-chainstep sn-tone-${tone}${compact ? ' is-compact' : ''}${current ? ' is-current' : ''}`}
    >
      <i className="num">{step.order}</i>
      <b>{step.name ?? `#${step.userId}`}</b>
      <small>· {label}</small>
      {current && <Bell size={compact ? 10 : 11} aria-hidden="true" />}
    </span>
  )
}

/**
 * `compact` is the table-cell size; the modal uses the roomier one.
 * A legacy single-approver request renders as the chain of one it is.
 */
export default function ApprovalChain({ item, compact = false }) {
  const chain = getApprovalChain(item)
  if (!chain.length) {
    return <span className="sn-muted">—</span>
  }
  const currentId = getCurrentApproverId(item)

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap',
      maxWidth: compact ? 300 : undefined,
    }}>
      {chain.map((step, i) => (
        <span key={`${step.userId}-${step.order}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%' }}>
          {i > 0 && <ChevronLeft size={12} style={{ color: 'var(--c-text-3)', flexShrink: 0 }} />}
          <Step
            step={step} compact={compact}
            current={currentId != null && String(step.userId) === String(currentId)}
          />
        </span>
      ))}
    </div>
  )
}
