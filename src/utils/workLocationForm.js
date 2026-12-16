// Pure helpers for «أماكن العمل»: no imports, so node:test can run them.
//
// A work location has two separate tolerances, both 100 m unless changed:
//   • radius_m        — how far from the point an attendance counts as on site
//   • max_accuracy_m  — the worst GPS accuracy a reading may report and still be judged
// Neither is derived from or limited by the other. The limits mirror
// App\Models\WorkLocation; the server re-checks everything.

export const DEFAULT_RADIUS_M = 100
export const DEFAULT_MAX_ACCURACY_M = 100
export const RADIUS_LIMITS = { min: 10, max: 2000 }
export const ACCURACY_LIMITS = { min: 5, max: 1000 }

const CODE_PATTERN = /^[A-Za-z0-9_-]+$/

export function emptyLocationForm() {
  return {
    name: '',
    code: '',
    address: '',
    latitude: '',
    longitude: '',
    radius_m: String(DEFAULT_RADIUS_M),
    max_accuracy_m: String(DEFAULT_MAX_ACCURACY_M),
    notes: '',
  }
}

export function locationToForm(location) {
  const str = v => (v === null || v === undefined ? '' : String(v))
  return {
    name: str(location?.name),
    code: str(location?.code),
    address: str(location?.address),
    latitude: str(location?.latitude),
    longitude: str(location?.longitude),
    radius_m: str(location?.radius_m ?? DEFAULT_RADIUS_M),
    max_accuracy_m: str(location?.max_accuracy_m ?? DEFAULT_MAX_ACCURACY_M),
    notes: str(location?.notes),
  }
}

function blank(v) {
  return v === null || v === undefined || String(v).trim() === ''
}

function intInRange(value, { min, max }) {
  const s = String(value).trim()
  if (!/^\d+$/.test(s)) return false
  const n = Number(s)
  return n >= min && n <= max
}

/** Field → Arabic message. Empty object when the form can be sent. */
export function validateLocationForm(form) {
  const errors = {}

  if (blank(form.name)) errors.name = 'اسم مكان العمل مطلوب.'
  else if (form.name.trim().length > 150) errors.name = 'اسم مكان العمل طويل جداً.'

  if (blank(form.code)) errors.code = 'رمز مكان العمل مطلوب.'
  else if (!CODE_PATTERN.test(form.code.trim())) errors.code = 'الرمز يقبل الأحرف اللاتينية والأرقام و - و _ فقط.'
  else if (form.code.trim().length > 32) errors.code = 'الرمز يجب ألا يتجاوز 32 حرفاً.'

  const hasLat = !blank(form.latitude)
  const hasLng = !blank(form.longitude)
  if (hasLat !== hasLng) {
    errors[hasLat ? 'longitude' : 'latitude'] = 'أدخل خط العرض وخط الطول معاً.'
  }
  if (hasLat) {
    const lat = Number(form.latitude)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.latitude = 'خط العرض يجب أن يكون بين -90 و 90.'
  }
  if (hasLng) {
    const lng = Number(form.longitude)
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.longitude = 'خط الطول يجب أن يكون بين -180 و 180.'
  }
  if (hasLat && hasLng && Number(form.latitude) === 0 && Number(form.longitude) === 0) {
    errors.latitude = 'الإحداثيات (0، 0) غير صالحة لمكان عمل.'
  }

  if (!intInRange(form.radius_m, RADIUS_LIMITS)) {
    errors.radius_m = `نطاق الحضور يجب أن يكون عدداً صحيحاً بين ${RADIUS_LIMITS.min} و ${RADIUS_LIMITS.max} متر.`
  }
  if (!intInRange(form.max_accuracy_m, ACCURACY_LIMITS)) {
    errors.max_accuracy_m = `الحد الأقصى لدقة الموقع يجب أن يكون عدداً صحيحاً بين ${ACCURACY_LIMITS.min} و ${ACCURACY_LIMITS.max} متر.`
  }

  return errors
}

/** The request body. Coordinates go as numbers or both as null. */
export function locationFormToPayload(form) {
  const hasPoint = !blank(form.latitude) && !blank(form.longitude)
  return {
    name: form.name.trim(),
    code: form.code.trim().toUpperCase(),
    address: blank(form.address) ? null : form.address.trim(),
    latitude: hasPoint ? Number(form.latitude) : null,
    longitude: hasPoint ? Number(form.longitude) : null,
    radius_m: Number(form.radius_m),
    max_accuracy_m: Number(form.max_accuracy_m),
    notes: blank(form.notes) ? null : form.notes.trim(),
  }
}

/**
 * Informational only — never blocks saving. With a tolerance above the radius,
 * readings are accepted for judging that cannot place someone inside or
 * outside with confidence, so more attempts end up «تعذر التحقق من الموقع».
 */
export function toleranceHint(form) {
  const r = Number(form.radius_m)
  const a = Number(form.max_accuracy_m)
  if (!Number.isFinite(r) || !Number.isFinite(a) || a <= r) return null
  return 'الحد الأقصى لدقة الموقع أكبر من نطاق الحضور: القراءات الأقل دقة تُقبل للتقييم، لكن كثيراً منها سيُصنَّف «تعذر التحقق من الموقع» بدل القبول أو الرفض. هذا مسموح، وهو للتنبيه فقط.'
}

/** Rounded to 7 decimals (~1 cm), the precision the database stores. */
export function roundCoord(value) {
  return Math.round(Number(value) * 1e7) / 1e7
}

// ── Permissions — the backend's legacy gates, verbatim ──────────────────────
// Admin and HR (can_view_attendance) hold all three; anyone else only through
// an explicit grant, which /me lists under `permissions`.

function has(user, key) {
  if (!user) return false
  if (user.role === 'admin' || user.can_view_attendance) return true
  return Array.isArray(user.permissions) && user.permissions.includes(key)
}

export const canViewWorkLocations = user => has(user, 'work_locations.view')
export const canManageWorkLocations = user => has(user, 'work_locations.manage')
export const canAssignWorkLocations = user => has(user, 'work_locations.assign')

// ── Bulk assignment ─────────────────────────────────────────────────────────

/**
 * Request body for POST /admin/work-locations/bulk-assign. `selection` is
 * either { userIds } or { filters: { department_ids, section_ids, office_ids,
 * work_location_ids } }. Returns null when nothing narrows the selection —
 * the server refuses to move everyone by an empty request, and so do we.
 */
export function buildBulkAssignment(targetId, selection, { dryRun = false, note = '' } = {}) {
  if (!targetId) return null

  const ids = list => (Array.isArray(list) ? [...new Set(list.map(Number).filter(n => Number.isInteger(n) && n > 0))] : [])

  const body = { target_work_location_id: Number(targetId), dry_run: Boolean(dryRun) }
  if (!blank(note)) body.note = note.trim()

  const userIds = ids(selection?.userIds)
  if (userIds.length) return { ...body, user_ids: userIds }

  const filters = {}
  for (const key of ['department_ids', 'section_ids', 'office_ids', 'work_location_ids']) {
    const values = ids(selection?.filters?.[key])
    if (values.length) filters[key] = values
  }
  if (Object.keys(filters).length === 0) return null

  return { ...body, filters }
}
