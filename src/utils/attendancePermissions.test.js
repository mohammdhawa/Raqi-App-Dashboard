import assert from 'node:assert/strict'
import test from 'node:test'

import {
  canManageRow,
  canRejectRecord,
  canViewAttendanceReports,
  hasAttendanceGrant,
  isAttendanceRejectCapabilityDenied,
} from './attendancePermissions.js'

test('a manager or chief sees team attendance unless it is switched off', () => {
  assert.equal(canViewAttendanceReports({ role: 'manager' }), true)
  assert.equal(canViewAttendanceReports({ role: 'manager', team_attendance_access: true }), true)
  assert.equal(canViewAttendanceReports({ role: 'manager', team_attendance_access: false }), false)
  assert.equal(canViewAttendanceReports({ role: 'chief', team_attendance_access: false }), false)
  assert.equal(canViewAttendanceReports({ role: 'employee', team_attendance_access: true }), false)
  assert.equal(canViewAttendanceReports(null), false)
})

test('the team switch does not narrow admins or can_view_attendance users', () => {
  assert.equal(canViewAttendanceReports({ role: 'admin', team_attendance_access: false }), true)
  assert.equal(canViewAttendanceReports({
    role: 'manager', can_view_attendance: true, team_attendance_access: false,
  }), true)
  assert.equal(canViewAttendanceReports({ role: 'employee', can_view_attendance: true }), true)
})

test('attendance rejection admits only admins and can_view_attendance users', () => {
  assert.equal(canRejectRecord({ role: 'admin', can_view_attendance: false }), true)
  assert.equal(canRejectRecord({ role: 'employee', can_view_attendance: true }), true)
  assert.equal(canRejectRecord({ role: 'manager', can_view_attendance: false, department_id: 1 }), false)
  assert.equal(canRejectRecord({ role: 'chief', can_view_attendance: false, department_id: 1 }), false)
  assert.equal(canRejectRecord({ role: 'employee', can_view_attendance: false }), false)
  assert.equal(canRejectRecord(null), false)
})

test('department scope cannot restore the removed rejection capability', () => {
  const manager = { role: 'manager', can_view_attendance: false, department_id: 4 }

  assert.equal(canRejectRecord(manager, { department_id: 4 }), false)
  assert.equal(canRejectRecord(manager, { department_id: 9 }), false)
  assert.equal(canRejectRecord(manager, {}), false)
})

test('recognizes only the new rejection capability denial', () => {
  assert.equal(isAttendanceRejectCapabilityDenied({
    status: 403,
    data: { error: 'attendance_reject_forbidden' },
  }), true)
  assert.equal(isAttendanceRejectCapabilityDenied({
    status: 403,
    data: { error: 'forbidden' },
  }), false)
  assert.equal(isAttendanceRejectCapabilityDenied({
    status: 422,
    data: { error: 'attendance_reject_forbidden' },
  }), false)
})

test('justifications are reviewed by admin and HR, never by managers', async () => {
  const { canReviewJustifications } = await import('./attendancePermissions.js')
  assert.equal(canReviewJustifications({ role: 'admin' }), true)
  assert.equal(canReviewJustifications({ role: 'employee', can_view_attendance: true }), true)
  assert.equal(canReviewJustifications({ role: 'manager', team_attendance_access: true }), false)
  assert.equal(canReviewJustifications({ role: 'chief' }), false)
  assert.equal(canReviewJustifications(null), false)
})

test('attempts are visible to admin and HR only', async () => {
  const { canViewAttendanceAttempts, canManageGeoSettings } = await import('./attendancePermissions.js')
  assert.equal(canViewAttendanceAttempts({ role: 'admin' }), true)
  assert.equal(canViewAttendanceAttempts({ role: 'employee', can_view_attendance: true }), true)
  assert.equal(canViewAttendanceAttempts({ role: 'manager', team_attendance_access: true }), false)
  assert.equal(canViewAttendanceAttempts({ role: 'employee', permissions: ['attendance.attempts.view'] }), true)
  assert.equal(canManageGeoSettings({ role: 'employee', can_view_attendance: true }), false)
  assert.equal(canManageGeoSettings({ role: 'admin' }), true)
})

test('a grant over units opens the attendance reports, whatever the role or team switch', () => {
  const scope = { organization: false, units: [{ type: 'section', id: 3, department_id: 1 }] }
  assert.equal(canViewAttendanceReports({ role: 'employee', attendance_view_scope: scope }), true)
  assert.equal(canViewAttendanceReports({ role: 'manager', team_attendance_access: false, attendance_view_scope: scope }), true)
  assert.equal(canViewAttendanceReports({ role: 'employee', attendance_view_scope: { organization: false, units: [] } }), false)
  assert.equal(hasAttendanceGrant({ attendance_view_scope: { organization: true, units: [] } }), true)
})

test('rows are manageable unless the server says otherwise', () => {
  assert.equal(canManageRow({ can_manage: false }), false)
  assert.equal(canManageRow({ can_manage: true }), true)
  assert.equal(canManageRow({}), true)
})
