import { contrast, comparisonButton } from './contrast.js'
import { alternatives, names } from './evidence.js'
import { HZ } from './contract.js'
import { mountFault } from './fault-controls.js'
import { bearingLabel, faultLabel, randomFault, runEnd, schedule, sensors } from './faults.js'

const icons = {
  push: 'M2 12h15m-5-5 5 5-5 5M5 7h2m-2 10h2M21 4v16',
  delay: 'M12 3a9 9 0 1 1-9 9M12 7v5l4 2M2 4h5M1 8h4',
  slip: 'M2 16q3-3 6 0t6 0 7 0M2 20q3-3 6 0t6 0 7 0M4 11l13-8 3 5-8 4H5Z',
  sticky: 'M2 21h20M7 21v-7m5 7V9m5 12V9M3 12l14-9 4 5-10 6H4Z',
  platform: 'M2 17h20v4H2zM4 8h16M8 4 4 8l4 4m8-8 4 4-4 4M12 2v12'
}

const seconds = (tick) => (tick / HZ).toFixed(2) + ' s'
const signed = (value) => (value > 0 ? '+' : '') + value + ' mm'
const programmable = (kind) => kind === 'push' || kind === 'delay'
const title = (kind) => (kind === 'push' ? 'Push' : names[kind])
const timedEvents = (event) => (programmable(event.kind) ? schedule(event) : [event])

function setting(event) {
  switch (event.kind) {
    case 'push':
      return event.seed == null ? faultLabel(event) : '2 pushes · ' + event.forceN + ' N each'
    case 'delay':
      return event.seed == null
        ? faultLabel(event)
        : '3 sensors · ' + (event.lagTicks * 1000) / HZ + ' ms lag'
    case 'slip':
      return 'Friction ' + event.friction
    case 'sticky':
      return event.adhesionN + ' N per contacting foot'
    case 'platform':
      return 'Y ' + signed(event.yMm) + ' · Z ' + signed(event.zMm)
  }
}

// A later pulse may land after balance was already lost. Keep the first
// sustained-tilt onset distinct from the time the fall detector confirmed it.
function fallTiming(last) {
  const { event, fallTick } = last
  if (!last.fell || event.seed == null) return ''
  const later = timedEvents(event).findIndex((item) => item.at > fallTick)
  if (later < 1) return ''
  const unit = event.kind === 'push' ? 'push' : 'sensor delay'
  return 'The fall began before the ' + (later === 1 ? 'second' : 'third') + ' ' + unit + '. '
}

function verdict(last, result) {
  if (last.fell && !result.fell) return 'Only the original fell'
  if (!last.fell && result.fell) return 'Only the undisturbed walk fell'
  return last.fell ? 'Both fell' : 'Both stayed up'
}

function finding(last, result) {
  const lateral = last.lateralCm - result.lateralCm
  const forward = last.forwardCm - result.forwardCm
  const diff = (v) => Math.abs(v).toFixed(1) + ' cm'
  if (last.fell !== result.fell)
    return last.fell
      ? 'Removing the disturbance prevented this fall.'
      : 'Only the undisturbed walk fell.'
  if (Math.abs(lateral) >= 1)
    return (
      'With the disturbance, Microduck finished ' +
      diff(lateral) +
      (lateral > 0 ? ' farther off center.' : ' closer to center.')
    )
  if (Math.abs(forward) >= 1)
    return (
      'With the disturbance, Microduck finished ' +
      diff(forward) +
      (forward > 0 ? ' ahead.' : ' behind.')
    )
  return 'The two finishes differed by less than 1 cm in forward progress and distance off center.'
}

