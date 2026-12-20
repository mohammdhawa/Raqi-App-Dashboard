// Today's worked time for the check-in page's clock.
// Kept free of imports so it runs under node --test.

function parseApiDate(value) {
  if (!value) return null
  const d = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Minutes worked today, from a `readDayStatus` result: the check-out's stored
 * `work_hours` once the day is closed, the time since check-in while on shift,
 * and null before any check-in.
 */
export function workedMinutes(status, now = Date.now()) {
  const out = status?.ordered?.find(r => r.type === 'check_out')
  if (status?.hasCheckOut) {
    const hours = Number(out?.work_hours)
    return Number.isFinite(hours) ? Math.max(0, Math.round(hours * 60)) : null
  }
  const since = parseApiDate(status?.lastCheckIn?.recorded_at)
  if (!since) return null
  return Math.max(0, Math.floor((now - since.getTime()) / 60000))
}

/** "HH:MM" for a number of minutes, "--:--" when unknown. */
export function formatClock(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return '--:--'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
