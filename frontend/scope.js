import { HZ } from './contract.js'
import { seconds } from './evidence.js'
import { formatted, readings } from './telemetry.js'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const round = (x) => +x.toFixed(2)

// Keep both endpoints on measured samples. For a pinch, anchor the sample
// between the fingers even if the midpoint travels as the scale changes.
export function scopeWindow(last, span, anchor, fraction) {
  const size = clamp(Math.round(span), Math.min(last, 10), last)
  const start = clamp(Math.round(anchor - size * fraction), 0, last - size)
  return [start, start + size]
}

export function scopePeak(lines) {
  const [a, b] = lines
  const value = (i) => (b ? Math.abs(a[i] - b[i]) : a[i])
  let tick = 0
  for (let i = 1; i < a.length; i++) if (value(i) > value(tick)) tick = i
  return { tick, value: value(tick) }
}

function timeGrid(span, width) {
  const rough = span / Math.max(2, Math.floor(width / 80))
  return [1, 2, 5, 10, 25, 50, 100, 150, 200, 300, 600].find((n) => n >= rough)
}

// Keep the vertical calibration fixed while panning. The underlying timeline
// may start zoomed, so measure the full range before allowing a zoom out.
export function scopePlot(data, [start, end], width, height, cursor = start) {
  const { at, event, signal, lines, first } = data
  const values = lines.flat()
  const lo = Math.min(0, ...values)
  const hi = Math.max(0, ...values)
  const rough = Math.max(0.001, (hi - lo) / clamp(Math.floor(height / 52), 3, 10))
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].find((n) => n * power >= rough) * power
  const low = Math.floor(lo / step)
  const high = Math.max(1, Math.ceil(hi / step))
  const left = 54,
    right = width - 18,
    top = 38,
    bottom = height - 38
  const x = (i) => round(left + ((right - left) * (i - start)) / (end - start))
  const y = (v) => round(bottom - ((bottom - top) * (v / step - low)) / (high - low))
  const fraction = (px) => clamp((px - left) / (right - left), 0, 1)
  const visible = (i) => Number.isInteger(i) && i >= start && i <= end
  const tags = [
    `<text x="${left}" y="20">${signal.name} · ${signal.unit.trim()}</text>
    <text x="${right}" y="${height - 9}" text-anchor="end">Time · s</text>`
  ]
  if (at !== null && end > at) {
    const from = x(Math.max(at, start))
    tags.push(
      `<rect class="scopeBand" x="${from}" y="${top}" width="${right - from}" height="${bottom - top}"/>`
    )
    if (right - from > 150)
      tags.push(
        `<text x="${(right + from) / 2}" y="${top + 18}" text-anchor="middle" class="scopeNote">After onset</text>`
      )
  }
  for (let i = low; i <= high; i++) {
    const row = y(i * step)
    tags.push(`<path class="scopeGrid" d="M${left} ${row}H${right}"/>
      <text x="${left - 9}" y="${row + 4}" text-anchor="end">${+(i * step).toPrecision(6)}</text>`)
  }
  const interval = timeGrid(end - start, right - left)
  for (let i = Math.ceil(start / interval) * interval; i <= end; i += interval)
    tags.push(`<path class="scopeGrid" d="M${x(i)} ${top}V${bottom}"/>
      <text x="${x(i)}" y="${bottom + 17}" text-anchor="middle">${i / HZ}</text>`)
  if (visible(data.secondAt))
    tags.push(`<path class="scopeOnset" d="M${x(data.secondAt)} ${top - 6}V${bottom}"/>`)
  if (visible(at)) {
    tags.push(`<path class="scopeOnset" d="M${x(at)} ${top - 6}V${bottom}"/>`)
    if (width > 480)
      tags.push(
        `<text x="${clamp(x(at), 303, right - 82)}" y="20" text-anchor="middle">${event} · ${seconds(at)}</text>`
      )
  }
  if (visible(first))
    tags.push(`<path class="scopeSplit" d="M${x(first)} ${top}V${bottom}"/>
      <path fill="#5fd4c4" transform="translate(${x(first)} ${top})" d="M0 -5l5 5 -5 5 -5 -5Z"/>`)
  const limit = signal.limit
  const showLimit = limit >= low * step && limit <= high * step
  if (showLimit) tags.push(`<path class="scopeBoundary" d="M${left} ${y(limit)}H${right}"/>`)
  const peak = scopePeak(lines)
  lines.forEach((line, j) => {
    const points = []
    for (let i = start; i <= end; i++) {
      if (signal.hold && i > start) points.push(x(i) + ',' + y(line[i - 1]))
      points.push(x(i) + ',' + y(line[i]))
    }
    tags.push(`<polyline class="scopeLine channel${j}" points="${points.join(' ')}"/>`)
    if (visible(peak.tick))
      tags.push(
        `<circle class="scopeMark channel${j}" cx="${x(peak.tick)}" cy="${y(line[peak.tick])}" r="4"/>`
      )
  })
  if (showLimit && width > 460)
    tags.push(
      `<text x="${right - 8}" y="${y(limit) + (y(limit) < top + 36 ? 17 : -8)}" text-anchor="end" class="scopeNote rule">${signal.note}</text>`
    )
  if (lines.length === 2 && peak.value > 0 && visible(peak.tick))
    tags.push(
      `<path class="scopeRange" d="M${x(peak.tick)} ${y(lines[0][peak.tick])}V${y(lines[1][peak.tick])}"/>`
    )
  const flag = (tick) => `translate(${clamp(x(tick) - 33, left - 20, width - 69)} ${bottom + 2})`
  tags.push(`<g class="scopeFlag" transform="${flag(cursor)}"><rect width="66" height="21" rx="3"/>
    <text x="33" y="15" text-anchor="middle">${seconds(cursor)}</text></g>`)
  tags.push(
    `<g class="scopeCursor" transform="translate(${x(cursor)} 0)"><path d="M0 ${top}V${bottom}"/>${lines
      .map((_, j) => `<circle class="channel${j}" cy="${y(lines[j][cursor])}" r="4.5"/>`)
      .join('')}</g>`
  )
  return {
    markup: tags.join(''),
    x,
    y,
    fraction,
    flag
  }
}

