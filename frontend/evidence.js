import { schedule, sensors, bearingLabel } from './faults.js'
import { contrast, comparisonButton } from './contrast.js'
import { mixLabels, settingsLabel, settingText, conditionName, retainedText } from './mixes.js'
import { surfaceLabel, isSurface } from './surface-view.js'
import contacts from '../reports/contacts.json' with { type: 'json' }
import { investigation } from './investigation.js'
import { END, HZ } from './contract.js'

export const names = {
  clean: 'Walking trial',
  push: 'Side push',
  slip: 'Slick floor',
  delay: 'Sensor lag',
  sticky: 'Sticky floor',
  platform: 'Moving platform',
  compound: 'Custom walk',
  combined: 'Combined'
}
export const alternatives = { slip: 'Normal grip', push: 'No push', delay: 'Current input', sticky: 'No adhesion', platform: 'Still platform' }
export function traceLabels({ scenario, identity }) {
  if (scenario === 'compound') return mixLabels(identity.input)
  if (identity.event?.seed != null && ['push','delay'].includes(scenario))
    return [scenario === 'push' ? 'Two pushes' : 'Three delays', 'No sequence']
  if (scenario === 'push' && identity.event?.fromDeg != null)
    return ['Push from ' + identity.event.fromDeg + '°', 'No push']
  const condition = scenario === 'push' && identity.secondAt != null ? 'Two pushes' : names[scenario]
  return [condition, alternatives[scenario] ?? '']
}

export const seconds = (tick) => (tick / HZ).toFixed(2) + ' s'
export const degrees = (row) => ((row.tilt * 180) / Math.PI).toFixed(1) + '°'
export const distance = (meters) => (100 * meters).toFixed(1) + ' cm'

export function describe(rows) {
  let dwell = 0,
    fall = null,
    peak = rows[0]
  for (const row of rows) {
    if (!Number.isFinite(row.tilt)) throw Error('Missing tilt evidence')
    if (row.tilt > peak.tilt) peak = row
    dwell = row.tilt >= 1.2 ? dwell + 1 : 0
    if (dwell === 5 && fall === null) fall = row.tick - 4
  }
  const x = rows.at(-1).qpos[0] - rows[0].qpos[0]
  const lateral = rows.at(-1).qpos[1]
  const completed = fall === null && x >= 0.45 && Math.abs(lateral) < 0.2
  return { fall, peak, x, lateral, completed }
}

function event({ identity, scenario, rows }) {
  const { at, lagTicks, forceN } = identity
  if (scenario === 'compound') return [at, settingsLabel(identity.input)]
  if (isSurface(scenario)) return [at, surfaceLabel(identity.event)]
  if (scenario === 'push') return [at, forceN + ' N push for 100 ms']
  if (scenario === 'delay') return [at, (lagTicks * 1000) / HZ + ' ms sensor lag']
  if (scenario === 'slip') {
    const contact = rows.find((r) => r.slick && r.contacts.length)
    if (!contact) return [at, 'No foot contact measured']
    return [contact.tick, 'Foot friction ' + contact.contacts[0].toFixed(2)]
  }
  return [at, 'Combined disturbance']
}

