import { pushLabel } from './push-schedule.js'
import { settingsLabel } from './mixes.js'
import { isSurface, surfaceLabel } from './surface-view.js'
import { insignia, lettering } from './identity.js'
import { HZ } from './contract.js'
import { traceLabels, degrees, findings, names, seconds } from './evidence.js'
import { plotData, drawing } from './telemetry.js'

// Body IDs are the preorder of the pinned backlash MJCF, including world at 0.
// Compare origins in world space, never pixels, slip distances or joint angles.
export const landmarks = [
  [1, 'Trunk'],
  [6, 'Left ankle'],
  [15, 'Right ankle']
]
export function offsets(a, b) {
  return landmarks.map(([id, label]) => {
    const i = id * 3
    const d = (k) => a.xpos[i + k] - b.xpos[i + k]
    const mm = 1000 * Math.hypot(d(0), d(1), d(2))
    if (!Number.isFinite(mm)) throw Error('Missing body position')
    return { label, mm }
  })
}
export function lengthLabel(mm) {
  if (mm === 0) return '0 mm'
  if (mm < 0.005) return '<0.01 mm'
  return mm < 10 ? mm.toFixed(2) + ' mm' : (mm / 10).toFixed(1) + ' cm'
}

// Internal presentation helper. The caller must first pass comparison.compare.
export function printData(context) {
  const { original, alternative, control, first } = context
  if (
    !control ||
    !original.traceHash ||
    original.traceHash !== control.traceHash ||
    !alternative?.traceHash ||
    !Number.isInteger(first) ||
    first <= original.identity.at
  )
    throw Error('Missing comparison evidence')
  const { gap, title, before } = findings(original, alternative, first)
  const lead = offsets(original.rows[first], alternative.rows[first]).sort((a, b) => b.mm - a.mm)[0]
  const at = original.identity.at
  const late =
    before.fall !== null && before.fall > first && before.fall < gap.tick
      ? before.fall
      : Math.round(first + 0.76 * (gap.tick - first))
  const ticks = [...new Set([at, first, Math.round((first + late) / 2), late, gap.tick])].sort(
    (a, b) => a - b
  )
  const frames = ticks.map((tick) => ({
    tick,
    label:
      tick === at
        ? 'Intervention'
        : tick === first
          ? 'First split'
          : tick === gap.tick
            ? 'Largest tilt gap'
            : tick === before.fall
              ? 'Fall begins'
              : 'In motion'
  }))
  return { lead, frames, gap, title }
}

const mint = '#78dbcb',
  gold = '#ffce45'
// A kinematic diagram, not a CAD silhouette. Orthographic view of every
// body origin from a fixed azimuth. Each pose is centred on its trunk in
// the horizontal direction. Vertical coordinates share the same floor.
function skeleton(row, color) {
  const point = (id) => {
    const j = 3 * id,
      p = row.xpos
    const x = (p[j] - p[3]) * 0.8 + (p[j + 1] - p[4]) * 0.6
    return [x * 480, -p[j + 2] * 480].map((n) => n.toFixed(2)).join(' ')
  }
  function chain(ids, width) {
    return '<path fill="none" stroke-width="' + width + '" d="M' + ids.map(point).join(' L') + '"/>'
  }
  const nodes = [1, 5, 6, 9, 14, 15]
    .map((i) => {
      const [x, y] = point(i).split(' ')
      return `<circle cx="${x}" cy="${y}" r="${i === 1 ? 5 : 3}" fill="#111719" stroke-width="2.4"/>`
    })
    .join('')
  return `<g stroke="${color}" stroke-linejoin="round" stroke-linecap="round">
    <g opacity=".65">${chain([1, 2, 3, 4, 5, 6], 4)}</g>
    ${chain([1, 11, 12, 13, 14, 15], 5)}${chain([1, 7, 8, 9], 5)}
    ${chain([9, 10], 12)}${nodes}</g>`
}

