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

export function attendanceFilterScope(user) {
  if (!user) return { pickDepartment: false, departmentId: null }
  if (user.role === 'admin' || user.can_view_attendance) return { pickDepartment: true, departmentId: null }

  const unit = user.managed_unit
  if (unit?.type === 'general_management') return { pickDepartment: true, departmentId: null }
  if (unit?.type === 'department') return { pickDepartment: false, departmentId: unit.id }

  return { pickDepartment: false, departmentId: null }
}

// Whether the viewer sees everyone (the page's wording says «جميع الموظفين»).
export function seesAllAttendance(user) {
  return attendanceFilterScope(user).pickDepartment
}