export function findings(original, alternative, first) {
  const before = describe(original.rows)
  const after = alternative && describe(alternative.rows)
  const facts = []
  if (original.scenario !== 'clean') facts.push(event(original))
  if (original.identity.secondAt != null)
    facts.push([original.identity.secondAt, 'Second push · ' + original.identity.forceN + ' N for 100 ms'])
  if (after) facts.push([first, 'First divergence', 'split'])
  if (before.fall !== null) facts.push([before.fall, 'Fall began', 'tilt', 'fallJump'])
  facts.push([before.peak.tick, 'Peak tilt ' + degrees(before.peak), 'tilt'])
  facts.sort((a, b) => a[0] - b[0])
  if (!after) {
    const title =
      before.fall !== null
        ? 'Microduck fell'
        : before.completed
          ? 'Walk completed'
          : before.x < 0.45
            ? 'Short of the goal'
            : 'Drifted off course'
    const progress =
      before.x < 0 ? distance(-before.x) + ' backward' : distance(before.x) + ' forward'
    return { title, facts, progress, before }
  }
  let title = 'Neither run fell'
  if (before.fall !== null) {
    const fell = {slip: 'Fell on the slick floor', delay: 'Fell with sensor lag', push: 'Fell after the push'}
    title = after.fall === null ? (fell[original.scenario] ?? 'Only the original fell') : 'Both runs fell'
  }
  else if (after.fall !== null) title = 'Only the alternative fell'
  else if (isSurface(original.scenario) && !before.completed && after.completed)
    title = 'Back on course'
  if (original.identity.secondAt != null || original.scenario === 'compound') {
    if (!before.completed && after.completed && before.fall === null) title = 'Back on course'
    if (before.completed && !after.completed && after.fall === null) title = 'Replay missed the goal'
    if (before.completed && after.completed) title = 'Both walks finished'
    if (!before.completed && !after.completed && before.fall === null && after.fall === null) title = 'Both missed the goal'
  }
  const delay = ((first - original.identity.at) * 1000) / HZ
  // Compare both poses at the same instant. Peaks can occur at different ticks.
  const gap = original.rows.reduce(
    (best, row) => {
      const difference = Math.abs(row.tilt - alternative.rows[row.tick].tilt)
      return difference > best.tilt ? { tick: row.tick, tilt: difference } : best
    },
    { tick: first, tilt: 0 }
  )
  const condition = traceLabels(original)[1]
  const completion =
    before.completed === after.completed
      ? before.completed
        ? 'Both walks met the goal.'
        : 'Both walks missed the goal.'
      : after.completed
        ? 'Microduck met the goal only with ' + condition.toLowerCase() + '.'
        : 'Only the original met the goal.'
  let explanation = completion + ' Motion first differed ' + delay + ' ms after the change.'
  if (isSurface(original.scenario)) {
    const result = title === 'Back on course'
      ? 'Both stayed up. Only the undisturbed walk finished on course.'
      : completion
    explanation = result + ' Off center · ' + distance(Math.abs(before.lateral)) +
      ' vs ' + distance(Math.abs(after.lateral)) + '.'
  }
  return { title, facts, explanation, completion, before, after, gap }
}

// Lead with the decisive task constraint. The full scorecard in Explore
// reports both axes, including cases where both constraints were missed.
export function resultLine({ fall, x, lateral, completed }, goal = false) {
  if (fall != null) return 'Fell at ' + seconds(fall)
  if (completed) return 'Finished · ' + distance(x)
  if (x < 0.45 && Math.abs(lateral) >= 0.2 && !goal) return 'Short and off course'
  if (x < 0.45) return margin(0.45 - x) + ' short' + (goal ? ' of 45 cm' : '')
  if (Math.abs(lateral) === 0.2) return 'At the excluded 20 cm limit'
  return margin(Math.abs(lateral) - 0.2) + ' beyond' + (goal ? ' the 20 cm limit' : ' lane')
}

function margin(meters) {
  return meters < 0.0005 ? '<0.1 cm' : distance(meters)
}

// Compare the same finish constraints even when neither walk falls.
// A signed displacement distinguishes a retreat from a short walk.
function mixScores(box, outcomes, labels) {
  const table = document.createElement('table')
  table.className = 'mixScores'
  table.setAttribute('aria-label', 'Walk outcome at 12 seconds')
  function row(name, values, header = false) {
    const tr = document.createElement('tr')
    for (const [i, text] of [name, ...values].entries()) {
      const cell = document.createElement(header || !i ? 'th' : 'td')
      if (header || !i) cell.scope = header ? 'col' : 'row'
      cell.textContent = text
      tr.append(cell)
    }
    table.append(tr)
  }
  row('At 12 s', labels, true)
  row('Outcome', outcomes.map(o => o.fall !== null ? 'Fell · ' + seconds(o.fall) : o.completed ? 'Finished' : 'Missed goal'))
  row('Forward', outcomes.map(o => distance(o.x)))
  row('Off center', outcomes.map(o => distance(Math.abs(o.lateral))))
  box.append(table)
}

