/**
 * The SUNAA hero drawing: an isometric line drawing of a building cluster
 * and a tower crane over a site grid. It is drawn once, from the design
 * source, into a static SVG string; nothing in it comes from user data.
 */
function buildMarkup() {
  const p = (x, y, z) => [265 + x * 0.96 - y * 0.87, 138 + x * 0.22 + y * 0.32 - z]
  const f = n => n.toFixed(1)
  const pts = a => a.map(q => q.map(f).join(',')).join(' ')
  let out = ''

  const line = (a, b, c = '#a4bd9b', w = 0.64) => {
    out += `<path d="M${a.map(f).join(' ')}L${b.map(f).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}"/>`
  }
  const poly = (a, fill) => {
    out += `<polygon points="${pts(a)}" fill="${fill}" stroke="#a4bd9b" stroke-width=".85"/>`
  }

  // Site grid
  for (let t = -230; t < 240; t += 17) {
    line(p(-230, t, 0), p(205, t, 0), '#4c745933', 0.75)
    line(p(t, -140, 0), p(t, 160, 0), '#7e997244', 0.65)
  }

  // One block: two lit faces, a roof, floor lines and window mullions.
  function block(x, y, z, a, b, h, spacing) {
    const q = (u, v, w) => p(x + u, y + v, z + w)
    poly([q(0, b, 0), q(a, b, 0), q(a, b, h), q(0, b, h)], '#345f47')
    poly([q(a, b, 0), q(a, 0, 0), q(a, 0, h), q(a, b, h)], '#224b39')
    poly([q(0, 0, h), q(a, 0, h), q(a, b, h), q(0, b, h)], '#527659')
    for (let k = spacing; k < h; k += spacing) {
      line(q(0, b, k), q(a, b, k))
      line(q(a, b, k), q(a, 0, k))
      line(q(0, b, k - 1.7), q(a, b, k - 1.7), '#79967c', 0.4)
    }
    for (let u = 5; u < a; u += 7) line(q(u, b, 0), q(u, b, h), '#8fa88c', 0.55)
    for (let v = 5; v < b; v += 7) line(q(a, v, 0), q(a, v, h), '#70917a', 0.55)
    for (let u = 6; u < a; u += 12) line(q(u, 0, h), q(u, b, h), '#779276', 0.45)
  }

  block(-139, -18, 0, 55, 33, 51, 8); block(-131, -15, 51, 39, 26, 5, 7)
  block(-71, -57, 0, 65, 47, 102, 10); block(-67, -53, 102, 57, 38, 5, 8); block(-55, -43, 107, 23, 17, 4, 8)
  block(2, -51, 0, 57, 40, 77, 9); block(6, -47, 77, 49, 32, 5, 8)
  block(-78, 3, 0, 102, 39, 39, 8); block(-74, 7, 39, 94, 31, 3, 8)
  block(37, 1, 0, 39, 27, 24, 8)

  // Tower crane, in bronze
  const gold = '#d2bc8e'
  for (let j = 0; j < 11; j++) {
    line([132, 163 - j * 10], [139, 153 - j * 10], gold)
    line([139, 163 - j * 10], [132, 153 - j * 10], gold)
  }
  line([132, 53], [132, 163], gold, 1); line([139, 53], [139, 163], gold, 1)
  for (let x = 94; x < 225; x += 10) { line([x, 52], [x + 5, 46], gold); line([x + 5, 46], [x + 10, 52], gold) }
  line([94, 46], [234, 46], gold); line([94, 52], [234, 52], gold)
  line([94, 46], [135, 31], gold); line([135, 31], [218, 46], gold); line([135, 31], [135, 46], gold)
  line([211, 52], [211, 73], gold)

  return out
}

const MARKUP = buildMarkup()

export default function ArchDrawing({ className, style }) {
  return (
    <svg
      viewBox="0 0 520 193" preserveAspectRatio="xMidYMid meet"
      className={className} style={style} aria-hidden="true" focusable="false"
      dangerouslySetInnerHTML={{ __html: MARKUP }}
    />
  )
}