// Draw the full paired traces once. The cursor alone moves on a seek.
function plot(figure, traces, event, end) {
  const ceiling =
    Math.ceil(
      Math.max(...traces.flatMap((rows) => rows.map((row) => (row.tilt * 180) / Math.PI)), 10) / 10
    ) * 10
  const x = (tick) => 2 + (236 * tick) / end
  const points = (rows) =>
    rows
      .map(
        ({ tick, tilt }) =>
          x(tick).toFixed(2) + ',' + (98 - (94 * tilt * 180) / Math.PI / ceiling).toFixed(2)
      )
      .join(' ')
  figure.innerHTML = `<figcaption>Trunk tilt <span>0–${ceiling}°</span></figcaption>
    <svg viewBox="0 0 240 103" fill="none" stroke-width="2" role="img"
      aria-label="Trunk tilt over the full walk. Original dashed, alternative solid. Vertical markers show each disturbance.">
      <path d="M2 4H238M2 51H238M2 98H238" stroke="var(--line)"/>
      ${timedEvents(event)
        .map(({ at }) => `<path d="M${x(at)} 2V101" stroke="var(--alert)" stroke-dasharray="3 4"/>`)
        .join('')}
      <polyline stroke="var(--gold)" points="${points(traces[1])}"/>
      <polyline stroke="var(--teal)" stroke-dasharray="5 4" points="${points(traces[0])}"/>
      <path d="M0 0V103" stroke="var(--ink)"/>
    </svg>
    <div><span>0 s</span><span>${seconds(end)}</span></div>`
  const cursor = figure.querySelector('svg path:last-child')
  return (tick) => cursor.setAttribute('transform', 'translate(' + x(tick) + ')')
}

function section(id, html) {
  const el = document.createElement('section')
  el.id = id
  el.innerHTML = html
  return el
}

function action(kind) {
  const setup = kind !== 'slip'
  return `<button data-run-kind="${kind}" ${setup ? 'aria-expanded="false" aria-controls="runSetup"' : ''}>
    <svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${icons[kind]}"/></svg>
    <span>${title(kind)}<i aria-hidden="true">${setup ? '⌄' : ''}</i></span>
  </button>`
}

function slider(id, label, min, max, step, value) {
  return `<div class="runSlider">
    <label for="${id}">${label}</label><output for="${id}" aria-live="off"></output>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`
}

