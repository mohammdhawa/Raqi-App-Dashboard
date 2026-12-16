import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attendanceFilterScope, seesAllAttendance } from './attendanceScope.js'

const unit = (type, id = 7) => ({ type, id, name: 'x', label: 'x' })

test('admins and HR pick any department', () => {
  assert.deepEqual(attendanceFilterScope({ role: 'admin' }), { pickDepartment: true, departmentId: null })
  assert.deepEqual(attendanceFilterScope({ role: 'employee', can_view_attendance: true }), { pickDepartment: true, departmentId: null })
})

test('the General Manager picks any department, whatever their own department', () => {
  const gm = { role: 'chief', department_id: 3, managed_unit: unit('general_management', 1) }
  assert.equal(seesAllAttendance(gm), true)
})

test("a department manager gets their managed department's sections, not their own record's", () => {
  const manager = { role: 'manager', department_id: 99, managed_unit: unit('department', 4) }
  assert.deepEqual(attendanceFilterScope(manager), { pickDepartment: false, departmentId: 4 })
})

test('section and office managers, and managers running no unit, get no unit pickers', () => {
  for (const user of [
    { role: 'manager', department_id: 4, managed_unit: unit('section') },
    { role: 'manager', department_id: 4, managed_unit: unit('office') },
    { role: 'manager', department_id: 4, managed_unit: null },
    { role: 'manager', department_id: 4 },
    null,
  ]) {
    assert.deepEqual(attendanceFilterScope(user), { pickDepartment: false, departmentId: null })
  }
})
