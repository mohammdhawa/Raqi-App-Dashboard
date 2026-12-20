// Leave request lifecycle statuses + the attendance "Approved Leave" display
// state. Shared between AttendancePage (approved-leave view) and the leave
// pages so the badges stay visually consistent across the dashboard.
const LEAVE_STATUS_META = {
  pending:        { label: 'قيد المراجعة', tone: 'sand' },
  approved:       { label: 'موافق عليها',  tone: 'sage' },
  rejected:       { label: 'مرفوضة',       tone: 'rose' },
  // An HR excuse retracted through DELETE …/excuse. Muted on purpose, never the
  // refusal red: nobody was refused, the entry was withdrawn. The label matches
  // the XLSX export's word for the same status exactly.
  cancelled:      { label: 'ملغاة',        tone: 'muted' },
  approved_leave: { label: 'في إجازة',     tone: 'sky' },
}

export default function LeaveStatusBadge({ status }) {
  const meta = LEAVE_STATUS_META[status]
  if (!meta) return <span className="sn-muted">—</span>
  return <span className={`sn-pill sn-tone-${meta.tone}`}>{meta.label}</span>
}
