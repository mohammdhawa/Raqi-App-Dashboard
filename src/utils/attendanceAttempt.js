// Geographic attendance on the web: pure helpers for POST /attendance/attempts.
//
// The server decides everything — time, distance, acceptance. The page only
// reports a reading: where, how accurate, and how old the fix is when it is
// sent. Fix age is measured as a difference of two readings of the same
// device clock, so a wrong clock does not matter.
//
// No imports, so `node --test` can load it directly.

/** GET /attendance/context, or what an older backend without it means. */
export function readAttendanceContext(data) {
  if (!data || typeof data !== 'object') return LEGACY_CONTEXT
  return {
    mode: data.mode ?? 'disabled',
    modeLabel: typeof data.mode_label === 'string' ? data.mode_label : '',
    onlineOnly: Boolean(data.online_only),
    showsGeoResult: Boolean(data.shows_geo_result),
    maxFixAgeS: Number.isFinite(data.max_fix_age_s) ? data.max_fix_age_s : 60,
    workLocation: data.work_location ?? null,
  }
}

export const LEGACY_CONTEXT = Object.freeze({
  mode: 'disabled', modeLabel: '', onlineOnly: false, showsGeoResult: false, maxFixAgeS: 60, workLocation: null,
})

/** Whole seconds since the fix was taken; never negative. */
export function fixAgeSeconds(position, now = Date.now()) {
  const at = Number(position?.timestamp)
  if (!Number.isFinite(at) || at <= 0) return 0
  return Math.max(0, Math.round((now - at) / 1000))
}

/**
 * Whether a fix should be taken again before sending: the selfie step can
 * outlast the server's freshness limit. Re-read with a margin so a slow upload
 * does not push it over.
 */
export function needsFreshFix(position, maxFixAgeS, now = Date.now()) {
  return fixAgeSeconds(position, now) > Math.max(5, Math.floor(maxFixAgeS * 0.6))
}

/** A v4 UUID for client_request_id: one per tap, reused by its retries. */
export function newRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = b.map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** The multipart body of POST /attendance/attempts. */
export function buildAttemptForm({ type, position, selfie, clientRequestId, now = Date.now() }) {
  const form = new FormData()
  form.append('type', type)
  form.append('client_request_id', clientRequestId)
  form.append('source', 'web')
  form.append('latitude', String(position.latitude))
  form.append('longitude', String(position.longitude))
  if (Number.isFinite(position.accuracy) && position.accuracy > 0) {
    form.append('accuracy_m', String(Math.round(position.accuracy * 100) / 100))
  }
  form.append('fix_age_s', String(fixAgeSeconds(position, now)))
  form.append('selfie', selfie, `selfie-${now}.jpg`)
  return form
}

/**
 * What an answer from POST /attendance/attempts means for the page.
 *
 *  - accepted: recorded;
 *  - refused: a final answer — retrying the same request would only replay it,
 *    so the capture closes and the message stays on the page;
 *  - retry: the request may not have arrived; the same request id is resent.
 */
export function classifyAttemptAnswer(status, data) {
  if (status === 201) {
    return { outcome: 'accepted', message: data?.message ?? 'تم التسجيل بنجاح.', attempt: data?.attempt ?? null }
  }
  if (status === 200 || status === 422) {
    const errors = data?.errors && typeof data.errors === 'object' ? Object.values(data.errors).flat().join('، ') : ''
    return {
      outcome: 'refused',
      message: errors || data?.message || 'لم يُقبل التسجيل.',
      attempt: data?.attempt ?? null,
    }
  }
  return { outcome: 'retry', message: null, attempt: null }
}
