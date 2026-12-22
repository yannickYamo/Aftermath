import { insignia } from './identity.js'
import { names, seconds } from './evidence.js'
import { centimetres } from './paired.js'
import tracks from '../reports/fleet-tracks.json' with { type: 'json' }

// Standalone vector print. All coordinates use metres, the same scale on
// both axes. The finish marks use the unrounded study positions.
export function fleetPrint({ fleet, history }, number) {
  const stage = history.at(-1)
  const m = fleet.missions[number - 1]
  if (!m || m.number !== number || !stage.missionNumbers.includes(number))
    throw Error('Select a mission from this cohort')
  const { base, run } = m
  const pair = [base, run]
  const xy = pair.map((p) => tracks.tracks[p.traceHash])
  const scale = Math.min(
    885,
    198000 / Math.max(...xy.flat().map((n, i) => (i % 2 ? Math.abs(n) : 0)))
  )
  const x = (v) => +(84 + scale * v).toFixed(2)
  const y = (v) => +(366 - scale * v).toFixed(2)
  const yellow = '#ffce45',
    mint = '#78dbcb',
    ink = '#f2f1e8',
    dim = '#abb9b9'
  const line = (x1, y1, x2, y2, stroke, width = 1) =>
    `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${stroke}" stroke-width="${width}"/>`
  const text = (a, b, s, size = 16, fill = ink, bold = false) =>
    `<text x="${a}" y="${b}" font-size="${size}" fill="${fill}"${bold ? ' font-family="DejaVu Sans,sans-serif" font-weight="bold"' : ''}>${s}</text>`
  const status = stage.rollback
    ? 'Automatic rollback'
    : stage.percent
      ? stage.percent + '% rehearsal'
      : 'Shadow comparison'
  const score = (r) =>
    r.fallAt !== null ? 'Fall ' + seconds(r.fallAt) : r.success ? 'Finished' : 'Missed'
  const outcome =
    m.outcome === 'loss'
      ? 'Lost mission'
      : m.outcome === 'gain'
        ? 'New finish'
        : m.extraFall
          ? 'New fall'
          : 'Same outcome'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="680" viewBox="0 0 1200 680" role="img" aria-labelledby="t d" font-family="DejaVu Sans Mono,monospace">
<title id="t">${status} · ${names[run.scenario]} at ${seconds(run.at)}</title>
<desc id="d">Simulated top view. Current finished ${stage.base} and Update finished ${stage.candidate} of ${stage.n}. Mission ${number}. Current ${score(base)}. Update ${score(run)}.</desc>
<rect width="1200" height="680" fill="#101619"/>
<g transform="translate(38 23)">${insignia}</g>
${text(104, 48, 'AFTERMATH   /   MISSION CONTROL', 18, ink, true)}
${text(830, 47, 'MICRODUCK     /     SIMULATION', 16, mint)}
${line(40, 78, 1160, 78, '#405054')}
${text(42, 129, status, 38, ink, true)}
${text(830, 120, stage.percent ? stage.n + ' OF ' + fleet.missions.length + ' MISSIONS (' + stage.percent + '%)' : 'ALL ' + stage.n + ' MISSIONS', 18, yellow)}
<rect x="40" y="155" width="754" height="428" fill="#161f22"/>
<rect x="${x(0.45)}" y="${y(0.2)}" width="${794 - x(0.45)}" height="${y(-0.2) - y(0.2)}" fill="#203a33"/>
${Array.from({ length: 9 }, (_, i) => line(x(i / 10), 155, x(i / 10), 583, '#334144')).join('')}
${Array.from({ length: 11 }, (_, i) => y((i - 5) / 10))
  .filter((v) => v > 155 && v < 583)
  .map((v) => line(40, v, 794, v, '#334144'))
  .join('')}
${line(40, y(0), 794, y(0), '#65797b')}
<path d="M794 ${y(0.2)}H${x(0.45)}V${y(-0.2)}H794" fill="none" stroke="#9ac6ad" stroke-width="2" stroke-dasharray="6 6"/>
${text(x(0.45) + 10, y(0.2) + 24, 'FINISH ZONE', 14, '#c1deca')}
${text(57, 181, 'TOP VIEW   /   FORWARD →', 14, dim)}
${line(60, 555, x(0.1) - 24, 555, dim, 3)}
${text(60, 543, '10 cm', 14, dim)}
${pair
  .map((p, i) => {
    const color = i ? yellow : mint
    const points = Array.from(
      { length: 61 },
      (_, t) => x(xy[i][2 * t] / 1000) + ',' + y(xy[i][2 * t + 1] / 1000)
    )
    const marker = i ? '<circle r="7"/>' : '<rect x="-6" y="-6" width="12" height="12"/>'
    return `<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="4" ${i ? '' : 'stroke-dasharray="9 5"'} stroke-linejoin="round"/>
      <g transform="translate(${x(p.x)} ${y(p.y)})" fill="${color}" stroke="#101619" stroke-width="2">${marker}</g>`
  })
  .join('')}
${text(830, 180, 'COMPLETIONS   /   ' + fleet.study.toUpperCase(), 15, dim)}
${text(830, 232, stage.base + ' → ' + stage.candidate, 46, ink, true)}
${text(830, 268, stage.gains + ' gained   /   ' + stage.losses + ' lost', 18)}
${line(830, 302, 1160, 302, '#405054')}
${text(830, 338, 'MISSION ' + String(number).padStart(2, '0') + '   /   ' + outcome.toUpperCase(), 16, dim)}
${text(830, 378, names[run.scenario] + ' · ' + seconds(run.at), 24, ink, true)}
${text(830, 425, 'OFF CENTER AT 6 s', 15, dim)}
${pair.map((p, i) => text(830, 463 + i * 36, (i ? '● Update  ' : '■ Current ') + centimetres(Math.abs(p.y)) + ' cm · ' + score(p), 17, i ? yellow : mint)).join('')}
${text(830, 563, 'LIMIT   /   UNDER 20 cm', 16, dim)}
${line(40, 611, 1160, 611, '#405054')}
${text(42, 650, 'Paired from reset · 10 Hz map · 50 Hz scores', 16, dim)}
${text(763, 650, 'SHA-256   ' + base.traceHash.slice(0, 12) + ' / ' + run.traceHash.slice(0, 12), 15, dim)}
</svg>\n`
}
