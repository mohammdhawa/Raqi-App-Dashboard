import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildOverrides, overridesSignature, splitOverrides, unitGrantLabel } from './permissionOverrides.js'

const KEY = 'attendance.report.view'

test('splits organization-wide effects from unit grants', () => {
  const { effects, unitGrants } = splitOverrides([
    { permission: 'users.view', effect: 'deny', scope: 'organization', unit_id: null },
    { permission: KEY, effect: 'grant', scope: 'section', unit_id: 4, unit: { name: 'Payroll' } },
    { permission: KEY, effect: 'grant', scope: 'department', unit_id: 2, unit: { name: 'Ops' } },
    // An older backend sends no scope at all: organization-wide.
    { permission: 'leave.view', effect: 'grant' },
  ])
  assert.deepEqual(effects, { 'users.view': 'deny', 'leave.view': 'grant' })
  assert.deepEqual(unitGrants[KEY].map(g => [g.scope, g.unit_id]), [['section', 4], ['department', 2]])
})

test('builds one row per effect and per granted unit', () => {
  const body = buildOverrides(
    { 'users.view': 'deny', 'leave.view': '' },
    { [KEY]: [{ scope: 'section', unit_id: 4 }, { scope: 'office', unit_id: 9 }] },
  )
  assert.deepEqual(body, [
    { permission: 'users.view', effect: 'deny' },
    { permission: KEY, effect: 'grant', scope: 'section', unit_id: 4 },
    { permission: KEY, effect: 'grant', scope: 'office', unit_id: 9 },
  ])
})

test('an organization-wide grant or a deny drops the unit grants', () => {
  const grants = { [KEY]: [{ scope: 'section', unit_id: 4 }] }
  assert.deepEqual(buildOverrides({ [KEY]: 'grant' }, grants), [{ permission: KEY, effect: 'grant' }])
  assert.deepEqual(buildOverrides({ [KEY]: 'deny' }, grants), [{ permission: KEY, effect: 'deny' }])
})

test('the signature ignores order and tells scopes apart', () => {
  const a = [
    { permission: KEY, effect: 'grant', scope: 'section', unit_id: 4 },
    { permission: 'users.view', effect: 'deny', scope: 'organization', unit_id: null },
  ]
  const b = [
    { permission: 'users.view', effect: 'deny' },
    { permission: KEY, effect: 'grant', scope: 'section', unit_id: '4' },
  ]
  assert.equal(overridesSignature(a), overridesSignature(b))
  assert.notEqual(
    overridesSignature([{ permission: KEY, effect: 'grant', scope: 'section', unit_id: 4 }]),
    overridesSignature([{ permission: KEY, effect: 'grant', scope: 'department', unit_id: 4 }]),
  )
})

test('labels a grant by its level and unit', () => {
  assert.equal(unitGrantLabel({ scope: 'section', unit_id: 4, unit: { name: 'قسم الرواتب' } }), 'القسم: قسم الرواتب')
  assert.equal(unitGrantLabel({ scope: 'office', unit_id: 9 }), 'المكتب: #9')
})
