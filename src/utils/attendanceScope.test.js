import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attendanceFilterScope, pickableDepartments, seesAllAttendance } from './attendanceScope.js'

const unit = (type, id = 7) => ({ type, id, name: 'x', label: 'x' })
const pickers = scope => ({ pickDepartment: scope.pickDepartment, departmentId: scope.departmentId })

test('admins and HR pick any department', () => {
  assert.deepEqual(pickers(attendanceFilterScope({ role: 'admin' })), { pickDepartment: true, departmentId: null })
  assert.deepEqual(pickers(attendanceFilterScope({ role: 'employee', can_view_attendance: true })), { pickDepartment: true, departmentId: null })
  assert.equal(attendanceFilterScope({ role: 'admin' }).departmentIds, null)
})

test('the General Manager picks any department, whatever their own department', () => {
  const gm = { role: 'chief', department_id: 3, managed_unit: unit('general_management', 1) }
  assert.equal(seesAllAttendance(gm), true)
})

test("a department manager gets their managed department's sections, not their own record's", () => {
  const manager = { role: 'manager', department_id: 99, managed_unit: unit('department', 4) }
  assert.deepEqual(pickers(attendanceFilterScope(manager)), { pickDepartment: false, departmentId: 4 })
  assert.equal(seesAllAttendance(manager), false)
})

test('section and office managers, and managers running no unit, get no unit pickers', () => {
  for (const user of [
    { role: 'manager', department_id: 4, managed_unit: unit('section') },
    { role: 'manager', department_id: 4, managed_unit: unit('office') },
    { role: 'manager', department_id: 4, managed_unit: null },
    { role: 'manager', department_id: 4 },
    null,
  ]) {
    assert.deepEqual(pickers(attendanceFilterScope(user)), { pickDepartment: false, departmentId: null })
  }
})

test('granted units offer the departments involved, on the attendance listings only', () => {
  const manager = {
    role: 'manager', department_id: 4, managed_unit: unit('section', 11),
    attendance_view_scope: {
      organization: false,
      units: [
        { type: 'section', id: 20, department_id: 6 },
        { type: 'department', id: 8, department_id: 8 },
      ],
    },
  }
  const scope = attendanceFilterScope(manager, { withGrants: true })
  assert.equal(scope.pickDepartment, true)
  assert.equal(scope.seesAll, false)
  assert.deepEqual(scope.departmentIds.sort(), [4, 6, 8])
  assert.equal(seesAllAttendance(manager), false)

  // Leave balances stay with the team the manager supervises.
  assert.deepEqual(pickers(attendanceFilterScope(manager)), { pickDepartment: false, departmentId: null })

  const departments = [{ id: 4 }, { id: 5 }, { id: 6 }, { id: 8 }]
  assert.deepEqual(pickableDepartments(departments, scope).map(d => d.id), [4, 6, 8])
  assert.deepEqual(pickableDepartments(departments, attendanceFilterScope({ role: 'admin' })), departments)
})

test('an organization-wide grant sees everyone', () => {
  const user = { role: 'employee', attendance_view_scope: { organization: true, units: [] } }
  assert.equal(seesAllAttendance(user), true)
  assert.equal(attendanceFilterScope(user, { withGrants: true }).departmentIds, null)
})