export function openScope(dialog, { data, tick, context }, seek, save) {
  const article = dialog.querySelector('article')
  const { lines, labels, signal, at, first } = data
  const last = lines[0].length - 1
  const peak = scopePeak(lines)
  const dual = lines.length === 2
  const peakLabel = dual ? 'Largest gap' : 'Maximum'
  const peakReading = dual ? peak.value.toFixed(2) + signal.unit : formatted(signal, peak.value)
  article.innerHTML = `<section id="scope" class="${dual ? 'scopeDual' : ''}">
    <h2>${data.event} / ${signal.name}</h2>
    <small>${context.source === 'worker' ? 'Live simulation' : 'Recorded trials'} · ${HZ} Hz</small>
    <div class="scopeBar">
      <button id="scopeOut" aria-label="Zoom out">−</button>
      <button id="scopeIn" aria-label="Zoom in">+</button>
      <button id="scopeReset">Reset zoom</button>
      <button id="scopeSave" title="Export the visible time range with readings and trace digests">Save view SVG ↓</button>
    </div>
    <div class="scopeRead"><span id="scopeTime"></span>
      ${lines.map((_, j) => `<span class="channel${j}">${dual ? labels[j] : 'Microduck'} <b></b></span>`).join('')}
    </div>
    <div id="scopeTick" tabindex="0" role="slider" aria-label="${signal.name} at simulation time" aria-valuemin="0" aria-valuemax="${last}" aria-describedby="scopeHelp">
      <svg aria-hidden="true"></svg>
    </div>
    <div class="scopeBar">
      ${at === null ? '' : `<button id="scopeAt">${data.event} · ${seconds(at)}</button>`}
      ${data.secondAt == null ? '' : `<button id="scopeSecond">Push 2 · ${seconds(data.secondAt)}</button>`}
      ${Number.isInteger(first) ? `<button id="scopeFirst">First split · ${seconds(first)}</button>` : ''}
      <button id="scopePeak">${peakLabel} · ${peakReading} at ${seconds(peak.tick)}</button>
    </div>
    <p id="scopeHelp">${signal.note}. Point or tap to inspect. Wheel or pinch to zoom, drag to pan. Arrow keys step by 20 ms. Press 0 to reset zoom.</p>
  </section>`
  const root = article.querySelector('#scope')
  const get = (s) => root.querySelector(s)
  const panel = get('#scopeTick')
  const svg = get('svg')
  const outputs = root.querySelectorAll('.scopeRead b')
  let windowTicks = [data.start, data.end]
  let plot,
    cursor,
    dots,
    flag,
    time = tick
  const span = () => windowTicks[1] - windowTicks[0]
  function show(i) {
    const text = readings(data, i)
    const label = seconds(i)
    cursor.setAttribute('transform', 'translate(' + plot.x(i) + ' 0)')
    dots.forEach((dot, j) => {
      dot.setAttribute('cy', plot.y(lines[j][i]))
      outputs[j].textContent = text[j]
    })
    flag.setAttribute('transform', plot.flag(i))
    flag.querySelector('text').textContent = label
    get('#scopeTime').textContent = label
    panel.setAttribute('aria-valuenow', i)
    panel.setAttribute(
      'aria-valuetext',
      [label, ...text.map((v, j) => labels[j] + ' ' + v)].join(', ')
    )
    if (time !== i) seek(i)
    time = i
  }
  function draw(target = time) {
    const width = panel.clientWidth || 840,
      height = panel.clientHeight || 400
    plot = scopePlot(data, windowTicks, width, height)
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height)
    svg.innerHTML = plot.markup
    cursor = get('.scopeCursor')
    dots = cursor.querySelectorAll('circle')
    flag = get('.scopeFlag')
    show(clamp(target, ...windowTicks))
    get('#scopeIn').disabled = span() <= 10
    get('#scopeOut').disabled = span() === last
  }
  function move(size, anchor, fraction) {
    windowTicks = scopeWindow(last, size, anchor, fraction)
    draw()
  }
  function jump(i) {
    const target = clamp(i, 0, last)
    if (target < windowTicks[0] || target > windowTicks[1]) {
      windowTicks = scopeWindow(last, span(), target, 0.5)
      draw(target)
    } else show(target)
  }
  const reset = () => move(last, 0, 0)
  get('#scopeReset').onclick = reset
  get('#scopeIn').onclick = () => move(span() / 2, time, 0.5)
  get('#scopeOut').onclick = () => move(span() * 2, time, 0.5)
  get('#scopeSave').onclick = () => save({ data, tick: time, context, windowTicks })
  get('#scopePeak').onclick = () => jump(peak.tick)
  if (data.secondAt != null) get('#scopeSecond').onclick = () => jump(data.secondAt)
  if (at !== null) get('#scopeAt').onclick = () => jump(at)
  if (Number.isInteger(first)) get('#scopeFirst').onclick = () => jump(first)
  panel.onkeydown = (e) => {
    const target = {
      ArrowLeft: time - 1,
      ArrowDown: time - 1,
      ArrowRight: time + 1,
      ArrowUp: time + 1,
      Home: 0,
      End: last,
      PageDown: time - HZ,
      PageUp: time + HZ
    }[e.key]
    if (e.key === '0') reset()
    else if (Number.isInteger(target)) jump(target)
    else return
    e.preventDefault()
  }
  const fraction = (x) => plot.fraction(x - panel.getBoundingClientRect().left)
  const sample = (f) => windowTicks[0] + span() * f
  panel.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const f = fraction(e.clientX)
      move(span() * (e.deltaY < 0 ? 0.8 : 1.25), sample(f), f)
    },
    { passive: false }
  )
  panel.ondblclick = reset
  const fingers = new Map()
  function gesture() {
    const [a, b = a] = fingers.values()
    return { center: (a + b) / 2, distance: Math.max(6, Math.abs(a - b)) }
  }
  let start, dragged
  function begin() {
    start = gesture()
    start.anchor = sample(fraction(start.center))
    start.span = span()
  }
  panel.onpointerdown = (e) => {
    if (e.button !== 0 || fingers.size === 2) return
    panel.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, e.clientX)
    dragged = fingers.size === 2
    begin()
  }
  panel.onpointermove = (e) => {
    if (!fingers.size && e.pointerType === 'mouse') {
      const next = Math.round(sample(fraction(e.clientX)))
      if (next !== time) show(next)
      return
    }
    if (!fingers.has(e.pointerId)) return
    fingers.set(e.pointerId, e.clientX)
    const { center, distance } = gesture()
    if (Math.abs(center - start.center) > 3) dragged = true
    if (dragged) move((start.span * start.distance) / distance, start.anchor, fraction(center))
  }
  panel.onpointerup = panel.onpointercancel = (e) => {
    if (!fingers.delete(e.pointerId)) return
    if (fingers.size) begin()
    else if (!dragged && e.type === 'pointerup') show(Math.round(sample(fraction(e.clientX))))
  }
  dialog.showModal()
  dialog.scrollTop = 0
  draw()
  panel.focus({ preventScroll: true })
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => draw())
  observer?.observe(panel)
  dialog.addEventListener(
    'close',
    () => {
      observer?.disconnect()
      root.remove()
    },
    { once: true }
  )
}
