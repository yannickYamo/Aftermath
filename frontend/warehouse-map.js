import { HZ } from './contract.js'
import {
  START,
  GOAL,
  BOUNDS,
  ZONES,
  DEFAULT_ROUTE,
  TRIGGER_RADIUS,
  nearestPoint,
  crosses
} from './warehouse.js'

// The floor and measured samples share one projection, with +Y pointing up.
// Nothing in this editor advances the robot or interpolates physics.
const [left, bottom, right, top] = BOUNDS
const scale = 500
const width = Math.round((right - left) * scale)
const height = Math.round((top - bottom) * scale)
export const project = ([x, y]) => [Math.round((x - left) * scale), Math.round((top - y) * scale)]
const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.round(v * 100) / 100))
const gap = ([x, y], [a, b]) => Math.hypot(a - x, b - y)
const cap = 8
const labels = { push: 'PUSH', slip: 'SLICK', sticky: 'STICKY', delay: 'LAG' }

const distance = (p, a, b) => gap(p, nearestPoint([a, b], p))

// Prefer the upper side, unless the label would obscure a turn or a
// start/dock caption. Keep the full handle inside even at a map edge.
function handleOffset(route, x, y) {
  const u = Math.max(54, Math.min(width - 54, x))
  const blocked = [[60, 135], [500, 111], ...route.map(project)]
  const penalty = (v) =>
    blocked.filter(([a, b]) => Math.abs(a - u) < 68 && Math.abs(b - v) < 36).length
  const below = y < 85 || (y <= height - 85 && penalty(y + 63) < penalty(y - 63))
  return [u - x, below ? 63 : -63]
}

// Retain the largest bends in a freehand stroke. Budget applies to turns,
// independent of the pointer sampling rate or number of points on a straight.
function simplify(stroke) {
  const points = [START, ...stroke, GOAL]
  const keep = [0, points.length - 1]
  while (keep.length < cap) {
    let worst = 0.035,
      index,
      at
    for (let j = 1; j < keep.length; j++) {
      const a = keep[j - 1],
        b = keep[j]
      for (let i = a + 1; i < b; i++) {
        const deviation = distance(points[i], points[a], points[b])
        if (deviation > worst) {
          worst = deviation
          index = i
          at = j
        }
      }
    }
    if (index == null) break
    keep.splice(at, 0, index)
  }
  return keep.map((i) => points[i])
}

export function floorPlan(id) {
  const [x, y] = project(START),
    [dx, dy] = project(GOAL)
  const zones = ZONES.map(([a, b, c, d]) => {
    const [u, v] = project([a, d]),
      [r, s] = project([c, b])
    return `<g transform="translate(${u} ${v})">
      <rect width="${r - u}" height="${s - v}" fill="#392625" stroke="currentColor" stroke-width="2"/>
      <rect width="${r - u}" height="${s - v}" fill="url(#${id}Stripe)"/>
      <path transform="translate(${(r - u) / 2} ${(s - v) / 2})" d="M-8 -8L8 8M-8 8L8 -8" stroke="currentColor" stroke-width="4"/>
    </g>`
  }).join('')
  return `<defs>
    <pattern id="${id}Grid" width="50" height="50" patternUnits="userSpaceOnUse" x="${x}" y="${y}">
      <path d="M0 50V0H50" stroke="#384749" stroke-width="1.4" fill="none"/>
      <path d="M0 5V0H5" stroke="#617577" fill="none"/>
    </pattern>
    <pattern id="${id}Stripe" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0 10L10 0" stroke="#ff9773" stroke-opacity=".28" stroke-width="3"/>
    </pattern>
    <g id="${id}Duck" stroke="#101619" stroke-width="2" stroke-linejoin="round">
      <path d="M-12 -8L-8 -12H5L12 -7V7L5 12H-8L-12 8Z" fill="currentColor"/>
      <path d="M10 -6L20 -4V4L10 6Z" fill="#ff9954"/>
      <path d="M2 -8V-4M2 4V8M-8 -6V6" stroke-width="3"/>
    </g>
  </defs>
  <rect width="100%" height="100%" fill="url(#${id}Grid)"/>
  <path d="M2 22V2H22M578 2H598V22M2 338V358H22M578 358H598V338" stroke="#94a6a6" stroke-width="3" fill="none"/>
  <path d="M35 330V336H85V330" stroke="currentColor" stroke-width="2" fill="none"/>
  <text x="60" y="321">10 cm</text>
  <g class="whZone">${zones}</g>
  <g transform="translate(${x} ${y})">
    <circle r="25" fill="#152123" stroke="#829698" stroke-width="2"/>
    <text y="-39">START</text>
  </g>
  <g class="whDock" transform="translate(${dx} ${dy})">
    <circle r="50" fill="currentColor" opacity=".1"/>
    <circle r="50" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 5"/>
    <path d="M-35 -50H-50V-35M35 -50H50V-35M-35 50H-50V35M35 50H50V35" stroke="currentColor" stroke-width="3" fill="none"/>
    <path d="M-8 0H8M0 -8V8" stroke="currentColor" stroke-width="2"/>
    <text y="-63">DOCK</text>
  </g>
  `
}

