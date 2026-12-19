/**
 * A count with its noun in the right Arabic form, digits in Arabic-Indic.
 *
 * `forms` is [one, two, few (3–10), many (11+)]. The one and two forms carry
 * the number in the word itself ("مستند واحد", "مستندان"), so they are used
 * as they are; the others are prefixed with the figure.
 */
export function arCount(n, [one, two, few, many]) {
  if (typeof n !== 'number') return `${n} ${few}`
  if (n === 1) return one
  if (n === 2) return two
  const figure = n.toLocaleString('ar-EG')
  const mod = n % 100
  return `${figure} ${mod >= 3 && mod <= 10 ? few : many}`
}
