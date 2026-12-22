import { sampleTick, schedule } from './faults.js'
import { inputSignal } from './response.js'
import joints from './joints.json' with { type: 'json' }
import { END, HZ } from './contract.js'
import { traceLabels, names, seconds } from './evidence.js'
import { lateral, lateralLimit, centimetres } from './paired.js'

const signals = {
  speed: {
    name: 'Requested speed',
    unit: ' cm/s',
    hold: true,
    // The last interval is [5.98, 6.00). Its command extends to the
    // right edge. The observation computed at END never reaches inference.
    value: (row, start, rows) => 100 * rows[Math.min(row.tick, rows.length - 2)].obs[48],
    note: 'Final request at 5.98 s'
  },
  tilt: {
    name: 'Trunk tilt',
    unit: '°',
    value: (row) => (row.tilt * 180) / Math.PI,
    limit: (1.2 * 180) / Math.PI,
    note: 'Fall at ≈68.8° for 5 samples'
  },
  side: {
    name: 'Distance off center',
    unit: ' cm',
    value: (row) => 100 * lateral(row),
    limit: 100 * lateralLimit,
    note: 'Finish below 20 cm'
  },
  travel: {
    name: 'Forward travel',
    unit: ' cm',
    value: (row, start) => 100 * (row.qpos[0] - start.qpos[0]),
    limit: 45,
    note: 'Finish at 45 cm or more'
  }
}

export function formatted(signal, value) {
  return (
    (signal.unit === ' cm' ? centimetres(value / 100, signal.limit / 100) : value.toFixed(1)) +
    signal.unit
  )
}

// A physical change can be smaller than the normal display precision.
// Expand both readings together only when rounding hides a difference.
export function readings({ signal, lines }, tick) {
  const values = lines.map((line) => line[tick])
  const labels = values.map((value) => formatted(signal, value))
  if (labels.length !== 2 || values[0] === values[1] || labels[0] !== labels[1]) return labels
  for (const digits of [2, 3, 4]) {
    const precise = values.map((value) => value.toFixed(digits) + signal.unit)
    if (precise[0] !== precise[1]) return precise
  }
  return labels
}

// Retain every sample. One tick addresses the same row on both traces and in the scene.
export function plotData(context, key, zoom) {
  const { original, alternative, pair } = context
  const signal = typeof key === 'string' ? signals[key] : key
  const at = original.scenario === 'clean' ? null : original.identity.at
  const close = zoom && at !== null
  const last = original.rows.length - (signal.controller ? 2 : 1)
  const start = close ? Math.max(0, Math.min(last - HZ, at - 10)) : 0
  const end = close ? start + HZ : last
  const records = pair
    ? [pair.base, pair.candidate]
    : alternative
      ? [original, alternative]
      : [original]
  const lines = records.map(({ rows }) =>
    rows.slice(0, last + 1).map((row) => signal.value(row, rows[0], rows))
  )
  // Both controllers use one scale, even when only one robot is on stage.
  const values = lines.flatMap((line) => line.slice(start, end + 1))
  if (pair && key === 'side') values.push(pair.scale * 100)
  const ticks = scaleTicks(values)
  const fault = original.identity.input?.events.length === 1 ? original.identity.input.events[0] : null
  return {
    signal,
    at,
    start,
    end,
    lines,
    ticks,
    secondAt: original.identity.secondAt,
    ...(fault?.kind === 'delay' && fault.seed != null && {
      delayPulses: schedule({ ...fault, at }).slice(1)
    }),
    // Keep axis labels short enough to clear the first split on mobile.
    event: fault ? (fault.kind === 'push' ? 'Push' : 'Lag') :
      original.scenario === 'compound' ? (original.identity.input?.events.length > 2 ? original.identity.input.events.length + ' faults' : 'Pair') : names[original.scenario],
    first: alternative ? context.first : undefined,
    labels: pair ? ['Current', 'Update'] : traceLabels(original),
    active: pair && original === pair.candidate ? 1 : 0
  }
}

