// node --test src/utils/adminForms.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildUserCreatePayload, buildUserUpdatePayload } from './adminForms.js'

const base = {
  name: 'سامر', email: 's@example.com', role: 'employee', password: '', password_confirmation: '',
  attendance_check: false, can_view_attendance: false, team_attendance_access: true,
  department_id: '', section_id: '', office_id: '', work_location_id: '',
}

test('a new account sends its chosen work location', () => {
  assert.equal(buildUserCreatePayload({ ...base, work_location_id: '3' }).work_location_id, 3)
})

test('a new account without a location leaves it to the server default', () => {
  assert.equal('work_location_id' in buildUserCreatePayload(base), false)
})

test('an edit sends the location only when it moved', () => {
  const initial = { ...base, work_location_id: 1 }
  assert.deepEqual(buildUserUpdatePayload(initial, { ...initial, work_location_id: '1' }), {})
  assert.deepEqual(buildUserUpdatePayload(initial, { ...initial, work_location_id: '2' }), { work_location_id: 2 })
})

test('an edit never sends a cleared location', () => {
  const initial = { ...base, work_location_id: 1 }
  assert.equal('work_location_id' in buildUserUpdatePayload(initial, { ...initial, work_location_id: '' }), false)
})
