import { END, HZ } from './contract.js'
import { describe, degrees, seconds } from './evidence.js'
import { examples, lossGroups } from './studies.js'

export const lateralLimit = 0.2
export const lateral = (row) => Math.abs(row.qpos[1])

// Include enough digits to distinguish near-boundary misses from successes.
export function centimetres(value, threshold = lateralLimit) {
  const cm = value * 100
  return cm.toFixed(Math.abs(value - threshold) < 0.001 ? 3 : 1)
}

// This is a playback landmark. Completion uses only the final lateral position.
export function lastExit(rows) {
  const inside = rows.findLastIndex((r) => lateral(r) < lateralLimit)
  return rows[inside + 1]?.tick ?? null
}

// Use both digests before showing either side as a known regression. A live
// runtime with different physics must not inherit an outcome from the report.
export function matchedPair(index, base, candidate) {
  const study = examples[index]?.study
  const group = lossGroups[study] ?? []
  const number = group.findIndex((r) => r.index === index || r.index + 1 === index)
  if (number < 0) throw Error('Missing policy pair')
  const reference = group[number]
  for (const [policy, trial] of Object.entries({ base, candidate })) {
    const expected = reference[policy]
    const outcome = describe(trial.rows)
    if (
      trial.traceHash !== expected.traceHash ||
      trial.scenario !== reference.scenario ||
      trial.identity.at !== reference.at ||
      outcome.x !== expected.x ||
      outcome.lateral !== expected.y ||
      outcome.fall !== expected.fallAt ||
      outcome.completed !== expected.success
    ) {
      throw Error('This run differs from the locked study. The paired result is unavailable.')
    }
  }
  const max = Math.max(...base.rows.map(lateral), ...candidate.rows.map(lateral))
  return {
    label: study === 'followup' ? 'Follow-up' : 'Loss',
    count: group.length,
    next: group[(number + 1) % group.length],
    number: number + 1,
    start: reference.candidate.fallAt ?? END,
    signal:
      reference.candidate.fallAt !== null
        ? 'tilt'
        : study === 'followup' && reference.candidate.x < 0.45
          ? 'travel'
          : 'side',
    base,
    candidate,
    reference,
    scale: Math.max(0.3, Math.ceil(max * 10) / 10)
  }
}

// Compare the issued request, the target applied to the motors after the
// actuator queue, and the next sampled configuration. No inference at END.
export function policyChanges({ base, candidate }) {
  function first(diff, length) {
    for (let i = 0; i < length; ++i) {
      if (diff(base.rows[i], candidate.rows[i])) return i
    }
    throw Error('Missing controller difference in a lost walk')
  }
  const vectorChanged = (key) => (a, b) => a[key].some((value, j) => value !== b[key][j])
  return {
    speed: first((a, b) => a.obs[48] !== b.obs[48], END),
    target: first(vectorChanged('ctrl'), END),
    pose: first(vectorChanged('qpos'), END + 1)
  }
}

// The first zero may be transient. Only mark the uninterrupted final
// sequence of zero requests. The terminal observation is never issued.
export function finalZero(rows) {
  const tick = rows.slice(0, END).findLastIndex((row) => row.obs[48] !== 0) + 1
  return tick === END ? null : tick
}

// A lost task can miss both boundaries. Compute the margins from the raw
// endpoint, preserving precision for the 20.014 cm near-boundary case.
export function lossExplanation({ base, candidate }) {
  if (!base.success || candidate.success) throw Error('Expected a lost baseline walk')
  const { x, y, fallAt } = candidate
  if (fallAt !== null) return `Current finished. Update fell at ${seconds(fallAt)}.`
  const misses = []
  if (x < 0.45) misses.push(centimetres(0.45 - x, 0) + ' cm short of the goal')
  const excess = Math.abs(y) - lateralLimit
  if (excess >= 0) misses.push(excess === 0
    ? 'on the 20 cm boundary'
    : centimetres(excess, 0) + ' cm beyond the side limit')
  if (!misses.length) throw Error('Missing reason for lost walk')
  return 'Current finished. Update ended ' + misses.join(' and ') + '.'
}

// Identities include default parameters for inactive disturbances. Only
// name those settings together on an actual combined trial.
export function combinedCondition({ scenario, identity }) {
  if (scenario !== 'combined') return null
  const { at, forceN, friction, lagTicks } = identity
  return `Both at ${seconds(at)} · ${forceN} N push · friction ${friction} · ${1000 * lagTicks / HZ} ms lag`
}

