// Which unit pickers an attendance viewer gets. The server limits every
// listing to the people the viewer supervises (decision D2, SupervisoryScope):
// admins, HR and the General Manager see everyone; a department manager their
// department and everything under it; a section or office manager only their
// own unit. Filters narrow inside that scope and never widen it, so a picker
// is shown only where it can narrow something:
//
//   pickDepartment — the viewer chooses among all departments (and then
//                    their sections);
//   departmentId   — no department picker, but the sections of this
//                    department are offered (a department manager's own);
//   neither        — no unit pickers at all (section / office managers, and
//                    managers who run no unit and therefore see no one).
//
// `withGrants` (the attendance listings, not leave balances): units an
// administrator granted for tracking (/me `attendance_view_scope`) widen the
// reach, so the viewer picks among the departments involved —
// `departmentIds` lists them; null means every department. `seesAll` is the
// wording question alone: everyone, or only some.

export function attendanceFilterScope(user, { withGrants = false } = {}) {
  const none = { pickDepartment: false, departmentId: null, departmentIds: null, seesAll: false }
  const all = { pickDepartment: true, departmentId: null, departmentIds: null, seesAll: true }
  if (!user) return none
  if (user.role === 'admin' || user.can_view_attendance) return all

  const unit = user.managed_unit
  if (unit?.type === 'general_management') return all

  const grant = withGrants ? user.attendance_view_scope : null
  if (grant?.organization) return all

  if (grant?.units?.length) {
    // Their own team's department, if they run a unit, and every department
    // a granted unit sits in.
    const ids = new Set(grant.units.map(u => u.department_id).filter(id => id != null))
    if (unit?.type === 'department') ids.add(unit.id)
    else if (unit && user.department_id != null) ids.add(user.department_id)
    return { pickDepartment: true, departmentId: null, departmentIds: [...ids], seesAll: false }
  }

  if (unit?.type === 'department') return { ...none, departmentId: unit.id }

  return none
}

/** The departments a viewer's department picker offers. */
export function pickableDepartments(departments, scope) {
  if (!scope?.departmentIds) return departments
  const allowed = new Set(scope.departmentIds.map(Number))
  return departments.filter(d => allowed.has(Number(d.id)))
}

// Whether the viewer sees everyone (the page's wording says «جميع الموظفين»).
export function seesAllAttendance(user) {
  return attendanceFilterScope(user, { withGrants: true }).seesAll
}
