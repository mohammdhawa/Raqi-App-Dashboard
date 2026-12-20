// node --test src/utils/attendanceAttempt.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAttemptForm, classifyAttemptAnswer, fixAgeSeconds, needsFreshFix, newRequestId, readAttendanceContext,
} from './attendanceAttempt.js'

test('an older backend without /attendance/context reads as disabled', () => {
  assert.equal(readAttendanceContext(undefined).mode, 'disabled')
  assert.equal(readAttendanceContext(undefined).onlineOnly, false)
})

test('the context is read, not assumed', () => {
  const ctx = readAttendanceContext({
    mode: 'monitoring', mode_label: 'مراقبة', online_only: true, shows_geo_result: false, max_fix_age_s: 90,
    work_location: { name: 'مكتب حلب', radius_m: 80, max_accuracy_m: 40 },
  })
  assert.deepEqual([ctx.mode, ctx.modeLabel, ctx.onlineOnly, ctx.maxFixAgeS, ctx.workLocation.radius_m], ['monitoring', 'مراقبة', true, 90, 80])
})

test('fix age is a difference of the same clock', () => {
  assert.equal(fixAgeSeconds({ timestamp: 1_000_000 }, 1_012_400), 12)
  assert.equal(fixAgeSeconds({ timestamp: 2_000_000 }, 1_000_000), 0)
  assert.equal(fixAgeSeconds({}, 5), 0)
})

test('a fix is re-read before it gets close to the limit', () => {
  assert.equal(needsFreshFix({ timestamp: 0 + 1 }, 60, 30_000), false)
  assert.equal(needsFreshFix({ timestamp: 1 }, 60, 40_000), true)
})

test('request ids are v4 uuids', () => {
  assert.match(newRequestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('the form carries the reading and no client time', () => {
  const form = buildAttemptForm({
    type: 'check_in',
    position: { latitude: 36.2, longitude: 37.1, accuracy: 23.456, timestamp: 1_000 },
    selfie: new Blob(['x'], { type: 'image/jpeg' }),
    clientRequestId: 'abc',
    now: 4_000,
  })
  assert.equal(form.get('type'), 'check_in')
  assert.equal(form.get('source'), 'web')
  assert.equal(form.get('client_request_id'), 'abc')
  assert.equal(form.get('accuracy_m'), '23.46')
  assert.equal(form.get('fix_age_s'), '3')
  assert.equal(form.get('recorded_at'), null)
})

test('answers map to accepted, a final refusal, or a retry', () => {
  assert.equal(classifyAttemptAnswer(201, { message: 'تم' }).outcome, 'accepted')
  const refused = classifyAttemptAnswer(200, { message: 'خارج النطاق', attempt: { status: 'geo_rejected' } })
  assert.deepEqual([refused.outcome, refused.message, refused.attempt.status], ['refused', 'خارج النطاق', 'geo_rejected'])
  assert.equal(classifyAttemptAnswer(422, { errors: { selfie: ['مطلوبة'] } }).message, 'مطلوبة')
  assert.equal(classifyAttemptAnswer(503, {}).outcome, 'retry')
})