export function renderPair(box, { pair, selected }, swap, next, seekSignal) {
  const { reference, number } = pair
  const group = document.createElement('div')
  group.id = 'finish'
  group.setAttribute('role', 'group')
  group.setAttribute(
    'aria-label',
    'Finish positions in centimetres. Switch controllers at the same instant.'
  )
  group.innerHTML = '<div><b>At 6 s</b><span>Forward</span><span>Off center</span></div>'
  for (const [policy, label] of [
    ['base', 'Current'],
    ['candidate', 'Update']
  ]) {
    const { x, y, success, fallAt } = reference[policy]
    const outcome = success ? 'Finished' : fallAt !== null ? 'Fell' : 'Missed'
    const row = document.createElement('button')
    const active = selected.policy === policy
    row.setAttribute('aria-pressed', active)
    const forward = centimetres(x, 0.45)
    const side = centimetres(Math.abs(y))
    row.setAttribute(
      'aria-label',
      (policy === 'base' ? 'Current, VelStand' : 'Update, learned speed control') +
        ', ' + outcome + ', ' +
        forward +
        ' cm forward, ' +
        side +
        ' cm off center'
    )
    row.innerHTML = `<span class="pairPolicy"><b>${label}</b><span>${outcome}</span></span><span class="${x < 0.45 ? 'miss' : ''}">${forward}</span><span class="${Math.abs(y) >= lateralLimit ? 'miss' : ''}">${side}</span>`
    if (!active) {
      row.id = 'partner'
      row.onclick = swap
    } else row.disabled = true
    group.append(row)
  }
  const exit = lastExit(pair.candidate.rows)
  const tools = document.createElement('div')
  tools.id = 'pair-tools'
  function action(id, tick, label, signal) {
    const button = document.createElement('button')
    button.textContent = seconds(tick) + ' · ' + label
    button.id = id
    button.dataset.tick = tick
    button.onclick = () => seekSignal(signal, tick)
    tools.append(button)
  }
  const { speed, target, pose } = policyChanges(pair)
  const { fallAt } = reference.candidate
  const zero = finalZero(pair.candidate.rows)
  const lead = document.createElement('p')
  lead.id = 'pairLead'
  lead.textContent = lossExplanation(reference)
  const label = selected.policy === 'candidate' ? 'Update' : 'Current'
  box.querySelector('.outcome').textContent = '6 s result · Viewing ' + label
  if (zero !== null && fallAt !== null && zero < fallAt) {
    const ms = ((fallAt - zero) * 1000) / HZ
    lead.textContent += ` Update requested zero speed at ${degrees(pair.candidate.rows[zero])} of tilt, ${ms} ms before the fall.`
    action('zeroRequest', zero, 'Update requests 0 cm/s', 'speed')
  }
  const condition = combinedCondition(pair.base)
  if (condition) {
    const line = document.createElement('span')
    line.className = 'pairCondition'
    line.textContent = condition
    lead.append(line)
  }
  if (fallAt !== null) action('pairFall', fallAt, 'Update crosses fall threshold', 'tilt')
  action('firstSpeed', speed, 'First request difference', 'speed')
  if (exit !== null) action('exit', exit, 'Update leaves the band', 'side')
  action('finishTick', END, 'Finish', pair.signal === 'tilt' ? 'travel' : pair.signal)
  const caption = document.createElement('p')
  caption.className = 'note'
  caption.textContent =
    'Goal · At least 45 cm forward, under 20 cm off center and no fall. Select the other row to switch at the same instant.'
  const detail = document.createElement('details')
  const summary = document.createElement('summary')
  summary.textContent = 'When did the controllers differ?'
  const description = document.createElement('p')
  description.className = 'note'
  description.textContent =
    `Both ran from reset. At ${seconds(speed)}, Update (learned speed control) requested ${(pair.candidate.rows[speed].obs[48] * 100).toFixed(2)} cm/s while Current (VelStand) requested ${(pair.base.rows[speed].obs[48] * 100).toFixed(2)} cm/s. Motor targets differed at ${seconds(target)} and poses at ${seconds(pose)}. ` +
    (pose < reference.at
      ? `The walks were already different before the disturbance at ${seconds(reference.at)}.`
      : '')
  detail.append(summary, description)
  box.querySelector('h2').after(lead, group, caption, tools, detail)
  const following = document.createElement('button')
  following.id = 'nextLoss'
  following.textContent = number === pair.count ? 'First lost walk ↻' : 'Next lost walk →'
  following.onclick = next
  box.append(following)
}
