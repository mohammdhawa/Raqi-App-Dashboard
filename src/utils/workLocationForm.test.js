import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_MAX_ACCURACY_M,
  DEFAULT_RADIUS_M,
  buildBulkAssignment,
  canAssignWorkLocations,
  canManageWorkLocations,
  canViewWorkLocations,
  emptyLocationForm,
  locationFormToPayload,
  locationToForm,
  roundCoord,
  toleranceHint,
  validateLocationForm,
} from './workLocationForm.js'

const valid = (overrides = {}) => ({
  ...emptyLocationForm(),
  name: 'موقع المشروع',
  code: 'site-1',
  latitude: '36.2021047',
  longitude: '37.1342603',
  ...overrides,
})

test('a new location starts with both tolerances at 100 m', () => {
  const form = emptyLocationForm()
  assert.equal(DEFAULT_RADIUS_M, 100)
  assert.equal(DEFAULT_MAX_ACCURACY_M, 100)
  assert.equal(form.radius_m, '100')
  assert.equal(form.max_accuracy_m, '100')
})

test('a valid form has no errors and becomes a numeric payload', () => {
  assert.deepEqual(validateLocationForm(valid()), {})
  assert.deepEqual(locationFormToPayload(valid({ address: '  حلب ', notes: '' })), {
    name: 'موقع المشروع',
    code: 'SITE-1',
    address: 'حلب',
    latitude: 36.2021047,
    longitude: 37.1342603,
    radius_m: 100,
    max_accuracy_m: 100,
    notes: null,
  })
})

test('radius and accuracy tolerance are validated independently', () => {
  const radiusOnly = validateLocationForm(valid({ radius_m: '9' }))
  assert.ok(radiusOnly.radius_m)
  assert.equal(radiusOnly.max_accuracy_m, undefined)

  const accuracyOnly = validateLocationForm(valid({ max_accuracy_m: '1001' }))
  assert.ok(accuracyOnly.max_accuracy_m)
  assert.equal(accuracyOnly.radius_m, undefined)

  assert.ok(validateLocationForm(valid({ radius_m: '2001' })).radius_m)
  assert.ok(validateLocationForm(valid({ max_accuracy_m: '4' })).max_accuracy_m)
  assert.ok(validateLocationForm(valid({ radius_m: '12.5' })).radius_m)
  assert.ok(validateLocationForm(valid({ max_accuracy_m: '' })).max_accuracy_m)
  assert.deepEqual(validateLocationForm(valid({ radius_m: '10', max_accuracy_m: '1000' })), {})
})

test('each tolerance travels on its own in the payload', () => {
  const payload = locationFormToPayload(valid({ radius_m: '250', max_accuracy_m: '40' }))
  assert.equal(payload.radius_m, 250)
  assert.equal(payload.max_accuracy_m, 40)
})

test('a tolerance larger than the radius only produces a hint', () => {
  const form = valid({ radius_m: '50', max_accuracy_m: '300' })
  assert.deepEqual(validateLocationForm(form), {})
  assert.ok(toleranceHint(form))
  assert.equal(toleranceHint(valid()), null)
})

test('coordinates come as a pair, in range, and never (0, 0)', () => {
  assert.ok(validateLocationForm(valid({ longitude: '' })).longitude)
  assert.ok(validateLocationForm(valid({ latitude: '' })).latitude)
  assert.ok(validateLocationForm(valid({ latitude: '91' })).latitude)
  assert.ok(validateLocationForm(valid({ longitude: '-181' })).longitude)
  assert.ok(validateLocationForm(valid({ latitude: '0', longitude: '0' })).latitude)

  const unset = valid({ latitude: '', longitude: '' })
  assert.deepEqual(validateLocationForm(unset), {})
  assert.equal(locationFormToPayload(unset).latitude, null)
  assert.equal(locationFormToPayload(unset).longitude, null)
})

test('name and code are required and the code is restricted', () => {
  assert.ok(validateLocationForm(valid({ name: '  ' })).name)
  assert.ok(validateLocationForm(valid({ code: '' })).code)
  assert.ok(validateLocationForm(valid({ code: 'bad code!' })).code)
})

test('an existing location fills the form, keeping its own tolerances', () => {
  const form = locationToForm({ name: 'حلب', code: 'ALEPPO', latitude: null, longitude: null, radius_m: 150, max_accuracy_m: 60 })
  assert.equal(form.latitude, '')
  assert.equal(form.radius_m, '150')
  assert.equal(form.max_accuracy_m, '60')
})

test('coordinates are rounded to the stored precision', () => {
  assert.equal(roundCoord(36.123456789), 36.1234568)
})

test('admin and HR administer work locations; managers and employees do not', () => {
  for (const check of [canViewWorkLocations, canManageWorkLocations, canAssignWorkLocations]) {
    assert.equal(check({ role: 'admin' }), true)
    assert.equal(check({ role: 'employee', can_view_attendance: true }), true)
    assert.equal(check({ role: 'manager' }), false)
    assert.equal(check({ role: 'chief' }), false)
    assert.equal(check({ role: 'employee' }), false)
    assert.equal(check(null), false)
  }
  assert.equal(canAssignWorkLocations({ role: 'manager', permissions: ['work_locations.assign'] }), true)
  assert.equal(canManageWorkLocations({ role: 'manager', permissions: ['work_locations.assign'] }), false)
})

test('bulk assignment by selected employees', () => {
  assert.deepEqual(buildBulkAssignment(3, { userIds: [5, '6', 5, 0, 'x'] }, { dryRun: true }), {
    target_work_location_id: 3,
    dry_run: true,
    user_ids: [5, 6],
  })
})

test('bulk assignment by filters keeps only the filters that narrow', () => {
  assert.deepEqual(
    buildBulkAssignment('2', { filters: { department_ids: [1], section_ids: [], office_ids: undefined, work_location_ids: ['4'] } }, { note: ' فريق ' }),
    { target_work_location_id: 2, dry_run: false, note: 'فريق', filters: { department_ids: [1], work_location_ids: [4] } },
  )
})

test('an empty selection or no target builds nothing', () => {
  assert.equal(buildBulkAssignment(2, { filters: {} }), null)
  assert.equal(buildBulkAssignment(2, { userIds: [] }), null)
  assert.equal(buildBulkAssignment(null, { userIds: [1] }), null)
})
