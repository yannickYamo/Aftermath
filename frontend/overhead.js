import { schedule } from './faults.js'
import { pulseTicks } from './push-schedule.js'

// The schedule belongs to the original walk. A clean replay can carry the
// same request for provenance without applying its disturbance.
export function pushSetting(original) {
  const { scenario, identity } = original
  if (scenario !== 'push' && scenario !== 'combined' && scenario !== 'compound') return
  const event = identity?.event ?? identity
  if (event?.forceN > 0) return event
}

// Both projections and the glove read the same simulation tick. The cue
// approaches for 360 ms and releases from the last force sample, so it
// cannot follow a falling duck or appear to push the alternative.
export function pushCue(original, row) {
  const event = pushSetting(original)
  if (!event) return
  const anticipation = 18
  const pulses = schedule({
    kind: 'push',
    at: event.at,
    seed: event.seed,
    fromDeg: event.fromDeg,
    secondAt: event.secondAt
  })
  for (const { at, fromDeg } of pulses) {
    const t = row.tick - at
    const gap = Math.max(0, -t, t - pulseTicks) / anticipation
    if (gap >= 1) continue
    const anchor = t >= pulseTicks ? original.rows[at + pulseTicks - 1] : row
    return { fromDeg, gap, anchor, active: row.force > 0 }
  }
}

// The tip faces the trunk. In this projection +X runs to the right and
// +Y runs up, so a clockwise source bearing maps directly to SVG rotation.
export const pushArrow = `<path data-push="" visibility="hidden" fill="#ffa37d"
  stroke="#101619" stroke-width=".18" stroke-linejoin="round"
  d="M1.55 0L3.1 -1.05V-.43H4.8V.43H3.1V1.05Z"/>`

export function pointPush(arrow, original, row, size) {
  const cue = pushCue(original, row)
  if (!cue) {
    arrow.setAttribute('visibility', 'hidden')
    return
  }
  const { anchor, fromDeg, gap, active } = cue
  const x = 100 * anchor.xpos[3],
    y = -100 * anchor.xpos[4]
  arrow.setAttribute('visibility', 'visible')
  arrow.setAttribute('transform', `translate(${x} ${y}) rotate(${fromDeg}) scale(${size})`)
  arrow.setAttribute('opacity', active ? 1 : 0.58 * (1 - gap))
}

// Floor projection in centimetres. Equal scale on both axes, forward to the
// right. Fit both complete recordings once so scrubbing never moves the goal.
export function projectTracks(original, alternative) {
  const tracks = [original, alternative]
    .filter(Boolean)
    .map(({ rows }) => rows.map(({ qpos }) => [100 * qpos[0], -100 * qpos[1]]))
  const points = tracks.flat()
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  // Reserve five marker units on each side for the incoming arrow. The
  // framing stays fixed while scrubbing or switching replay direction.
  const minX = Math.min(-10, ...xs),
    maxX = Math.max(70, ...xs)
  const minY = Math.min(-20, ...ys),
    maxY = Math.max(20, ...ys)
  const edge = pushSetting(original)
    ? 5 * Math.max((maxX - minX) / (33 - 10), (maxY - minY) / (25 - 10))
    : 0
  const left = minX - Math.max(8, edge)
  const right = maxX + Math.max(8, edge)
  const top = minY - Math.max(14, edge)
  const bottom = maxY + Math.max(14, edge)
  return { tracks, left, top, right, bottom }
}

export function overhead(host, { original, alternative, pair, selected }) {
  // Keep the frame fixed across controller switches. Only draw the active run.
  const frame = projectTracks(
    original,
    pair ? pair[selected.policy === 'base' ? 'candidate' : 'base'] : alternative
  )
  const { left, top, right, bottom } = frame
  const tracks = pair ? frame.tracks.slice(0, 1) : frame.tracks
  const width = right - left
  const height = bottom - top
  const size = Math.max(width / 33, height / 25)
  const push = pushSetting(original)
  const paths = tracks.map((track, index) => {
    const ghost = alternative && !index
    const color = ghost ? '#78dbcb' : '#ffce45'
    const dash = ghost ? 'stroke-dasharray="1.4 1"' : ''
    const radius = size * (ghost ? 1.14 : 0.8)
    return `<g stroke="${color}" stroke-width="${size * 0.32}">
      <polyline fill="none" stroke-linejoin="round" stroke-linecap="round" ${dash}/>
      <circle r="${radius}" fill="${ghost ? '#9ce7dc' : '#ffcc25'}" fill-opacity="${ghost ? 0.55 : 1}" ${dash}/>
    </g>`
  })
  host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Overhead paths of the trunk. Forward is right. The shaded region is the position goal.${push ? ' The arrow shows the direction of force.' : ''}" viewBox="${left} ${top} ${width} ${height}">
    <defs><pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0 10V0H10" fill="none" stroke="#526163" stroke-width="0.23"/>
    </pattern></defs>
    <rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#151e21"/>
    <rect x="${left}" y="${top}" width="${width}" height="${height}" fill="url(#grid)"/>
    <rect x="45" y="-20" width="${right - 45}" height="40" fill="#78dbcb" fill-opacity=".10"/>
    <path d="M${right} -20H45V20H${right}" stroke="#78dbcb" fill="none" stroke-width=".39" stroke-dasharray="1 1"/>
    <path d="M0 -20V20 M${left} 0H${right}" stroke="#668c81" fill="none" stroke-width=".23"/>
    <g font-family="Geist Mono,monospace" font-size="${size}" fill="#e3eae7" font-weight="500">
      <text x="0" y="${top + 6}" text-anchor="middle">Start</text>
      <text x="45" y="${top + 6}">45 cm</text>
      <text x="0" y="${bottom - 3}" text-anchor="middle">0</text>
      <text x="45" y="${bottom - 3}">Goal zone</text>
    </g>
    ${paths.join('')}
    ${push ? pushArrow : ''}
  </svg>`
  const arrow = push && host.querySelector('[data-push]')
  const lines = host.querySelectorAll('polyline')
  const markers = host.querySelectorAll('circle')
  const coordinates = tracks.map((track) =>
    track.map(([x, y]) => x.toFixed(3) + ',' + y.toFixed(3))
  )
  return (tick) => {
    for (const [i, points] of tracks.entries()) {
      const [x, y] = points[tick]
      lines[i].setAttribute('points', coordinates[i].slice(0, tick + 1).join(' '))
      markers[i].setAttribute('cx', x)
      markers[i].setAttribute('cy', y)
    }
    if (arrow) pointPush(arrow, original, original.rows[tick], size)
  }
}
