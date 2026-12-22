import { END, HZ } from './contract.js'
import { horizon } from './horizon.js'
import { conditionName } from './mixes.js'
import { levels, onsetRange } from './levels.js'
import { describe, distance, seconds } from './evidence.js'
import { mountFault } from './fault-controls.js'
import { schedule, sensors } from './faults.js'

// Create an input draft, never a mutable view of the verified trace.
export function draftFor({ original, levelKey, compound, surface }) {
  const { identity, scenario: kind } = original
  const at = identity.at
  const length = horizon(original)
  if (compound)
    return { at, length, events: structuredClone(compound.events), remove: compound.remove }
  if (surface) {
    const { at: start, ...event } = identity.event
    return { at: start, length, events: [event] }
  }
  const { at: defaultStart, ...settings } = levels.find((l) => l.key === levelKey).options
  return { at: at ?? defaultStart, length, events: [{ kind, ...settings }] }
}

// Preserve the simulator family for timing-only edits. Changing the bearing
// or sensor group requires the deck worker's directed input contract.
export function eventRequest({ at, length, events, remove }) {
  const [first] = events
  if (!remove) {
    const { kind, ...settings } = first
    if (kind === 'sticky' || kind === 'platform') return { surface: first, at }
    const level = levels.find(
      (l) => l.scenario === kind && Object.entries(settings).every(([k, v]) => l.options[k] === v)
    )
    if (level) return { key: level.key, at, length }
  }
  return {
    mix: {
      events,
      remove: remove ?? first.kind,
      ...(events.length === 1 && { horizon: length }),
      at
    }
  }
}

export function shiftStart(at, pixels, width, span) {
  const { min, max } = onsetRange
  return Math.min(max, Math.max(min, at + Math.round((pixels * span) / width)))
}

// This is an affordance on the plot label. The graph below remains a
// continuous scrubber. A drag previews time alone and releases one job.
export function eventHandle(rail, data, width, left, right, { pause, edit, move }) {
  const markers = [...rail.querySelectorAll('.annotation')]
  const group = document.createElement('div')
  group.className = 'eventHandles'
  rail.append(group)
  const span = data.end - data.start
  const plotWidth = width - left - right
  markers.forEach((label, i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'editEvent'
    const caption = label.textContent.replace('Moving platform', 'Deck')
    button.textContent = caption
    const hint = 'Click to edit or drag to move the schedule'
    button.title = hint
    button.setAttribute('aria-label', 'Edit ' + label.textContent + '. ' + hint)
    button.setAttribute('aria-haspopup', 'dialog')
    const center = Number(label.getAttribute('x'))
    const x = Math.max(65, Math.min(width - 65, center))
    // Narrow plots omit colliding labels. A visible repeat can be the
    // third lag even when there are only two buttons.
    const markerAt = Number(label.getAttribute('data-event-tick'))
    const offset = markerAt - data.at
    button.style.left = x + 'px'
    group.append(button)
    label.style.visibility = 'hidden'
    let drag
    const reset = () => {
      drag = null
      button.textContent = caption
      button.style.left = x + 'px'
      group.removeAttribute('data-drag')
    }
    button.onpointerdown = (e) => {
      if (e.button !== 0 || e.isPrimary === false) return
      pause()
      button.setPointerCapture?.(e.pointerId)
      drag = { start: e.clientX, id: e.pointerId, at: data.at, moved: false }
    }
    button.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const dx = e.clientX - drag.start
      if (!drag.moved && Math.abs(dx) < 5) return
      drag.moved = true
      drag.at = shiftStart(data.at, dx, plotWidth, span)
      const newX = left + (plotWidth * (drag.at + offset - data.start)) / span
      group.dataset.drag = String(i)
      group.style.setProperty('--onset', newX + 'px')
      button.style.left = Math.max(60, Math.min(width - 60, newX)) + 'px'
      button.textContent = (i ? 'Linked ' : 'Start ') + seconds(drag.at + offset)
    }
    button.onpointercancel = button.onlostpointercapture = reset
    button.onpointerup = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const { at, moved } = drag
      reset()
      if (moved && at !== data.at) move(at)
      else if (!moved) edit()
    }
    // Enter, Space and assistive activation don't have a pointer sequence.
    button.onclick = (e) => {
      if (e.detail === 0) edit()
    }
  })
}

function outcome(record) {
  const result = describe(record.rows)
  if (result.fall != null) return 'fell at ' + seconds(result.fall)
  return (result.completed ? 'finished' : 'missed goal') + ' · ' + distance(result.x) + ' forward'
}

// Keep the original and two recent predecessors, even after a long tuning
// session. The trail lives outside the replay objects so exports stay small
// and no snapshot can recursively retain the rest of the history.
export function eventHistory() {
  let trail = [],
    owner,
    depth = 0

  // Capture before launching. Only the success callback commits the edit.
  // A failed run can therefore return to the previous walk with its trail.
  function capture(source, position) {
    const prior = source.log === owner ? trail : []
    const step = source.log === owner ? depth : 0
    const entries = [...prior, { source, position, step }]
    if (entries.length > 3) entries.splice(1, 1)
    return (next) => {
      trail = entries
      depth = step + 1
      owner = next.log
    }
  }

  function show(box, next, restore) {
    // A comparison or a reprojected deck keeps its investigation log. A
    // separate experiment may reuse the same trace from the session cache
    // but always has its own log, so it gets no stale history controls.
    if (next.log !== owner) {
      const i = trail.findIndex((entry) => entry.source.log === next.log)
      depth = i < 0 ? 0 : trail[i].step
      trail = i < 0 ? [] : trail.slice(0, i)
      owner = next.log
    }
    box.querySelector('.editHistory')?.remove()
    if (!trail.length) return
    const group = document.createElement('div')
    group.className = 'editHistory'
    const add = (entry, id, title) => {
      const button = document.createElement('button')
      button.id = id
      button.textContent = title
      button.title = outcome(entry.source.original)
      button.setAttribute('aria-description', button.title)
      button.onclick = () => {
        if (owner === next.log) restore(entry.source, entry.position)
      }
      group.append(button)
    }
    const prior = trail.at(-1)
    if (prior.step === depth - 1) add(prior, 'undoEvent', 'Undo edit')
    if (depth > 1) add(trail[0], 'restoreOriginal', 'Restore original')
    box.querySelector('h2').after(group)
  }
  return { capture, show }
}

