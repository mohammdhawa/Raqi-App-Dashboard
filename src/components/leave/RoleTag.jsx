// The «مدير» / «الرئيس الأعلى» pill shown beside an approver, wherever the
// leave module lists people to pick from — the chain picker's roster and chips,
// and the single-select used by reassignment. The label itself is
// `leaveRoleLabel` in utils/leave, which is where non-component exports live so
// this file stays fast-refreshable.

import { leaveRoleLabel } from '../../utils/leave'

export default function RoleTag({ role }) {
  return (
    <span className={`sn-pill sn-pill-icon ${role === 'chief' ? 'sn-tone-sand' : 'sn-tone-sage'}`} style={{ flexShrink: 0 }}>
      {leaveRoleLabel(role)}
    </span>
  )
}
