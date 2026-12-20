/** Plain helpers for the SUNAA building blocks in sunaa.jsx. */

export const TONES = ['sage', 'sand', 'sky', 'rose', 'lav']

/** Document status → pill. */
export const DOC_STATUS = {
  pending:  { label: 'قيد الاعتماد', tone: 'sand' },
  approved: { label: 'معتمد', tone: 'sage' },
  rejected: { label: 'مرفوض', tone: 'rose' },
}

export function initialsOf(name) {
  return (name ?? '؟').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(' ')
}

/** A stable tone per name, so a person keeps one colour across tables. */
export function toneFor(name) {
  let h = 0
  for (const ch of String(name ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return TONES[h % TONES.length]
}