export function runPanel(main, { apply, align, pause, review, resume, seek, save, exit }) {
  const lead = section(
    'runLead',
    `
    <small>Microduck / Run mode</small>
    <h1></h1><p></p>
    <figure id="runPlot" hidden></figure><div id="runMethod"></div>`
  )
  const outcome = section(
    'runOutcome',
    `
    <div role="status" tabindex="-1"><small></small><h2></h2><p></p></div>
    <div id="runSequence" hidden></div>
    <div id="runPair" hidden>
      <div><span>Original</span><b></b><span class="runMetric"></span></div>
      <div><span>Without</span><b></b><span class="runMetric"></span></div>
      <p>Finish relative to the start · Peak tilt in the 4 s after the change</p>
    </div>
    <details id="runResponse" hidden><summary>Sensor and motor response</summary></details>
    <button id="runReview" hidden></button>
    <button id="runAlign" hidden>New lap at 2.00 s</button>
    <button id="runExit" hidden>Back to the lab</button>`
  )
  const deck = section(
    'runDeck',
    `
    <div id="runChoices" role="group" aria-label="Add a disturbance">
      ${['push', 'delay', 'slip', 'sticky', 'platform'].map(action).join('')}
    </div>
    <div id="runSetup" hidden>
      <div id="runFault" hidden></div>
      <div id="runAdhesive">${slider('runAdhesion', 'Stickiness per foot', 0.5, 8, 0.5, 4)}</div>
      <div id="runPlatform">
        <svg viewBox="-80 -45 160 90" aria-hidden="true">
          <path d="M-74 0H74M0-40V40" stroke="var(--line)"/>
          <path d="M-10 0H10" stroke="var(--muted)" stroke-width="3"/>
          <path id="runVector" stroke="var(--teal)" stroke-dasharray="3 2"/>
          <path id="runPlate" d="M-10 0H10" stroke="var(--gold)" stroke-width="5"/>
        </svg>
        ${slider('runY', 'Y · Sideways', -60, 60, 5, 40)}
        ${slider('runZ', 'Z · Vertical', -30, 30, 5, 15)}
      </div>
      <div id="runActions">
        <button id="runApply"></button>
        <button id="runRandom" hidden></button>
      </div>
      <span id="runSettingNote"></span>
    </div>
    <div id="runJumps" hidden>
      <button id="runAt"></button><button id="runFirst"></button>
      <button id="runSave">Export proof</button><button id="runResume">Run again</button>
    </div>
    <div id="runTime">
      <button id="runPause">Pause</button>
      <span id="runLap"></span>
      <div id="runRuler">
        <progress aria-label="Walk progress" max="600" value="0"></progress>
        <input id="runSeek" type="range" aria-label="Paired replay time" min="0" step="1" hidden>
      </div>
      <output aria-live="off" id="runClock"></output>
    </div>`
  )
  main.append(lead, outcome, deck)
  const $ = (selector) => main.querySelector(selector)
  const choices = [...deck.querySelectorAll('[data-run-kind]')]
  const setup = $('#runSetup')
  const faultHost = $('#runFault')
  const random = $('#runRandom')
  const sequence = $('#runSequence')
  const applyButton = $('#runApply')
  const button = $('#runPause')
  const scrub = $('#runSeek')
  const clock = $('#runClock')
  const lapReadout = $('#runLap')
  const progress = deck.querySelector('progress')
  const adhesion = $('#runAdhesion')
  const y = $('#runY')
  const z = $('#runZ')
  const defaults = {
    push: { kind: 'push', fromDeg: 90, forceN: 8 },
    delay: { kind: 'delay', sensor: 'all', lagTicks: 8 }
  }
  let selected,
    state,
    previous,
    moveCursor,
    fault,
    markSequence,
    refocus = false

  function configure(kind) {
    if (fault) {
      defaults[selected] = fault.read()
      faultHost.replaceChildren()
      fault = null
    }
    selected = kind
    setup.hidden = !kind
    for (const el of choices) {
      if (el.hasAttribute('aria-expanded'))
        el.setAttribute('aria-expanded', String(el.dataset.runKind === kind))
    }
    if (!kind) return
    $('#runAdhesive').hidden = kind !== 'sticky'
    $('#runPlatform').hidden = kind !== 'platform'
    faultHost.hidden = random.hidden = !programmable(kind)
    if (programmable(kind)) {
      const push = kind === 'push'
      fault = mountFault(faultHost, kind, defaults[kind])
      applyButton.disabled = false
      applyButton.textContent = push ? 'Push once' : 'Apply lag'
      random.textContent = push ? '2 random pushes' : '3 random sensors'
      $('#runSettingNote').textContent = push
        ? 'Random pushes use the same force from two directions, 6 s apart.'
        : 'Random lag affects one sensor at a time for 0.6 s each, 3 s apart. Manual lag lasts 4 s.'
      return
    }
    $('#runSettingNote').textContent =
      kind === 'platform'
        ? 'Peak offsets in mm. Out and back in 0.60 s. Positive Z lifts the floor.'
        : 'Adhesion pulls each foot toward the floor while it touches.'
    for (const input of [adhesion, y, z]) {
      const text = input === adhesion ? Number(input.value).toFixed(1) + ' N' : signed(+input.value)
      input.previousElementSibling.textContent = text
      input.setAttribute('aria-valuetext', text)
    }
    $('#runVector').setAttribute('d', 'M0 0L' + y.value + ' ' + -z.value)
    $('#runPlate').setAttribute('transform', 'translate(' + y.value + ' ' + -z.value + ')')
    applyButton.disabled = kind === 'platform' && +y.value === 0 && +z.value === 0
    applyButton.textContent = applyButton.disabled
      ? 'Set Y or Z'
      : kind === 'sticky'
        ? 'Apply sticky floor'
        : 'Move platform'
  }
  for (const el of choices) {
    const kind = el.dataset.runKind
    el.onclick = () => {
      if (kind === 'slip') apply({ kind, friction: 0.05 })
      else {
        configure(selected === kind ? null : kind)
        if (selected) {
          setup.scrollIntoView?.({ block: 'nearest' })
          if (el.matches(':focus-visible')) (fault || (kind === 'sticky' ? adhesion : y)).focus()
        }
      }
    }
  }
  for (const input of [adhesion, y, z]) input.oninput = () => configure(selected)
  random.onclick = () => apply(randomFault(fault.read()))
  applyButton.onclick = () =>
    apply(
      fault
        ? fault.read()
        : selected === 'sticky'
          ? { kind: selected, adhesionN: +adhesion.value }
          : { kind: selected, yMm: +y.value, zMm: +z.value }
    )
  button.onclick = () => pause()
  $('#runAlign').onclick = () => align()
  $('#runReview').onclick = () => review()
  $('#runResume').onclick = () => resume()
  $('#runExit').onclick = () => exit()
  $('#runSave').onclick = () => save()
  $('#runAt').onclick = () => seek(state.last.event.at)
  $('#runFirst').onclick = () => seek(state.result.first)
  scrub.oninput = () => seek(+scrub.value)

  function status(kicker, title, message = '') {
    outcome.querySelector('small').textContent = kicker
    outcome.querySelector('h2').textContent = title
    outcome.querySelector('p').textContent = message
  }

  // Read the exact input tape on every replay. Changing the controls or
  // scrubbing backwards must never draw another set of random events.
  function showSequence(event, comparing, active) {
    sequence.replaceChildren()
    sequence.hidden = event?.seed == null
    if (sequence.hidden) return
    const push = event.kind === 'push'
    const heading = document.createElement('small')
    heading.textContent =
      (push ? '100 ms per push' : '0.6 s per sensor') +
      (comparing ? ' · Select a time to replay' : '')
    sequence.append(heading)
    const entries = timedEvents(event).map(({ at, fromDeg, sensor }) => {
      const row = document.createElement(comparing ? 'button' : 'div')
      const time = document.createElement('b')
      time.textContent = seconds(at)
      const label = push ? 'From ' + bearingLabel(fromDeg) : sensors[sensor]
      row.append(time, label)
      if (comparing) {
        row.dataset.runAt = at
        row.onclick = () => seek(at)
      }
      sequence.append(row)
      return { row, at }
    })
    if (!active && !comparing) return
    let current
    return (tick) => {
      const next = entries.findLast((item) => item.at <= tick)
      if (current === next) return
      current?.row.removeAttribute('aria-current')
      next?.row.setAttribute('aria-current', 'step')
      current = next
    }
  }

  function render({ phase, last, result, event, error, traces }) {
    const comparing = phase === 'review'
    if (!comparing) {
      $('#runResponse').hidden = true
      $('#runResponse').open = false
      $('#runResponse .responseOrder')?.remove()
    }
    const walking = phase === 'walking' || phase === 'aligned'
    const active = phase === 'event'
    const measured = active ? event : comparing || phase === 'walking' ? last?.event : null
    const program = measured?.seed != null
    markSequence = showSequence(measured, comparing, active)
    const available = walking || active || comparing
    if (!walking) configure(null)
    button.disabled = !available
    for (const el of choices) {
      el.disabled = !walking
      el.toggleAttribute('data-applied', active && event.kind === el.dataset.runKind)
    }
    $('#runPlot').hidden = !comparing || !traces
    moveCursor = comparing && traces ? plot($('#runPlot'), traces, last.event, result.end) : null
    $('#runChoices').hidden = comparing || phase === 'error'
    $('#runJumps').hidden = $('#runPair').hidden = scrub.hidden = !comparing
    progress.hidden = comparing
    $('#runExit').hidden = phase !== 'error'
    const test = $('#runReview')
    test.hidden = phase !== 'walking' || !last
    $('#runAlign').hidden = phase !== 'walking'
    lead.querySelector('h1').textContent = comparing ? 'One change.' : 'Pick a step.'
    lead.querySelector('p').textContent = comparing
      ? program
        ? 'See how the same walk unfolds without the entire sequence.'
        : 'The same walk, with just the disturbance removed.'
      : 'Try a disturbance while Microduck walks. Each new lap starts from reset.'
    $('#runMethod').textContent = comparing
      ? program
        ? 'Both walks use the same policy. This test cannot isolate the effect of one event.'
        : 'Both walks use the same policy. The result applies only to this step in simulation.'
      : 'Clean laps last 12 s. After a change, the lap ends 4 s after the last disturbance starts.'
    if (phase === 'starting') status('Run mode', 'Getting ready')
    else if (phase === 'aligning') status('New lap', 'Walking to 2.00 s')
    else if (phase === 'aligned')
      status(
        'Paused at 2.00 s',
        'Same step.',
        'Choose a disturbance to compare settings at this exact step, or press Play.'
      )
    else if (phase === 'error') status('Run stopped', 'Could not continue', error)
    else if (phase === 'checking')
      status(
        'Checking replay',
        'Same step?',
        'Repeating the original walk and testing it without the disturbance.'
      )
    else if (active)
      status(
        (event.kind === 'delay' ? 'Starts at ' : 'Applied at ') + seconds(event.at),
        title(event.kind),
        setting(event) + ' · Watching for a fall.'
      )
    else if (comparing) {
      status(
        title(measured.kind) + ' · ' + setting(measured),
        verdict(last, result),
        fallTiming(last) + finding(last, result) + ' Unchanged replay matched.'
      )
      $('#runPair div:first-of-type > span').textContent = program
        ? 'Sequence on'
        : title(measured.kind)
      $('#runPair div:last-of-type > span').textContent = program
        ? 'Sequence off'
        : alternatives[measured.kind]
      $('#runPair p').textContent =
        'Finish relative to the start · Peak tilt in the ' +
        (result.end - measured.at) / HZ +
        ' s after the ' +
        (program ? 'first change' : 'change')
      const labels = outcome.querySelectorAll('#runPair b')
      const metrics = outcome.querySelectorAll('.runMetric')
      for (const [i, run] of [last, result].entries()) {
        labels[i].textContent = run.fell ? 'Fell at ' + seconds(run.fallTick) : 'No fall'
        metrics[i].replaceChildren()
        for (const [label, value, unit] of [
          ['Sideways', run.lateralCm, ' cm'],
          ['Forward', run.forwardCm, ' cm'],
          ['Peak tilt', run.peakDeg, '°']
        ]) {
          const key = document.createElement('span')
          key.textContent = label
          const reading = document.createElement('span')
          reading.textContent = value.toFixed(1) + unit
          metrics[i].append(key, reading)
        }
      }
      $('#runAt').textContent = 'Applied · ' + seconds(measured.at)
      $('#runFirst').textContent = 'First split · ' + seconds(result.first)
      scrub.max = String(result.end)
    } else if (last) {
      const { kind, at } = last.event
      status(
        'Last test · ' + title(kind) + ' · ' + setting(last.event),
        last.fell ? 'Microduck fell' : 'Stayed upright',
        'Applied at ' +
          seconds(at) +
          '. ' +
          (last.fell
            ? 'Fall began at ' + seconds(last.fallTick) + '.'
            : 'No fall in the next ' + (last.end - at) / HZ + ' s.')
      )
      comparisonButton(
        test,
        program
          ? kind === 'push'
            ? 'Two pushes vs no pushes'
            : 'Three delays vs current readings'
          : contrast(kind, last.event).pair
      )
    } else
      status(
        'Live simulation',
        'Will it fall?',
        'Choose a push direction or delay a sensor. Try a random sequence to test several steps.'
      )
  }

  function update(next) {
    state = next
    const { phase, paused, tick = 0, event, lap = 1 } = next
    if (phase !== previous) {
      refocus ||= deck.contains(document.activeElement) || outcome.contains(document.activeElement)
      render(next)
      if (refocus && !['checking', 'starting', 'aligning'].includes(phase)) {
        if (phase === 'review' || phase === 'error') outcome.querySelector('[role=status]').focus()
        else if (phase === 'event') button.focus()
        else if (!$('#runReview').hidden && previous === 'event')
          $('#runReview').focus({ preventScroll: true })
        else choices[0].focus({ preventScroll: true })
        refocus = false
      }
      previous = phase
    }
    const caption = paused ? 'Play' : 'Pause'
    if (button.textContent !== caption) button.textContent = caption
    const lapLabel = phase === 'review' ? 'Replay' : 'Lap ' + Math.max(1, lap)
    if (lapReadout.textContent !== lapLabel) lapReadout.textContent = lapLabel
    const time = seconds(tick)
    if (clock.textContent !== time) clock.textContent = time
    markSequence?.(tick)
    if (phase === 'review') {
      moveCursor?.(tick)
      scrub.value = String(tick)
      scrub.setAttribute('aria-valuetext', time)
    } else {
      const end = event ? runEnd(event) : 12 * HZ
      if (progress.max !== end) progress.max = end
      progress.value = tick
    }
  }
  function showResponse(steps) {
    $('#runResponse').append(steps)
    $('#runResponse').hidden = false
  }
  return {
    update,
    showResponse,
    destroy() {
      lead.remove()
      outcome.remove()
      deck.remove()
    }
  }
}