export function motionPrint(context) {
  const { original, alternative, first, source } = context
  const { lead, frames, gap, title } = printData(context)
  const hashes = [original, alternative].map((r) => r.traceHash)
  if (!hashes.every((s) => /^[0-9a-f]{64}$/.test(s))) throw Error('Missing trace digest')
  const { scenario, identity } = original
  const change = isSurface(scenario) ? surfaceLabel(identity.event) : {
    push: pushLabel(identity),
    compound: scenario === 'compound' ? settingsLabel(identity.input) : '',
    slip: 'friction ' + identity.friction,
    delay: (1000 * identity.lagTicks) / HZ + ' ms'
  }[scenario]
  const multiple = scenario === 'compound' && identity.input.events.length > 2
  const label = multiple ? traceLabels(original).join(' vs ') :
    scenario === 'compound' && identity.input.events.length === 1 ? change : names[scenario] + ' · ' + change
  const time = seconds(gap.tick)
  const mode = source === 'worker' ? 'Local simulation' : 'Recorded simulation'
  const tilt = plotData(context, 'tilt', false)
  const threshold =
    tilt.signal.limit <= tilt.ticks.at(-1)
      ? '<text x="232" y="646" fill="#e9ab87" class="mono">Fall · ≥1.2 rad for 5 samples</text>'
      : ''
  const plot = drawing(tilt, 902, 138, gap.tick, false)
  const beat = frames
    .map(({ tick, label }, i) => {
      const column = (260 + (i * 596) / (frames.length - 1)).toFixed(1)
      const pose = (row, y, color) => `<g transform="translate(0 ${y})">
      ${skeleton(row, color)}<text class="mono" fill="${color}" y="22">${degrees(row)}</text></g>`
      return `<g transform="translate(${column} 0)" text-anchor="middle">
      <text y="210" font-weight="bold">${label}</text><text y="231" class="mono">${seconds(tick)}</text>
      <path class="guide" d="M0 244V555" stroke-dasharray="2 6"/>
      ${pose(original.rows[tick], 369, mint)}${pose(alternative.rows[tick], 540, gold)}</g>`
    })
    .join('')
  const firstReading = lengthLabel(lead.mm).replace('<', '&lt;')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 892" width="1000" height="892">
<title>Aftermath · ${label} · ${title}</title>
<desc>${multiple ? change + ". " : ""}World-space separation of the ${lead.label.toLowerCase()} at the first physical split. Body origins centred horizontally per pose. Trunk tilt in degrees. Original and alternative SHA-256 · ${hashes.join(' / ')}</desc>
<style>
text{font:16px sans-serif}.mono,.plot text{font:14px monospace}.guide,.grid{stroke:#3b4547}
.series{fill:none;stroke-width:2.8;stroke-linejoin:round}.s0{stroke:${mint}}.s1{stroke:${gold}}
polyline.s0{stroke-dasharray:6 4}.spread{fill:#85f6da;fill-opacity:.10}.boundary{stroke:#e9ab87;stroke-dasharray:4 4}
.onset,.fork{stroke:#98bbba;stroke-dasharray:2 4}.diamond{fill:white}.cursor line{stroke:white}.cursor circle{fill:#111719;stroke-width:2}
</style>
<rect width="1000" height="892" fill="#111719"/>
<g fill="#f8faf1">
<g transform="translate(50 30)">${insignia}${lettering}</g>
<text x="950" y="55" class="mono" text-anchor="end">MOTION PRINT  /  MICRODUCK  /  ${mode.toUpperCase()}</text>
<text x="50" y="125" style="font:bold 40px sans-serif">${title}</text>
<text x="950" y="121" style="font:20px sans-serif" text-anchor="end">${label}</text>
<text x="50" y="158">At ${seconds(first)}, the ${lead.label.toLowerCase()} positions differed by ${firstReading}. The largest tilt gap was ${degrees(gap)} at ${time}.</text>
<path class="guide" d="M50 81H950M50 180H950M50 369H950M50 540H950"/>
<g fill="${mint}"><text x="50" y="306" style="font:bold 19px sans-serif">Original</text><text x="50" y="331">${multiple ? traceLabels(original)[0] : names[scenario]}</text></g>
<g fill="${gold}"><text x="50" y="477" style="font:bold 19px sans-serif">Alternative</text><text x="50" y="502">${traceLabels(original)[1]}</text></g>
${beat}
<text x="50" y="600" class="mono">Body origins · centred on each trunk · selected times · trunk tilt from vertical</text>
<text x="50" y="646" style="font:bold 18px sans-serif">Trunk tilt (°)</text>${threshold}
<text x="950" y="646" text-anchor="end" class="mono">Dashed · original     Solid · alternative</text>
<g class="plot" transform="translate(49 648)">${plot.markup}</g>
<path class="guide" d="M50 830H950"/>
<text x="50" y="862">Unchanged replay matched · MuJoCo 3.5.1 · 50 Hz</text>
<text class="mono" x="950" y="862" text-anchor="end">SHA-256 · ${hashes.map((h) => h.slice(0, 12)).join(' / ')}</text>
</g></svg>`
}

// Every button goes back to the verified pair on the lab clock. Draw each
// diagram in a fresh viewBox so fingers can select a frame on small screens.
export function openPrint(dialog, context, go, save) {
  const { original, alternative, first } = context
  const { lead, frames, gap } = printData(context)
  const article = dialog.querySelector('article')
  article.innerHTML = `<section id="motionSheet">
    <small>Microduck · ${context.source === 'worker' ? 'Live simulation' : 'Recorded trials'}</small>
    <h2>Motion print</h2>
    <p id="printLead"></p>
    <p>Choose a moment to see both walks in the lab.</p>
    <div id="printActions"><span>Original</span><span>${traceLabels(original)[1]}</span></div>
    <div id="printFrames"></div>
    <button id="savePrint">Save motion print ↓</button>
    <p>Each diagram connects simulated body origins, centered on the trunk. Angles show trunk tilt from vertical. The times are selected events, spaced unevenly in the walk.</p>
    <p>The first distance is the largest of three 3D separations at that instant, measured at the trunk and both ankles. It cannot establish how far a foot slid on the floor.</p>
    </section>`
  const sheet = article.querySelector('#motionSheet')
  sheet.querySelector('#printLead').textContent =
    'At ' +
    seconds(first) +
    ', the ' +
    lead.label.toLowerCase() +
    ' positions differed by ' +
    lengthLabel(lead.mm) +
    '. The largest tilt gap was ' +
    degrees(gap) +
    ' at ' +
    seconds(gap.tick) +
    '.'
  for (const { tick, label } of frames) {
    const a = original.rows[tick],
      b = alternative.rows[tick]
    const button = document.createElement('button')
    button.dataset.frame = tick
    button.innerHTML = `<span>${label}</span><b>${seconds(tick)}</b>
      <svg viewBox="-78 -138 156 148" aria-hidden="true">${skeleton(a, mint)}</svg>
      <b>${degrees(a)}</b>
      <svg viewBox="-78 -138 156 148" aria-hidden="true">${skeleton(b, gold)}</svg>
      <b>${degrees(b)}</b>`
    button.setAttribute(
      'aria-label',
      [
        label,
        seconds(tick),
        'Original tilt ' + degrees(a),
        traceLabels(original)[1] + ' tilt ' + degrees(b)
      ].join(', ')
    )
    button.onclick = () => {
      dialog.close()
      go(tick)
    }
    sheet.querySelector('#printFrames').append(button)
  }
  sheet.querySelector('#savePrint').onclick = () => save(motionPrint(context))
  dialog.addEventListener('close', () => sheet.remove(), { once: true })
  dialog.showModal()
  dialog.scrollTop = 0
  sheet.querySelector('[data-frame]').focus({ preventScroll: true })
}