function floor() {
  const [x, y] = project(START)
  return `${floorPlan('wh')}
  <g class="whPlan"></g>
  <g class="whOtherSites"></g><g class="whTrigger" visibility="hidden">
    <circle r="${TRIGGER_RADIUS * scale}" fill="currentColor" fill-opacity=".1" stroke="currentColor" stroke-width="3" stroke-dasharray="5 4"/>
    <path d="M-7 0H7M0 -7V7" stroke="currentColor" stroke-width="3"/>
    <path class="whStem" stroke="currentColor" stroke-width="2"/>
    <g class="whHandle">
      <rect x="-51" y="-18" width="102" height="36" rx="5" fill="currentColor"/>
      <path d="M-41 -7V7M-36 -7V7" stroke="var(--field)" stroke-width="2"/>
      <text x="7" y="6"></text>
    </g>
  </g>
  <g class="whHit" visibility="hidden">
    <circle r="23" fill="none" stroke="currentColor" stroke-width="3"/>
    <path d="M0 -11L11 0L0 11L-11 0Z" fill="currentColor" stroke="var(--field)" stroke-width="3"/>
  </g>
  <use class="whStart" href="#whDuck" x="${x}" y="${y}"/>
  <g class="whTracks"></g>
  <g class="whNumbers"></g>
  <path class="whCursor" visibility="hidden" d="M-19 0H19M0 -19V19" stroke="#fff" stroke-width="2"/>
  `
}