// Labels are generated only from validated records, with every seek keyed by tick.
export function renderEvidence(box, context, seek, branch, seekTilt) {
  const { original, alternative, first, selected, recorded } = context
  const s = original.scenario
  const { title, facts, explanation, completion, progress, gap, before, after } = findings(
    original,
    alternative,
    first
  )
  box.replaceChildren()
  function add(tag, text, cls = '') {
    const el = document.createElement(tag)
    el.textContent = text
    el.className = cls
    box.append(el)
    return el
  }
  const [baseline, reference] = traceLabels(original)
  const repeated = original.identity.secondAt != null
  const mix = s === 'compound' ? original.identity.input : null
  const multiple = mix?.events.length > 2
  const welcome = !selected && s === 'clean'
  const duration = original.rows.at(-1).tick / HZ
  if (!welcome) add('small', duration + ' s result', 'outcome')
  add('h2', welcome && before.completed ? 'Steady walk' : title)
  if (selected && !context.pair)
    add(
      'small',
      selected.study.toUpperCase() + ' · ' + ({ base:'CURRENT',candidate:'UPDATE',learned:'PRIOR' }[selected.policy] ?? selected.policy.toUpperCase()) + ' · ' + names[s]
    )
  const canTest = !selected && s !== 'clean' && !alternative
  const changeKind = mix?.remove ?? s
  const setting = mix?.events.find(e => e.kind === changeKind) ?? original.identity.event ?? original.identity
  const comparison = canTest || alternative ? contrast(changeKind, setting, repeated) : null
  const report =
    (canTest || alternative) && investigation(original, before, alternative, after, context)
  if (welcome && before.completed) {
    add('p', 'After ' + duration + ' seconds, Microduck finished ' + distance(before.x) + ' ahead of the start.')
    const finish = add('figure', '', 'finishLine')
    const goal = document.createElement('figcaption')
    goal.textContent = 'Forward goal · 45 cm'
    const bar = document.createElement('div')
    bar.style.setProperty('--goal', 100 * 0.45 / before.x + '%')
    finish.append(goal, bar)
  } else if (canTest) {
    const question = before.fall !== null ? 'Would it stay upright' :
      before.completed ? 'Would it still finish on course' : 'Could it finish on course'
    const kept = mix?.events.filter(e => e.kind !== mix.remove) ?? []
    const retained = multiple ? '' : kept.length ? {
      push: 'Both pushes stay. ', slip: 'The floor stays slick. ', delay: 'The sensor lag stays. ',
      sticky: 'The floor stays sticky. ', platform: 'The platform keeps moving. '
    }[kept[0].kind] : ''
    const timing = changeKind === 'push' && repeated && before.fall != null && before.fall < original.identity.secondAt
      ? 'The fall began before push 2. ' : ''
    const prompt = timing + retained + question + ' ' + comparison.condition + '?'
    add('p', (multiple ? '' : resultLine(before, true) + '. ') + prompt, 'hypothesis')
    if (multiple) mixScores(box, [before], [baseline])
  } else if (explanation) {
    let takeaway = completion
    if (!before.completed && after.completed && s === 'delay')
      takeaway = 'Microduck finished on course with current sensor readings.'
    if (!before.completed && after.completed && s === 'push')
      takeaway = 'Microduck finished on course without ' + (repeated ? 'the two pushes.' : 'the push.')
    if (isSurface(s)) takeaway = 'Off center · ' + distance(Math.abs(before.lateral)) +
      ' vs ' + distance(Math.abs(after.lateral)) + '. Limit 20 cm.'
    if (mix) {
      const change = {
        sticky: 'Releasing the feet', platform: 'Holding the platform still', push: repeated ? 'Removing both pushes' : 'Removing the push',
        slip: 'Restoring grip', delay: 'Using current readings'
      }[mix.remove]
      if (before.fall != null && after.fall != null) {
        const delta = after.fall - before.fall
        takeaway = delta === 0 ? change + ' left fall timing unchanged.' :
          change + ' moved the fall ' + seconds(Math.abs(delta)) + (delta > 0 ? ' later.' : ' earlier.')
      } else if (before.completed !== after.completed) {
        takeaway = change + (after.completed ? ' let Microduck finish on course.' : ' cost Microduck the finish.')
      } else {
        takeaway = change + ' changed motion. ' + completion
      }
    }
    if (repeated && !mix && before.fall != null && before.fall < original.identity.secondAt)
      takeaway = 'The fall began before push 2. The replay removed both.'
    const result = add('p', takeaway, 'result')
    if (multiple) mixScores(box, [before, after], [baseline, reference])
    else {
      const scores = add('div', '', 'traceScores')
      for (const [label, score] of [[baseline, before], [reference, after]]) {
        const line = document.createElement('div')
        const value = document.createElement('b')
        value.textContent = resultLine(score)
        line.append(label, value)
        scores.append(line)
      }
    }
    // The desktop introduction disappears on small screens. Keep the
    // controlled change beside the outcomes even with the proof folded.
    if (alternative) {
      const lead = document.createElement('span')
      lead.className = 'mobileChange'
      lead.textContent = 'Same start. Only ' + comparison.variable + ' changed. '
      result.prepend(lead)
    }
  } else if (!context.pair)
    add('p', progress + ' · ' + distance(Math.abs(before.lateral)) + ' off center in ' + duration + ' s.')
  if (multiple) {
    add('p', (alternative ? 'Both walks keep ' : 'Replay keeps ') + retainedText(mix) + '.', 'keptInputs')
  }
  if (canTest) {
    const test = add('button', '', 'primary')
    comparisonButton(test, comparison.pair, recorded)
    test.id = 'test'
    test.onclick = branch
    if (original.rows.length > END + 1) {
      const halfway = describe(original.rows.slice(0, END + 1))
      if (halfway.completed !== before.completed) {
        const outcome = (r) => r.completed ? 'on target' : 'off target'
        const check = add(
          'button',
          'At 6 s · ' + outcome(halfway) + ' → At ' + duration + ' s · ' + outcome(before),
          'checkpoint'
        )
        check.id = 'checkpoint'
        check.dataset.tick = END
        check.onclick = () => seek(END)
      }
    }
  }
  if (gap) {
    const moments = add('div', '', 'moments')
    moments.role = 'group'
    moments.setAttribute('aria-label', 'Jump to a replay moment')
    function moment(id, tick, label, jump, detail = '') {
      const button = document.createElement('button')
      button.id = id
      button.dataset.tick = tick
      button.onclick = () => jump(tick)
      const value = document.createElement('span')
      const time = document.createElement('b')
      time.textContent = seconds(tick)
      value.append(time, detail)
      button.append(label + ' ', value)
      moments.append(button)
      return button
    }
    const [tick, label] = facts.find(([, , kind]) => kind === 'split')
    moment('gap', gap.tick, 'Largest tilt gap', seekTilt, ' · ' + degrees(gap)).className = 'primary'
    moment('divergence', tick, label, seek)
  }
  if (multiple) {
    const details = add('details', '', 'mixInputs')
    const summary = document.createElement('summary')
    summary.textContent = 'Check the setup · ' + mix.events.length + ' conditions'
    details.append(summary)
    for (const event of mix.events) {
      const row = document.createElement('div')
      const label = document.createElement('strong')
      label.textContent = conditionName(event.kind)
      const value = document.createElement('span')
      value.textContent = settingText(event)
      const state = document.createElement('span')
      state.textContent = event.kind === mix.remove ? 'Remove in replay' : 'Keep'
      row.append(label, state, value)
      details.append(row)
    }
    const edit = document.createElement('button')
    edit.id = 'editMix'
    edit.setAttribute('aria-haspopup','dialog')
    edit.textContent = 'Change setup or comparison ↗'
    edit.onclick = () => document.querySelector('#experiment').click()
    if (!recorded) details.append(edit)
  }
  const program = mix?.events.find(e=>e.seed != null)
  if (program) {
    const jumps = add('div','','pulses')
    for (const item of schedule({...program, at:original.identity.at})) {
      const btn = document.createElement('button')
      btn.textContent = seconds(item.at)+' · '+(item.sensor ? sensors[item.sensor] : 'From '+bearingLabel(item.fromDeg))
      btn.dataset.tick = item.at
      btn.onclick = () => seek(item.at)
      jumps.append(btn)
    }
    add('p',program.kind === 'delay' ? 'Each delay lasts 0.6 s. Replay removes all three delays together.' : 'Both pushes are removed together in replay.', 'note')
  } else if (repeated && !selected) {
    const pulses = add('div', '', 'pulses')
    for (const [index, time] of [original.identity.at, original.identity.secondAt].entries()) {
      const jump = document.createElement('button')
      jump.textContent = 'Push ' + (index + 1) + ' · ' + seconds(time)
      jump.dataset.tick = time
      jump.onclick = () => seek(time)
      pulses.append(jump)
    }
  }
  if (canTest || alternative) {
    const details = add('details', '', 'investigation')
    const summary = document.createElement('summary')
    summary.textContent = report.heading
    const text = document.createElement('p')
    text.textContent = report.interpretation
    details.append(summary)
    if (!alternative) details.append(text)
    if (alternative) {
      const matched = document.createElement('p')
      matched.className = 'matched'
      matched.textContent = 'Same start · Unchanged replay matched.'
      details.append(text, matched)
    }
    const rival = document.createElement('p')
    rival.textContent = alternative ? report.rival : 'Another possibility · ' + report.rival
    details.append(rival)
    function jump(tick, label, kind) {
      const button = document.createElement('button')
      button.textContent = seconds(tick) + ' · ' + label
      button.dataset.tick = tick
      button.onclick = () => (kind === 'tilt' ? seekTilt(tick) : seek(tick))
      details.append(button)
      return button
    }
    for (const event of report.events) jump(...event)
    for (const { tick, label, kind } of report.references) {
      const sensor = original.rows[tick].sensor
      const prefix = kind === 'source' && sensor ? sensors[sensor] + ' · ' : ''
      jump(tick, prefix + label, kind).dataset.source = kind
    }
    const measurement = contacts.events.find((row) => row.traceHash === original.traceHash)
    if (
      measurement &&
      measurement.firstContactStep !== null &&
      measurement.fallTick === before.fall
    ) {
      const { stepMs, tickMs } = contacts
      const firstMs = measurement.firstContactStep * stepMs
      const review = document.createElement('p')
      review.className = 'contactReview'
      const mismatch = (measurement.fallTick === null) !== (measurement.sustainedStep === null)
      review.textContent =
        (mismatch ? 'Review this fall label. ' : '') +
        `In the original, a body part other than a sole first touched the floor at ${(firstMs / 1000).toFixed(3)} s. Longest continuous contact was ${measurement.longestSteps * stepMs} ms. The contact check uses 100 ms. The task score uses tilt.`
      details.append(review)
      jump(
        Math.round(firstMs / tickMs),
        'Frame nearest first body contact',
        'tilt'
      ).dataset.contact = 'body'
    }
    const unknown = document.createElement('p')
    unknown.className = 'unknown'
    unknown.textContent = report.unknown
    details.append(unknown)
    const caveat = document.createElement('p')
    caveat.className = 'note'
    caveat.textContent = report.caveat
    details.append(caveat)
  }
  if (canTest)
    add('p', progress + ' · ' + distance(Math.abs(before.lateral)) + ' off center in ' + duration + ' s.', 'note displacement')
  for (const [tick, label, kind, marker] of facts) {
    if ((multiple && tick === original.identity.at && !kind) || kind === 'split' || (context.pair && tick === before.fall && kind === 'tilt' && tick !== before.peak.tick)) continue
    const el = add('button', seconds(tick) + ' · ' + label, 'finding')
    if (marker) el.classList.add(marker)
    el.dataset.tick = tick
    el.onclick = () => (kind === 'tilt' ? seekTilt(tick) : seek(tick))
  }
  return gap?.tick ?? (welcome ? null : (before.fall ?? original.rows.at(-1).tick))
}
