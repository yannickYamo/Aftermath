import { pointPush, pushArrow, pushSetting } from './overhead.js'

// A bounded plan view for browsers without WebGL. Follow the two world
// positions together. The deck translates under them in the original lap.
export function runMap(host) {
  host.innerHTML = `<svg viewBox="-50 -30 100 60" role="img" aria-label="Top view of the current walk, forward to the right. Grid spacing 10 cm. An arrow indicates push direction.">
    <defs><pattern id="deckGrid" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0 10V0H10" fill="none" stroke="#627071" stroke-width=".25"/>
    </pattern></defs>
    <rect fill="url(#deckGrid)" width="500" height="500" x="-250" y="-250"/>
    <g stroke-width=".6" fill="none">
      <polyline stroke="#78dbcb" stroke-dasharray="1.4 1"/>
      <polyline stroke="#ffce45"/>
      <circle r="4" stroke="#78dbcb" stroke-dasharray="1.4 1"/>
      <circle r="3" fill="#ffce45"/>
    </g>${pushArrow}</svg>`
  const svg = host.querySelector('svg')
  const arrow = host.querySelector('[data-push]')
  const dots = host.querySelectorAll('circle')
  const paths = host.querySelectorAll('polyline')
  const grid = host.querySelector('pattern')
  const x = (r) => 100 * r.xpos[3], y = (r) => -100 * r.xpos[4]
  return (a, b, { original, alternative }) => {
    const other = b || a
    // Fit an incoming arrow at either extreme of a paired trajectory.
    const margin = pushSetting(original) ? 36 : 24
    const w = Math.max(82, margin + Math.abs(x(a) - x(other)), margin / .6 + 2 * Math.abs(y(a) - y(other)))
    const cx = (x(a) + x(other)) / 2, cy = (y(a) + y(other)) / 2
    svg.setAttribute('viewBox', [cx - w / 2, cy - .3 * w, w, .6 * w].join(' '))
    grid.setAttribute('patternTransform', 'translate(0 ' + -100 * (a.platform?.[0] ?? 0) + ')')
    pointPush(arrow, original, a, 3.4)
    for (let i = 0; i < 2; i++) {
      const r = i ? other : a
      const rows = (i && b ? alternative : original).rows
      for (const el of [dots[i], paths[i]]) el.setAttribute('opacity', !i && !b ? 0 : 1)
      dots[i].setAttribute('cx', x(r))
      dots[i].setAttribute('cy', y(r))
      paths[i].setAttribute('points', rows.slice(Math.max(0, r.tick - 50), r.tick + 1)
        .map((p) => x(p) + ',' + y(p)).join(' '))
    }
  }
}