export function openEvent(dialog, source, apply) {
  const draft = draftFor(source)
  const originals = structuredClone(draft.events)
  const { events, length } = draft
  const multiple = events.length > 1
  const root = dialog.querySelector('article')
  root.innerHTML = `<section id="eventEditor">
    <small>LIVE MUJOCO · ${length / HZ} S WALK</small>
    <h2>${multiple ? 'Edit the conditions' : conditionName(events[0].kind)}</h2>
    <div id="eventChoices"></div>
    <div id="eventFields"></div>
    <label>${multiple ? 'Shared start' : 'Start time'} <output id="eventTime"></output>
      <input id="eventStart" type="range" min="${onsetRange.min}" max="${onsetRange.max}" step="1" value="${draft.at}"></label>
    <p id="eventNote"></p>
    <button id="applyEvent" class="primary">Rerun this walk →</button>
    <button id="cancelEvent">Cancel</button>
  </section>`
  const $ = (q) => root.querySelector(q)
  const host = $('#eventFields')
  const start = $('#eventStart')
  const original = JSON.stringify(draft)
  const update = () => {
    draft.at = Number(start.value)
    const time = seconds(draft.at)
    $('#eventTime').textContent = time
    start.setAttribute('aria-valuetext', time)
    const push = length > END && events.some((e) => e.kind === 'push')
    const stopped = events.some((e) => e.kind === 'platform' && !e.yMm && !e.zMm)
    $('#eventNote').textContent = stopped
      ? 'Move the platform on at least one axis.'
      : (multiple ? 'All conditions start together. ' : '') +
        (push ? 'Second push at ' + seconds(draft.at + END) + '. ' : '') +
        'Recompute from reset. You can undo this edit.'
    $('#applyEvent').disabled = stopped || JSON.stringify(draft) === original
  }
  start.oninput = update
  const choices = []
  function select(index) {
    choices.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
    const e = events[index]
    const { kind } = e
    host.replaceChildren()
    function range(key, title, unit, min, max, step) {
      const label = document.createElement('label')
      label.innerHTML = title + ' <output></output><input type="range" data-field="' + key + '">'
      host.append(label)
      const slider = label.querySelector('input')
      Object.assign(slider, { min, max, step, value: e[key] })
      slider.oninput = () => {
        e[key] = Number(slider.value)
        const value = e[key] + ' ' + unit
        label.querySelector('output').textContent = value
        slider.setAttribute('aria-valuetext', value)
        update()
      }
      slider.oninput()
    }
    if (e.seed != null) {
      // Preserve the selected random directions or channels across retries.
      const push = kind === 'push'
      if (push) range('forceN', 'Force per push', 'N', 0.5, 8, 0.5)
      else range('lagTicks', 'Delay', '× 20 ms', 1, 8, 1)
      const note = document.createElement('p')
      note.textContent =
        'Same sequence · ' +
        schedule(e)
          .map((p) => (push ? p.fromDeg + '°' : sensors[p.sensor]))
          .join(' → ')
      host.append(note)
    } else if (kind === 'push' || kind === 'delay') {
      mountFault(host, kind, e, (next) => {
        // A default bearing or group on a legacy event is implicit.
        const initial = originals[index]
        if (initial.fromDeg == null && next.fromDeg === 90) delete next.fromDeg
        if (initial.sensor == null && next.sensor === 'all') delete next.sensor
        if ((next.forceN ?? next.lagTicks) % 2 !== 0) {
          if (kind === 'push') next.fromDeg ??= 90
          else next.sensor ??= 'all'
        }
        events[index] = next
        update()
      })
    } else if (kind === 'slip') {
      host.innerHTML = '<p>Lower friction makes it easier for a foot to slide.</p>'
      for (const level of levels.filter((l) => l.scenario === 'slip')) {
        const button = document.createElement('button')
        button.dataset.grip = level.text
        button.textContent = level.text
        button.setAttribute('aria-pressed', String(e.friction === level.options.friction))
        button.onclick = () => {
          e.friction = level.options.friction
          for (const b of host.querySelectorAll('button'))
            b.setAttribute('aria-pressed', String(b === button))
          update()
        }
        host.append(button)
      }
    } else if (kind === 'sticky') range('adhesionN', 'Pull per foot', 'N', 0.5, 8, 0.5)
    else {
      range('yMm', 'Sideways Y', 'mm', -60, 60, 5)
      range('zMm', 'Vertical Z', 'mm', -30, 30, 5)
    }
    update()
  }
  if (multiple)
    events.forEach((e, i) => {
      const b = document.createElement('button')
      b.textContent = conditionName(e.kind)
      b.dataset.editKind = e.kind
      b.onclick = () => select(i)
      choices.push(b)
      $('#eventChoices').append(b)
    })
  select(0)
  $('#applyEvent').onclick = () => {
    dialog.close()
    apply(draft)
  }
  $('#cancelEvent').onclick = () => dialog.close()
  dialog.showModal()
  dialog.scrollTop = 0
  root.querySelector('button, input, select').focus({ preventScroll: true })
}
