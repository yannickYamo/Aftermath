import { mountFault } from './fault-controls.js'
import { sensors } from './faults.js'
import { defaults, canonicalHazards } from './warehouse-hazards.js'
import { FAULTS, nearestPoint } from './warehouse.js'

export const shortName = (kind) => FAULTS[kind].split(' · ')[0]
export function magnitude(h) {
  switch (h.kind) {
    case 'push':
      return h.forceN + ' N · ' + h.fromDeg + '°'
    case 'delay':
      return h.lagTicks * 20 + ' ms · ' + (h.sensor === 'all' ? 'all' : sensors[h.sensor])
    case 'slip':
      return 'μ ' + h.friction.toFixed(2)
    case 'sticky':
      return h.adhesionN + ' N / foot'
  }
}

export const hazardNames = (list) => list.map((h) => shortName(h.kind)).join(' + ') || 'Clear floor'

// The displayed draft never aliases the reference. Switching which hazard
// is being edited is a view operation. Only committing a change opens a draft.
export function hazardEditor(root, map, changed) {
  const get = (s) => root.querySelector(s)
  const buttons = [...root.querySelectorAll('[data-hazard]')]
  const fields = get('#hazardFields')
  const move = get('#pathMove')
  const timed = get('#pathTimed')
  const clear = get('#pathClear')
  let items = [],
    active,
    placing = false,
    pending = false
  function draw() {
    for (const b of buttons) {
      const h = items.find((e) => e.kind === b.dataset.hazard)
      b.disabled = pending && h !== active
      b.setAttribute('aria-pressed', String(!!h))
      b.toggleAttribute('data-active', !!h && h === active)
      b.querySelector('span').textContent = h ? magnitude(h) : '+ Add'
    }
    map.setHazard(active?.kind ?? 'none', active?.position ?? null, placing, items)
    get('#pathPlace').hidden = fields.hidden = clear.hidden = !active
    get('#hazardCount').textContent = items.length
      ? items.length + ' of 4 selected'
      : 'Combine up to 4'
    if (!active) return
    const { position, kind } = active
    clear.textContent = 'Remove ' + shortName(kind).toLowerCase()
    move.hidden = placing
    move.textContent = position ? 'Move' : 'Place on path'
    timed.hidden = !placing && !position
    get('#pathLocation').textContent = placing
      ? 'Tap the route to place ' + shortName(kind).toLowerCase()
      : position
        ? 'X ' +
          Math.round(position[0] * 100) +
          ' · Y ' +
          Math.round(position[1] * 100) +
          ' cm · 7 cm trigger'
        : 'Timed · 1.70–2.50 s'
  }
  function controls() {
    fields.replaceChildren()
    if (!active) return
    const { kind } = active
    const update = (values) => {
      Object.assign(active, values)
      changed()
    }
    if (kind === 'push' || kind === 'delay') {
      mountFault(fields, kind, active, update)
      if (kind === 'delay')
        get('[data-sensor] option[value="all"]').textContent = 'All gait readings'
    } else {
      const grip = kind === 'slip'
      const name = grip ? 'friction' : 'adhesionN'
      fields.innerHTML =
        '<label>' +
        (grip ? 'Contact friction' : 'Adhesion per contacting foot') +
        ' <output></output><input data-magnitude="' +
        kind +
        '" type="range" min="' +
        (grip ? 0.05 : 0.5) +
        '" max="' +
        (grip ? 0.95 : 8) +
        '" step="' +
        (grip ? 0.05 : 0.5) +
        '"></label><div class="whMission"><span>' +
        (grip ? 'Slipperier' : 'Less pull') +
        '</span><span>' +
        (grip ? 'More grip' : 'More pull') +
        '</span></div>'
      const range = fields.querySelector('input')
      range.value = active[name]
      function paint() {
        const label = magnitude(active)
        fields.querySelector('output').textContent = label
        range.setAttribute('aria-valuetext', label)
      }
      range.oninput = () => {
        update({ [name]: +range.value })
        paint()
      }
      paint()
    }
  }
  function select(kind) {
    const existing = items.find((h) => h.kind === kind)
    if (existing === active && existing) return
    // Only a new draft needs an explicit location, timing or removal.
    // Leaving Move cancels the preview and keeps the last committed site.
    if (pending) return
    pending = !existing
    active = existing ?? defaults(kind)
    if (!existing) items.push(active)
    placing = !existing
    controls()
    changed()
  }
  for (const button of buttons) button.onclick = () => select(button.dataset.hazard)
  function place(position) {
    if (!active) return
    active.position = position
    pending = placing = false
    changed()
  }
  move.onclick = () => {
    placing = true
    changed()
  }
  timed.onclick = () => place(null)
  clear.onclick = () => {
    items = items.filter((h) => h !== active)
    active = items.at(-1)
    pending = placing = false
    controls()
    changed()
  }
  return {
    draw,
    place,
    select,
    // An investigation can temporarily display the committed hazard set.
    // Keep placement mode too, so a pending marker never turns into a
    // timed event just because the user looked at the last result.
    checkpoint() {
      const snapshot = { items, active, placing, pending }
      return () => {
        ;({ items, active, placing, pending } = snapshot)
        controls()
        draw()
      }
    },
    get placing() {
      return placing
    },
    get placementHint() {
      return placing
        ? shortName(active.kind) +
            ' needs a trigger. Pick a point on the path or choose “Use timing”.'
        : ''
    },
    get list() {
      return canonicalHazards(items)
    },
    load(hazards = []) {
      items = canonicalHazards(hazards)
      active = items.at(-1)
      pending = placing = false
      controls()
      draw()
    },
    reroute(route) {
      for (const h of items) if (h.position) h.position = nearestPoint(route, h.position)
      draw()
    }
  }
}