export function warehouseMap(container, route, onEdit, onPlace, onSelect) {
  const editable = !!onEdit
  container.innerHTML = `<div class="warehouseMap">
    <svg viewBox="0 0 ${width} ${height}" role="${editable ? 'application' : 'img'}"
      aria-label="Route from start to dock. Avoid striped zones." ${editable ? 'tabindex="0" aria-describedby="whHint"' : ''}>${floor()}</svg>
    <div class="whKey"><span>Route</span><span class="whZone">Keep out</span><span hidden>Selected</span><span hidden>Other</span><span class="whHit" hidden>Triggered here</span></div>
    ${
      editable
        ? `<div class="whEdit">
      <button type="button">Undo</button><button type="button">Clear</button><button type="button">Example</button>
    </div><div id="whHint">Tap to add a turn, drag a number to move it or draw a new route.</div>`
        : ''
    }
    <div class="whStatus" role="status"></div>
  </div>`
  const find = (s) => container.querySelector(s)
  const svg = find('svg'),
    plan = find('.whPlan'),
    tracks = find('.whTracks'),
    cursor = find('.whCursor')
  const status = find('.whStatus'),
    hint = find('#whHint')
  const [, , selected, others, hitKey] = find('.whKey').children
  const trigger = find('.whTrigger'),
    handle = find('.whHandle'),
    hit = find('svg .whHit')
  const [undo, clear, example] = container.querySelectorAll('.whEdit button')
  const history = []
  let drag,
    locked = !editable,
    pos = [0.2, 0],
    warning = '',
    lastTrials,
    lastIndex
  const drawHint = hint?.textContent
  let fault = 'none',
    position,
    placing = false,
    movable = false
  function instructions() {
    if (placing) return 'Tap the path to place the hazard. It snaps to the nearest segment.'
    return movable
      ? 'Drag the hazard label to move it. Drag a number to change the path.'
      : drawHint
  }
  // Place the drag handle off the track. Keep the centre, number labels and
  // moving ducks visible even when the trigger coincides with a waypoint.
  function marker(kind, location) {
    movable = !!(
      onPlace &&
      location &&
      kind === fault &&
      position &&
      gap(location, position) < 1e-6
    )
    trigger.toggleAttribute('data-movable', movable)
    trigger.setAttribute('visibility', location ? 'visible' : 'hidden')
    if (hint && !drag && cursor.getAttribute('visibility') === 'hidden')
      hint.textContent = instructions()
    if (!location) return
    const [x, y] = project(location)
    const [dx, dy] = handleOffset(route, x, y)
    trigger.setAttribute('transform', `translate(${x},${y})`)
    handle.setAttribute('transform', `translate(${dx},${dy})`)
    find('.whStem').setAttribute('d', `M0 0L${dx} ${dy}`)
    find('.whHandle text').textContent = labels[kind]
  }
  // Keep the active label draggable. Other sites are selectable from
  // the map or from the same named controls in the keyboard editor.
  function otherSites(items, primary) {
    const blocked = items.filter((h) => h.position).map((h) => project(h.position))
    if (primary?.position) {
      const [x, y] = project(primary.position),
        [dx, dy] = handleOffset(route, x, y)
      blocked.push([x + dx, y + dy])
    }
    find('.whOtherSites').innerHTML = items
      .filter((h) => h !== primary && h.position)
      .map((h) => {
        const [x, y] = project(h.position)
        const spots = [63, -63, 107, -107, 0].flatMap((dy) =>
          [0, 110, -110, 220, -220].map((dx) => [x + dx, y + dy])
        )
        const [u, v] = spots.find(
          ([a, b]) =>
            a > 49 &&
            a < 551 &&
            b > 20 &&
            b < 340 &&
            blocked.every(([i, j]) => Math.abs(a - i) > 104 || Math.abs(b - j) > 38)
        ) ?? [x, y]
        blocked.push([u, v])
        return `<g data-site="${h.kind}" transform="translate(${x} ${y})">
        <circle r="35" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-dasharray="4 4" stroke-width="3"/>
        <path d="M0 0L${u - x} ${v - y}" stroke="currentColor" stroke-width="2"/>
        <g transform="translate(${u - x} ${v - y})"><rect x="-47" y="-17" width="94" height="34" fill="var(--field)" stroke="currentColor" stroke-width="2"/>
        <text y="6">${labels[h.kind]}</text></g></g>`
      })
      .join('')
  }
  function replaySites(trial) {
    const list = trial.hazards ?? []
    const primary = list.find((h) => h.position)
    otherSites(list, primary)
    marker(primary?.kind ?? trial.fault, primary?.position ?? trial.position)
  }
  function setHazard(kind, location, choose = false, items = []) {
    otherSites(
      items,
      items.find((h) => h.kind === kind)
    )
    fault = kind
    position = location
    placing = !!(onPlace && labels[kind] && choose)
    svg.toggleAttribute('data-placing', placing)
    marker(fault, position)
    if (hint) hint.textContent = instructions()
    if (placing && position) pos = position
  }

  function render(points) {
    const risk = points.some((p, i) => i && ZONES.some((z) => crosses(points[i - 1], p, z)))
    warning = risk ? 'Route crosses a keep-out zone.' : ''
    status.textContent = warning
    plan.innerHTML =
      `<polyline fill="none" points="${points.map(project).join(' ')}"
      stroke="${risk ? 'var(--alert)' : 'var(--ink)'}" stroke-width="3" stroke-dasharray="8 7"/>` +
      points
        .slice(1, -1)
        .map(
          (p) => `<g transform="translate(${project(p)})">
      <circle r="15" stroke="currentColor" stroke-width="2" fill="#131d1f"/>
      </g>`
        )
        .join('')
    // Traces can cover a turn number. Repeat only the label above
    // the traces so the route stays readable during replay.
    find('.whNumbers').innerHTML = points
      .slice(1, -1)
      .map((p, i) => `<text transform="translate(${project(p)})" y="6">${i + 1}</text>`)
      .join('')
    if (editable) {
      undo.disabled = locked || !history.length
      clear.disabled = locked || points.length === 2
      example.disabled = locked || JSON.stringify(points) === JSON.stringify(DEFAULT_ROUTE)
    }
  }
  function setRoute(points) {
    drag = null
    tracks.removeAttribute('visibility')
    route = points
    show([], 0, 0)
    render(route)
  }
  function commit(points, remember = true) {
    if (locked || !points) return
    if (JSON.stringify(route) === JSON.stringify(points)) return render(route)
    if (remember) history.push(route)
    if (history.length > 40) history.shift()
    setRoute(points)
    onEdit(route)
  }
  function add(p) {
    if (route.some((q) => gap(p, q) < 0.01)) {
      status.textContent = 'A point is already here. Move the cursor to add a turn.'
      return
    }
    if (route.length >= cap) {
      status.textContent = 'Six turns set. Undo a turn or draw a new route.'
      return
    }
    const copy = route.slice()
    const distances = route.slice(1).map((end, i) => distance(p, route[i], end))
    copy.splice(1 + distances.indexOf(Math.min(...distances)), 0, p)
    commit(copy)
  }
  function point(e, precise = false) {
    const box = svg.getBoundingClientRect()
    const x = left + ((e.clientX - box.left) / box.width) * (right - left)
    const y = top - ((e.clientY - box.top) / box.height) * (top - bottom)
    // Waypoint edits use a 1 cm grid. Project placements directly onto the
    // path so rounding cannot switch the nearest segment at a sharp bend.
    return precise ? [x, y] : [clamp(x, left, right), clamp(y, bottom, top)]
  }
  function pointerDown(e) {
    if (locked || drag || e.button !== 0) return
    cursor.setAttribute('visibility', 'hidden')
    hint.textContent = instructions()
    const p = point(e)
    const site = e.target?.closest?.('[data-site]')
    if (site && !placing) {
      onSelect?.(site.dataset.site)
      return
    }
    const handleGrab = e.target?.closest?.('.whHandle')
    // Inspecting the saved run must not let a click on its marker
    // accidentally edit the route and discard the comparison.
    if (handleGrab && !movable && !placing) return
    const onNumber = route.slice(1, -1).some((q) => gap(p, q) < 0.03)
    if (placing || (movable && (handleGrab || (!onNumber && gap(p, position) < 0.035)))) {
      // Use relative movement for a grab on the raised label. A tap on
      // the label alone must not shift an already placed hazard.
      const origin = point(e, true)
      const offset =
        movable && handleGrab ? [position[0] - origin[0], position[1] - origin[1]] : [0, 0]
      drag = { id: e.pointerId, offset, origin }
      svg.setPointerCapture?.(e.pointerId)
      if (placing && !handleGrab) pointerMove(e)
      return
    }
    const distances = route.slice(1, -1).map((q) => gap(p, q))
    const nearest = Math.min(...distances)
    const node =
      (nearest * svg.getBoundingClientRect().width) / (right - left) < 20
        ? 1 + distances.indexOf(nearest)
        : 0
    drag = { id: e.pointerId, stroke: [p], node }
    svg.setPointerCapture?.(e.pointerId)
  }
  function pointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return
    const p = point(e, !!drag.offset)
    if (drag.offset) {
      if (!placing && !drag.preview && gap(p, drag.origin) < 0.01) return
      drag.preview = nearestPoint(route, [p[0] + drag.offset[0], p[1] + drag.offset[1]])
      marker(fault, drag.preview)
      return
    }
    const { node, stroke } = drag
    if (gap(p, stroke.at(-1)) < 0.009) return
    stroke.push(p)
    if (!drag.preview && gap(p, stroke[0]) < 0.02) return
    tracks.setAttribute('visibility', 'hidden')
    drag.preview = node ? route.with(node, p) : simplify(stroke)
    render(drag.preview)
  }
  function pointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return
    pointerMove(e)
    const { preview, node, stroke, offset } = drag
    drag = null
    if (offset) {
      if (preview) onPlace(preview)
      return
    }
    tracks.removeAttribute('visibility')
    if (preview) commit(preview)
    else if (!node) add(stroke[0])
  }
  function cancel() {
    if (drag?.offset) marker(fault, position)
    drag = null
    tracks.removeAttribute('visibility')
    render(route)
  }
  function keyboard() {
    if (locked || drag) return
    cursor.setAttribute('visibility', 'visible')
    cursor.setAttribute('transform', `translate(${project(pos)})`)
    hint.textContent = placing
      ? 'Arrows move 5 cm. Enter places the hazard on the nearest segment.'
      : 'Arrows move 5 cm. Enter adds a turn. Backspace undoes.'
    status.textContent = `Cursor ${Math.round(pos[0] * 100)} cm forward, ${Math.round(pos[1] * 100)} cm left. ${route.length - 2} turns. ${warning}`
  }
  function key(e) {
    if (locked || drag) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[
      e.key
    ]
    if (step)
      pos = [
        clamp(pos[0] + step[0] * 0.05, left, right),
        clamp(pos[1] + step[1] * 0.05, bottom, top)
      ]
    else if (e.key === 'Enter' && placing) onPlace(nearestPoint(route, pos))
    else if (e.key === 'Backspace' && !placing) commit(history.pop(), false)
    else if (e.key === 'Enter') {
      const before = route
      add(pos)
      if (route === before) return e.preventDefault()
    } else return
    e.preventDefault()
    keyboard()
  }
  if (editable) {
    undo.onclick = () => commit(history.pop(), false)
    clear.onclick = () => commit([START, GOAL])
    example.onclick = () => commit(DEFAULT_ROUTE)
    svg.onkeydown = key
    svg.onfocus = keyboard
    svg.onblur = () => {
      cursor.setAttribute('visibility', 'hidden')
      hint.textContent = instructions()
      status.textContent = warning
    }
    svg.onpointerdown = pointerDown
    svg.onpointermove = pointerMove
    svg.onpointerup = pointerUp
    svg.onpointercancel = svg.onlostpointercapture = (e) => {
      if (drag?.id === e.pointerId) cancel()
    }
  }

  // Keep the selected robot on top when runs share a prefix. Reuse the
  // paths while scrubbing, and stop each robot at its last measured tick.
  let lines = [],
    lastHit
  function show(trials, index, tick) {
    const trial = trials[index]
    // Click order can differ from trigger order. Re-evaluate the latest
    // reached site on backward scrubs and between any two activations.
    const changed = lastTrials !== trials || lastIndex !== index
    let latest = null
    for (const h of trial?.hazards ?? [trial]) {
      if (h?.hit && h.at != null && h.at <= tick && (!latest || h.at > latest.at)) latest = h
    }
    if (changed || latest !== lastHit) {
      lastHit = latest
      hitKey.hidden = !latest
      hit.setAttribute('visibility', latest ? 'visible' : 'hidden')
      if (latest) {
        hitKey.textContent = 'Latest trigger · ' + (latest.at / HZ).toFixed(2) + ' s'
        hit.setAttribute('transform', `translate(${project(latest.hit)})`)
      }
    }
    if (changed) {
      if (trial && !placing) replaySites(trial)
      else marker(fault, position)
      lastTrials = trials
      lastIndex = index
      selected.hidden = !trials.length
      others.hidden = trials.length < 2
      find('.whStart').setAttribute('visibility', trials.length ? 'hidden' : 'visible')
      const order = trials
        .map((_, i) => i)
        .sort((a, b) => Number(a === index) - Number(b === index))
      tracks.innerHTML = order
        .map(
          (i) => `<g class="${i === index ? 'whActive' : 'whOther'}">
        <polyline fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>
        <use href="#whDuck"/></g>`
        )
        .join('')
      lines = order.map((i, j) => {
        const { frames } = trials[i]
        const [line, duck] = tracks.children[j].children
        return { line, duck, frames, path: frames.map((f) => project([f.x, f.y])) }
      })
    }
    for (const row of lines) {
      const { line, duck, frames, path } = row
      const i = frames.findLastIndex((f) => f.tick <= tick)
      if (row.i === i) continue
      row.i = i
      line.setAttribute('points', path.slice(0, i + 1).join(' '))
      duck.setAttribute('visibility', i >= 0 ? 'visible' : 'hidden')
      if (i >= 0)
        duck.setAttribute(
          'transform',
          `translate(${path[i]}) rotate(${(-frames[i].heading * 180) / Math.PI})`
        )
    }
  }
  function setLocked(value) {
    locked = !editable || value
    svg.toggleAttribute('data-locked', locked)
    if (editable) svg.setAttribute('tabindex', locked ? '-1' : '0')
    if (hint) hint.hidden = locked
    cancel()
    // Setup shows the editable hazard. Returning to a paused replay may
    // not change the frame, so restore the selected run's marker here.
    const selectedTrial = lastTrials?.[lastIndex]
    if (locked && selectedTrial) replaySites(selectedTrial)
  }
  setLocked(false)
  return { setRoute, setHazard, show, setLocked, destroy: () => container.replaceChildren() }
}
