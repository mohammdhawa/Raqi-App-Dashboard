// node --test src/utils/attendanceShift.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { workedMinutes, formatClock } from './attendanceShift.js'

// The shape readDayStatus (attendanceCapture.js) returns, cut to what is read.
function readDayStatus(records) {
  const ordered = records.filter(r => !r.is_rejected)
  return {
    ordered,
    hasCheckOut: ordered.some(r => r.type === 'check_out'),
    lastCheckIn: [...ordered].reverse().find(r => r.type === 'check_in') ?? null,
  }
}

const at = iso => ({ recorded_at: iso })

test('nothing recorded yet has no worked time', () => {
  assert.equal(workedMinutes(readDayStatus([])), null)
})

test('on shift counts whole minutes since the check-in that stands', () => {
  const status = readDayStatus([
    { ...at('2026-12-20T07:00:00'), type: 'check_in', is_rejected: true },
    { ...at('2026-12-20T07:24:00'), type: 'check_in' },
  ])
  const now = new Date('2026-12-20T11:06:30').getTime()
  assert.equal(workedMinutes(status, now), 222)
})

test('a closed day reads the stored work hours, not the clock', () => {
  const status = readDayStatus([
    { ...at('2026-12-20T07:24:00'), type: 'check_in' },
    { ...at('2026-12-20T15:30:00'), type: 'check_out', work_hours: 8.1 },
  ])
  assert.equal(workedMinutes(status, Date.now()), 486)
})

test('the clock pads hours and minutes', () => {
  assert.equal(formatClock(222), '03:42')
  assert.equal(formatClock(5), '00:05')
  assert.equal(formatClock(null), '--:--')
})