export function scaleTicks(values, includeZero = true) {
  const min = Math.min(includeZero ? 0 : Infinity, ...values)
  const max = Math.max(includeZero ? 0 : -Infinity, ...values)
  const rough = Math.max(0.001, (max - min) / 3)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].find((k) => k * power >= rough) * power
  const low = Math.floor(min / step)
  const high = Math.max(includeZero ? 1 : low + 1, Math.ceil(max / step))
  return Array.from({ length: high - low + 1 }, (_, i) => Number(((low + i) * step).toPrecision(6)))
}

export function comparisonPlots(context) {
  if (!context.alternative || !Number.isInteger(context.first))
    throw Error('No verified comparison')
  return ['tilt', 'travel', 'side'].map((key) => plotData(context, key, false))
}

// All four plots share one window. The final pose has no observation
// consumed by inference, no policy output and no motor target.
export function sensorTimes({ original, alternative }, tick, response) {
  return [original, alternative].map((r) => seconds(sampleTick(r.rows[tick], response ? inputSignal(response).index : 0))).join(' / ')
}

export function responsePlots(context, response) {
  const { joint, action, target, input } = response
  const k = joints.indexOf(joint)
  const reader = inputSignal(response)
  if (k < 0 || !Number.isInteger(reader.index) || reader.index < 0 || reader.index > 33) throw Error('Unknown response channel')
  const channel = (name, sample, note, unit = '°', hold = false, scale = 180 / Math.PI) =>
    plotData(
      context,
      {
        name,
        note,
        unit,
        hold,
        controller: true,
        value: (row) => scale === 1 ? sample(row) : (sample(row) * 180) / Math.PI
      },
      true
    )
  const panels = [
    channel(
      reader.name + ' input',
      (r) => r.obs[reader.index],
      'First input change · ' + seconds(input),
      reader.unit, false, reader.scale
    ),
    channel('Policy offset', (r) => r.action[k], 'First change · ' + seconds(action), '°', true),
    channel('Motor target', (r) => r.ctrl[k], 'First change · ' + seconds(target), '°', true),
    channel('Joint angle', (r) => r.qpos[7 + 2 * k], 'Measured at the driven joint')
  ]
  // Share a scale for the applied absolute target and the measured angle.
  const angles = panels.slice(2)
  const ticks = scaleTicks(
    angles.flatMap((p) => p.lines.flatMap((v) => v.slice(p.start, p.end + 1)))
  )
  for (const p of angles) p.ticks = ticks
  return panels
}

const left = 38,
  right = 14,
  top = 21
const round = (n) => Number(n.toFixed(2))

