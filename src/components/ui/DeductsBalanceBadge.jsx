import { Wallet, WalletMinimal } from 'lucide-react'
import { LEAVE_COPY } from '../../utils/leave'

/**
 * "تُخصم من الرصيد" / "لا تُخصم من الرصيد" — the balance policy a leave row was
 * filed under.
 *
 * `deducts` must come from the row's own `deducts_balance` snapshot, never from
 * the type's current flag: re-deciding a type applies to future requests only.
 * `null` (an older row with no snapshot) renders nothing rather than guessing.
 */
export default function DeductsBalanceBadge({ deducts, compact = false, short = false }) {
  if (deducts == null) return null
  const Icon = deducts ? Wallet : WalletMinimal
  const label = deducts
    ? (short ? LEAVE_COPY.deductsShort : LEAVE_COPY.deducts)
    : (short ? LEAVE_COPY.notDeductsShort : LEAVE_COPY.notDeducts)

  return (
    <span
      title={deducts ? LEAVE_COPY.deducts : LEAVE_COPY.nonDeductingDaysHint}
      className={`sn-pill sn-pill-icon ${deducts ? 'sn-tone-muted' : 'sn-tone-sage'}`}
    >
      <Icon size={compact ? 11 : 12} aria-hidden="true" />
      {label}
    </span>
  )
}
