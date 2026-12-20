// A user's permission overrides, as the drawer edits them and as
// PUT /admin/users/{id}/permission-overrides takes them.
//
// Two kinds share the endpoint:
//   effects     { [key]: 'grant' | 'deny' }  — the whole organization;
//   unitGrants  { [key]: [{ scope, unit_id, unit }] } — a grant limited to
//               departments, sections or offices, for the permissions the
//               catalog marks `unit_scopable` (attendance tracking).
// An organization-wide grant or a deny makes a permission's unit grants moot,
// and the server refuses both together, so they are dropped on the way out.

const isUnitScope = scope => scope && scope !== 'organization'

/** The API's override list → the drawer's two maps. */
export function splitOverrides(list = []) {
  const effects = {}
  const unitGrants = {}
  for (const o of list) {
    if (!o?.permission) continue
    if (isUnitScope(o.scope)) {
      ;(unitGrants[o.permission] ??= []).push({ scope: o.scope, unit_id: o.unit_id, unit: o.unit ?? null })
    } else {
      effects[o.permission] = o.effect
    }
  }
  return { effects, unitGrants }
}

/** The drawer's two maps → the PUT body's `overrides`. */
export function buildOverrides(effects = {}, unitGrants = {}) {
  const out = []
  for (const [permission, effect] of Object.entries(effects)) {
    if (effect) out.push({ permission, effect })
  }
  for (const [permission, grants] of Object.entries(unitGrants)) {
    if (effects[permission]) continue
    for (const g of grants ?? []) {
      out.push({ permission, effect: 'grant', scope: g.scope, unit_id: g.unit_id })
    }
  }
  return out
}

/** A stable fingerprint of an override list, to tell whether anything changed. */
export function overridesSignature(list = []) {
  return JSON.stringify(
    list
      .filter(o => o?.permission && o.effect)
      .map(o => [o.permission, o.effect, isUnitScope(o.scope) ? o.scope : 'organization', isUnitScope(o.scope) ? Number(o.unit_id) : 0])
      .sort((a, b) => a.join('|').localeCompare(b.join('|'))),
  )
}

export const UNIT_LEVEL_LABELS = {
  department: 'الإدارة',
  section: 'القسم',
  office: 'المكتب',
}

/** «القسم: قسم الرواتب» */
export function unitGrantLabel(grant) {
  const level = UNIT_LEVEL_LABELS[grant?.scope] ?? grant?.unit?.label ?? ''
  const name = grant?.unit?.name ?? `#${grant?.unit_id}`
  return level ? `${level}: ${name}` : name
}