// Lay out at the actual CSS width so type and dash lengths never stretch.
export function drawing(data, width, bottom = 83, cursorTick = data.start, annotate = true) {
  const { signal, at, start, end, lines, ticks, event } = data
  const w = width - left - right
  const x = (i) => round(left + (w * (i - start)) / (end - start))
  const y = (v) => round(bottom - ((bottom - top) * (v - ticks[0])) / (ticks.at(-1) - ticks[0]))
  const parts = []
  const limit = signal.limit
  for (const t of ticks) {
    parts.push(`<line class="grid" x1="${left}" y1="${y(t)}" x2="${width - right}" y2="${y(t)}"/>
      <text x="${left - 7}" y="${y(t) + 3}" text-anchor="end">${t}</text>`)
  }
  const interval =
    end - start >= END ? ((end - start) / 6) * (width < 410 ? 2 : 1) : width < 410 ? 25 : 10
  for (let i = start; i <= end; i += interval) {
    parts.push(`<line class="grid" x1="${x(i)}" x2="${x(i)}" y1="${top}" y2="${bottom}"/>
      <text x="${x(i)}" y="${bottom + 18}" text-anchor="${i === end ? 'end' : 'middle'}">${i / HZ}s</text>`)
  }
  if (at !== null) {
    // A one-tick difference can occupy less than a pixel on a phone.
    // Offset the labels, never their anchors on the simulation axis.
    const first = data.first
    const hasSplit = Number.isInteger(first) && first >= start && first <= end
    const pos = Math.max(62, Math.min(width - (hasSplit ? 178 : 62), x(at) - (hasSplit ? 66 : 0)))
    parts.push(`<line class="onset" x1="${x(at)}" x2="${x(at)}" y1="15" y2="${bottom}"/>`)
    if (annotate)
      parts.push(
        `<text class="annotation" x="${pos}" y="10" data-event-tick="${at}" text-anchor="middle">${event} · ${seconds(at)}</text>`
      )
    if (Number.isInteger(data.secondAt) && data.secondAt >= start && data.secondAt <= end) {
      const second = x(data.secondAt)
      parts.push(`<line class="onset repeat" x1="${second}" x2="${second}" y1="15" y2="${bottom}"/>`)
      if (annotate && width >= 525 && second > pos + (hasSplit ? 234 : 126))
        parts.push(`<text class="annotation" x="${second}" y="10" data-event-tick="${data.secondAt}" text-anchor="middle">Push 2 · ${seconds(data.secondAt)}</text>`)
    }
    for (const [i, pulse] of (data.delayPulses ?? []).entries()) {
      if (pulse.at < start || pulse.at > end) continue
      const position = x(pulse.at)
      parts.push(`<line class="onset repeat" x1="${position}" x2="${position}" y1="15" y2="${bottom}"/>`)
      if (annotate && width >= 525 && position > pos + (hasSplit ? 225 : 116))
        parts.push(`<text class="annotation" x="${position}" y="10" data-event-tick="${pulse.at}" text-anchor="middle">Lag ${i + 2} · ${seconds(pulse.at)}</text>`)
    }
    if (hasSplit) {
      const marker = x(first)
      const label = Math.min(width - 50, Math.max(pos + 118, marker + 57))
      parts.push(`<path class="fork" d="M${marker} 16V${bottom}"/>
        <path class="diamond" d="M${marker} 12l4 4 -4 4 -4 -4Z"/>`)
      if (annotate)
        parts.push(
          `<text class="forkLabel" x="${label}" y="10" text-anchor="middle">Split · ${seconds(first)}</text>`
        )
    }
  }
  const points = lines.map((line) =>
    line.slice(start, end + 1).flatMap((v, i) => {
      const column = x(start + i) + ','
      const point = column + y(v)
      return signal.hold && i ? [column + y(line[start + i - 1]), point] : [point]
    })
  )
  if (points.length === 2)
    parts.push(
      `<polygon class="spread" points="${points[0].join(' ')} ${points[1].toReversed().join(' ')}"/>`
    )
  if (limit <= ticks.at(-1)) parts.push(`<path class="boundary" d="M${left} ${y(limit)}h${w}"/>`)
  for (const [i, line] of points.entries()) {
    parts.push(`<polyline class="series s${i}" points="${line.join(' ')}"/>`)
  }
  parts.push(
    `<g class="cursor" transform="translate(${x(cursorTick)} 0)"><line y1="${top - 4}" y2="${bottom + 3}"/>${lines.map((_, i) => `<circle class="s${i}" r="3.7" cy="${y(lines[i][cursorTick])}"/>`).join('')}</g>`
  )
  return { markup: parts.join(''), x, y }
}

// Bind once per layout. Scrubbing updates only the moving cursor and dots.
export function plotCursor(svg, data, width, annotate = true, height = 107) {
  const render = drawing(data, width, height - 24, data.start, annotate)
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
  svg.innerHTML = render.markup
  const cursor = svg.querySelector('.cursor')
  const dots = cursor.querySelectorAll('circle')
  return (i) => {
    data.lines.forEach((line, j) => dots[j].setAttribute('cy', render.y(line[i])))
    cursor.setAttribute('transform', 'translate(' + render.x(i) + ' 0)')
  }
}

