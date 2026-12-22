import { HZ } from './contract.js'
import { feedbackSample } from './feedback.js'
import joints from './joints.json' with { type: 'json' }
import { names, seconds } from './evidence.js'

export const channels = {
  requested: 'Policy request',
  applied: 'Applied target',
  actual: 'Actual angle'
}
const steps = 5
const ms = (tick) => (tick * 1000) / HZ
const label = (joint) => joint.replaceAll('_', ' ')
const degrees = (rad) => (rad * 180) / Math.PI
function signed(value) {
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs < 0.0005) return '≈0'
  return (value < 0 ? '−' : '+') + abs.toFixed(abs < 0.005 ? 3 : abs < 0.05 ? 2 : 1)
}

// A sweep already verified every pair and the common clean walk. Bind the
// plot to those very pairs, then check both actuator queues at each sample.
export function motorMap({ rows, pairs }) {
  const onset = rows[0].onsetS * HZ
  const at = Math.round(onset)
  if (rows.length !== 4 || Math.abs(at - onset) > 1e-8) throw Error('Invalid motor map onset')
  const columns = rows.map((row) => {
    const pair = pairs.get(row.key)
    if (
      !pair ||
      row.hash !== pair.original.traceHash ||
      row.baseHash !== pair.alternative.traceHash ||
      row.hash !== pair.control.traceHash ||
      pair.original.identity.at !== at ||
      pair.alternative.identity.at !== at ||
      row.scenario !== pair.original.scenario
    )
      throw Error('Motor comparison does not match the experiment')
    return pair
  })
  let peak = 0
  const frames = Array.from({ length: steps + 1 }, (_, step) => {
    const tick = at + step
    const cells = joints.flatMap((joint) =>
      columns.map(({ original, alternative }, index) => {
        const a = feedbackSample(original, tick, joint)
        const b = feedbackSample(alternative, tick, joint)
        const changes = {}
        for (const key of Object.keys(channels)) {
          if (a[key] === null || b[key] === null) throw Error('Incomplete motor response')
          changes[key] = degrees(a[key] - b[key])
          peak = Math.max(peak, Math.abs(changes[key]))
        }
        return { index, joint, setting: rows[index].text, changes }
      })
    )
    return { tick, cells }
  })
  const limit = Math.max(1, Math.ceil(peak / 5) * 5)
  const first = frames.findIndex((frame) => frame.cells.some((c) => c.changes.applied !== 0))
  return { at, rows, frames, limit, initial: first < 0 ? 0 : first }
}

export function motorFrame(map, step, channel) {
  const frame = map.frames[step]
  if (!Number.isInteger(step) || !frame || !Object.hasOwn(channels, channel))
    throw Error('Unknown motor frame')
  const cells = frame.cells.map((cell) => {
    const v = cell.changes[channel]
    return { ...cell, value: v, text: signed(v), size: Math.abs(v) / map.limit }
  })
  const largest = cells.reduce((a, b) => (Math.abs(b.value) > Math.abs(a.value) ? b : a))
  const title = channels[channel]
  const summary =
    largest.value === 0
      ? 'All 56 ' + title.toLowerCase() + ' differences are zero.'
      : 'Largest gap · ' +
        largest.setting +
        ' · ' +
        label(largest.joint) +
        ' · ' +
        largest.text +
        '°'
  return { cells, title, summary, tick: frame.tick, offset: ms(step), largest }
}

// Standalone, script-free instrument export. All labels originate in the
// locked settings and joint contracts. The matrix and scale match the UI.
export function motorFigure(map, step, channel) {
  const { cells, title, summary, tick, offset } = motorFrame(map, step, channel)
  const { rows, limit } = map
  const { scenario, source, durationS } = rows[0]
  const name = names[scenario]
  const traces = rows.map((r) => [r.hash, r.controlHash, r.baseHash])
  const text = (x, y, str, size = 14, color = '#f5f2e7', anchor = 'start', weight = 400) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="' +
    anchor +
    '" font-size="' +
    size +
    '" fill="' +
    color +
    '" font-weight="' +
    weight +
    '">' +
    str.replaceAll('<', '&lt;') +
    '</text>'
  const grid = '#424438',
    muted = '#c3c4b9',
    gold = '#ffcb30',
    mint = '#69dccb'
  const line = (y, c = grid) => '<path d="M36 ' + y + 'H924" stroke="' + c + '"/>'
  const center = (i) => 312 + 168 * i
  const rowY = (i) => 242 + i * 34 + (i >= 5 ? 12 : 0) + (i >= 9 ? 12 : 0)
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="860" viewBox="0 0 960 860" font-family="DejaVu Sans, sans-serif">
<title>Aftermath · ${name} · ${title} differences at ${seconds(tick)}</title>
<desc>Degrees, disturbed minus clean. Trace SHA-256 in column order, disturbed, unchanged and clean per setting. ${JSON.stringify(traces)}</desc>
<rect width="960" height="860" rx="16" fill="#1b1a16"/>`,
    text(36, 43, 'AFTERMATH   /   MICRODUCK     +     50 Hz', 14, mint, 'start', 700),
    text(
      924,
      43,
      (source === 'worker' ? 'LIVE' : 'RECORDED') + ' SIMULATION   /   ' + durationS + ' s',
      14,
      muted,
      'end'
    ),
    text(36, 93, name + '   /   ' + title, 31, '#fffef9', 'start', 700),
    text(924, 93, seconds(tick) + '    +' + offset + ' ms', 22, gold, 'end', 700),
    text(
      36,
      128,
      'Disturbed minus clean  ·  degrees     /     Onset ' +
        seconds(map.at) +
        '     /     Fixed scale ±' +
        limit +
        '°',
      16,
      muted
    ),
    line(151),
    text(36, 189, 'Driven joint', 15, muted)
  ]
  rows.forEach((r, i) => out.push(text(center(i), 189, r.text, 18, '#fffef9', 'middle', 700)))
  for (let i = 0; i < joints.length; i++) {
    const y = rowY(i)
    const name = label(joints[i])
    out.push(line(y - 22), text(36, y + 1, name[0].toUpperCase() + name.slice(1), 15))
  }
  for (const { index, joint, value, size, text: reading } of cells) {
    const x = center(index),
      y = rowY(joints.indexOf(joint))
    const width = 73 * size
    const color = value < 0 ? mint : value > 0 ? gold : muted
    out.push(
      `<path d="M${x - 73} ${y + 8}h146" stroke="${grid}" stroke-width="2"/>
      <path d="M${x} ${y + 4}v8" stroke="${muted}"/>
      <rect x="${value < 0 ? x - width : x}" y="${y + 6}" width="${width}" height="4" fill="${color}"/>`,
      text(x, y, reading, 16, color, 'middle', 600)
    )
  }
  out.push(
    line(728),
    text(36, 764, summary, 19, '#fffef9', 'start', 700),
    text(
      36,
      799,
      'Negative values extend left. Positive values extend right. The scale spans all three signals over the first 100 ms.',
      14,
      muted
    ),
    text(
      36,
      827,
      'Four unchanged repeats matched. One onset per setting. A target difference alone cannot identify a faulty motor.',
      14,
      muted
    ),
    '</svg>'
  )
  return out.join('\n')
}