export function alignRange(scrub) {
  scrub.style.left = left + 'px'
  scrub.style.width = 'calc(100% - ' + (left + right) + 'px)'
}

export function timeline(root, seek, scrubTo = seek, actions) {
  const el = (selector) => root.querySelector(selector)
  const rail = el('#rail'),
    svg = el('#rail svg'),
    scrub = el('#scrub'),
    signal = el('#signal')
  const zoom = el('#zoom'),
    lean = el('#lean'),
    second = el('#second')
  let context,
    data,
    cursor,
    tick = 0,
    width, height,
    close = false

  function draw() {
    width = rail.clientWidth || 720
    height = rail.clientHeight || 107
    cursor = plotCursor(svg, data, width, true, height)
    rail.querySelector('.eventHandles')?.remove()
    if (actions && data.at !== null) actions(rail, data, width, left, right)
  }
  function prepare() {
    data = plotData(context, signal.value, close)
    const { start, end, at, lines, labels, active } = data
    scrub.min = start
    scrub.max = end
    scrub.setAttribute('aria-label', 'Simulation timeline · ' + data.signal.name)
    lean.setAttribute('aria-label', data.signal.name)
    el('#otherValue').hidden = lines.length === 1
    for (const [index, name] of labels.entries()) {
      const group = el(index === active ? '#mainValue' : '#otherValue')
      group.dataset.series = index
      group.querySelector('span').textContent = lines.length === 1 ? '' : name
    }
    root.classList.toggle('dual', lines.length === 2)
    root.classList.toggle('paired', !!context.pair)
    el('#slow').hidden = !close
    zoom.hidden = at === null
    zoom.textContent = close ? 'Full walk' : 'Zoom in'
    zoom.setAttribute(
      'aria-label',
      close
        ? 'Show full walk'
        : 'Zoom to one second around the disturbance and play at quarter speed'
    )
    const rule = el('#limit')
    rule.textContent = data.signal.note
    rule.hidden = data.signal.limit != null && data.signal.limit > data.ticks.at(-1)
    rule.classList.toggle('commandNote', signal.value === 'speed')
    draw()
  }
  function show(i) {
    tick = i
    if (i < data.start || i > data.end) {
      close = false
      prepare()
    }
    const { active, labels } = data
    const values = readings(data, i)
    cursor(i)
    scrub.value = i
    const detail =
      values.length === 1 ? values[0] : labels.map((l, j) => l + ' ' + values[j]).join(', ')
    scrub.setAttribute('aria-valuetext', seconds(i) + ' · ' + detail)
    el('#clock').textContent = seconds(i)
    lean.textContent = values[active]
    second.textContent = values[1 - active] || ''
  }
  alignRange(scrub)
  scrub.oninput = () => scrubTo(Number(scrub.value))
  signal.onchange = () => {
    prepare()
    seek(tick)
  }
  zoom.onclick = () => {
    close = !close
    prepare()
    seek(close ? context.original.identity.at : tick)
  }
  if (typeof ResizeObserver !== 'undefined')
    new ResizeObserver(() => {
      if (data && rail.clientWidth && (width !== rail.clientWidth || height !== rail.clientHeight)) {
        draw()
        show(tick)
      }
    }).observe(rail)
  return {
    load(next) {
      const swap = context?.pair && next.pair === context.pair
      if (!swap) {
        const option = el('option[value="speed"]')
        option.disabled = option.hidden = !next.pair
        signal.value = next.pair?.signal ?? 'tilt'
        close = false
      }
      context = next
      prepare()
    },
    show,
    seekSignal(key, i) {
      const expand = close && (i < data.start || i > data.end)
      if (expand || signal.value !== key) {
        signal.value = key
        if (expand) close = false
        prepare()
      }
      seek(i)
    },
    playback: () => ({ start: data.start, end: data.end, rate: close ? 0.25 : 1 }),
    snapshot: () => ({ data, tick, context })
  }
}
