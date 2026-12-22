import { mountFault } from './fault-controls.js'
import { randomFault } from './faults.js'
import { orders, startFleet } from './fleet.js'
import { contrast } from './contrast.js'
import { AT, END, HZ } from './contract.js'
import { LONG } from './horizon.js'
import { names } from './evidence.js'
import { examples, conditionName, settingText, retainedText } from './mixes.js'
import { levels } from './levels.js'
import { isSurface } from './surface-view.js'
import { surfacePresets } from './surface-trials.js'

const kinds = ['push', 'slip', 'delay', 'sticky', 'platform']
const choices = (kind) =>
  isSurface(kind)
    ? surfacePresets.filter((p) => p.input.kind === kind)
    : levels
        .filter((l) => l.scenario === kind)
        .map(({ key, text, options }) => {
          const { at, ...fields } = options
          return { key, label: text, input: { kind, ...fields } }
        })

// Keep the selection local. Closing the dialog never mutates the walk in view.
export function openBuilder(dialog, current, duration, recorded, { single, mix, sweep, fleet, warehouse }) {
  const { original, compound, levelKey } = current
  const { scenario, identity } = original
  const root = dialog.querySelector('article')
  root.innerHTML = `<section id="builder">
    <div class="experimentMode" role="group" aria-label="Experiment type">
      <button id="oneMode" aria-pressed="true" aria-controls="oneSetup"><b>Walk</b><span>${recorded ? 'Replay a disturbance' : 'Combine disturbances'}</span></button>
      <button id="warehouseMode"><b>Factory route ↗</b><span>${recorded ? 'Replay 3 route pairs' : 'Train a delivery controller'}</span></button>
      <button id="fleetMode" aria-pressed="false" aria-controls="fleetSetup"><b>Fleet test</b><span>80 published walks · 60 follow-up walks</span></button>
    </div>
    <div id="oneSetup">
    <small>${recorded ? 'RECORDINGS' : 'LIVE MUJOCO'}</small>
    <h2>${recorded ? 'What should Microduck face?' : 'Add conditions'}</h2>
    <div class="choiceHelp" ${recorded ? 'hidden' : ''}>
      <span id="chooseHint">Pick one or combine several in the same walk.</span>
      <button id="allKinds">Add all five</button>
    </div>
    <div class="choices" ${recorded ? '' : 'data-multiple aria-describedby="chooseHint"'} role="group" aria-label="Disturbances">
      ${kinds
        .map((k) => {
          const name = recorded ? names[k] : conditionName(k)
          return `<button data-kind="${k}" aria-label="${name}">${name}</button>`
        })
        .join('')}
    </div>
    <div class="choiceHelp" id="walkSummary" hidden>
      <span id="selectedCount" role="status"></span>
      <button id="clearKinds">Clear all</button>
    </div>
    <div id="firstSettings"></div>
    <p id="contactNote" hidden>Slick lowers resistance to sliding. Sticky pulls each foot toward the floor during contact. Both can act at once.</p>
    <div id="replaySettings"></div>
    <div id="plan" aria-live="polite"></div>
    <button id="tryWalk">${recorded ? 'Open walk' : 'Run experiment'} →</button>
    <button id="programWalk" hidden></button>
    <div class="exampleList">
      <small>${recorded ? 'OPEN A RECORDING' : 'EXAMPLE WALKS'}</small>
      ${examples.map(({ key, input }) => `<button data-example="${key}">${input.events.map((e) => names[e.kind]).join(' + ')} ↗</button>`).join('')}
    </div>
    <p class="sourceNote" ${recorded ? '' : 'hidden'}>Live simulation lets you customize up to five disturbances.</p>
    <button id="openSweep">Compare 4 strengths or edit the speed rule ↗</button>
    </div>
    <div id="fleetSetup" hidden>
      <small>PUBLISHED WALKS / 6 SECONDS EACH</small>
      <h2>Should we change how the duck walks?</h2>
      <p>Each mission gives one duck six seconds to walk 45 cm and finish less than 20 cm off center without falling. Compare two attempts. The current controller requests a steady speed. The update can slow the duck down when it tilts or turns.</p>
      <label>Mission set<select id="fleetSet">
        <option value="moderate">Four conditions · 80 missions</option>
        <option value="followup">Later disturbances · 60 missions</option>
      </select></label>
      <p id="fleetPlan" aria-live="polite"></p>
      <div id="fleetLineup"></div>
      <p>Keep the current controller if the update causes a new fall or misses a goal the duck used to reach.</p>
      <details><summary>Choose which timings to test first</summary>
        <label>Disturbance order<select id="planOrder">${Object.entries(orders)
          .map(([value, label]) => `<option value="${value}">${label}</option>`)
          .join('')}</select></label>
      </details>
      <button id="tryFleet"></button>
      <p class="sourceNote">This study uses its own saved MuJoCo walks. It does not evaluate your route or a custom speed rule.</p>
      ${recorded ? '' : '<button id="verifyFleet">Run both controllers again in MuJoCo →</button><p class="sourceNote" id="liveCost"></p>'}
      <button id="fleetFactory">${recorded ? 'Replay a factory route' : 'Train on a factory route'} →</button>
    </div>
  </section>`
  const get = (selector) => root.querySelector(selector)
  get('#fleetFactory').onclick = get('#warehouseMode').onclick = warehouse
  function fleetPlan() {
    const { fleet: plan } = startFleet(get('#fleetSet').value, get('#planOrder').value)
    const n = plan.conditions.length
    const first = plan.ordered[0].run.at / HZ
    get('#fleetPlan').textContent =
      `Start with ${n} missions, one per condition. Each disturbance begins at ${first.toFixed(2)} s. If the update passes, expand to ${n * 5} missions.`
    get('#fleetLineup').innerHTML = plan.conditions
      .map((k) => `<span>${k === 'combined' ? 'All three together' : names[k]}</span>`)
      .join('')
    get('#tryFleet').textContent = `Replay the first ${n} missions →`
    if (!recorded)
      get('#liveCost').textContent =
        `${n * 2} fresh simulations on this device. Each trace must match the study. You can stop at any time.`
  }
  for (const mode of ['one', 'fleet']) {
    get('#' + mode + 'Mode').onclick = () => {
      for (const key of ['one', 'fleet']) {
        get('#' + key + 'Mode').setAttribute('aria-pressed', String(mode === key))
        get('#' + key + 'Setup').hidden = mode !== key
      }
      if (mode === 'fleet') fleetPlan()
    }
  }
  get('#fleetSet').onchange = get('#planOrder').onchange = fleetPlan
  const launchFleet = (live) =>
    fleet({ study: get('#fleetSet').value, order: get('#planOrder').value, live })
  get('#tryFleet').onclick = () => launchFleet(false)
  if (!recorded) get('#verifyFleet').onclick = () => launchFleet(true)
  const pick = Object.fromEntries(
    kinds.map((kind) => [kind, choices(kind).find((p) => p.key === kind)])
  )
  let first = kinds.includes(scenario) ? scenario : 'push'
  // Keep selection order for the existing incident format. Editing a
  // strength or switching tabs must never reorder the inputs.
  let active = recorded || kinds.includes(scenario) ? [first] : []
  let remove = null
  let length = duration
  if (levelKey) pick[first] = choices(first).find((p) => p.key === levelKey) ?? pick[first]
  if (current.surface) {
    const { at, ...input } = identity.event
    pick[first] = {
      input,
      key: surfacePresets.find((p) => JSON.stringify(p.input) === JSON.stringify(input))?.key
    }
  }
  function preset(input) {
    first = input.events[0].kind
    active = input.events.map((e) => e.kind)
    length = input.horizon ?? length
    remove = input.remove
    for (const event of input.events) {
      // Reopening a randomized run starts a manual draft at its strength.
      // The original seed remains in the case, never reused silently.
      if (event.seed != null) {
        const { kind, forceN, lagTicks } = event
        pick[kind] = {
          input: kind === 'push' ? { kind, forceN, fromDeg: 90 } : { kind, lagTicks, sensor: 'all' }
        }
        continue
      }
      pick[event.kind] = choices(event.kind).find(
        (p) => JSON.stringify(p.input) === JSON.stringify(event)
      ) ?? { input: { ...event } }
    }
  }
  if (compound && !recorded) preset(compound)
  function settings(kind) {
    const { input, key } = pick[kind]
    if (!recorded && ['push', 'delay'].includes(kind)) return `<div data-fault="${kind}"></div>`
    if (isSurface(kind) && !recorded) {
      const range = (field, label, min, max, step) =>
        `<label>${label}<input type="number" data-field="${field}" min="${min}" max="${max}" step="${step}" value="${input[field]}" required></label>`
      return kind === 'sticky'
        ? range('adhesionN', 'Pull per foot (N)', 0.5, 8, 0.5)
        : range('yMm', 'Sideways Y (mm)', -60, 60, 5) + range('zMm', 'Vertical Z (mm)', -30, 30, 5)
    }
    return `<label>${kind === 'slip' ? 'Friction · lower is slicker' : names[kind]}
      <select data-strength="${kind}">${choices(kind)
        .map(
          (p) => `<option value="${p.key}"${p.key === key ? ' selected' : ''}>${p.label}</option>`
        )
        .join('')}</select></label>`
  }
  function recipe() {
    return { events: active.map((k) => pick[k].input), remove }
  }
  function update() {
    const multiple = active.length > 1
    const end = multiple ? LONG : isSurface(first) ? END : length
    const plan = get('#plan')
    const invalid = [...root.querySelectorAll('[data-field]')].find((el) => !el.checkValidity())
    const stationary =
      active.includes('platform') && !pick.platform.input.yMm && !pick.platform.input.zMm
    get('#tryWalk').disabled = !active.length || !!invalid || stationary
    for (const el of root.querySelectorAll('[data-setting]')) {
      const kind = el.dataset.setting
      const input = pick[kind].input
      // The shared summary assumes two pulses in a combined walk. A
      // six-second single push ends before the second pulse.
      el.textContent =
        kind === 'push' && end === END
          ? input.forceN + ' N from ' + (input.fromDeg ?? 90) + '°'
          : settingText(input)
    }
    if (!active.length) {
      plan.textContent = 'Try adding Slick floor, then Push. You can adjust each one.'
      return
    }
    if (invalid || stationary) {
      plan.textContent = invalid
        ? 'Choose a value from ' +
          invalid.min +
          ' to ' +
          invalid.max +
          ' in steps of ' +
          invalid.step +
          '.'
        : 'Move the platform on at least one axis.'
      return
    }
    const pushes = active.includes('push') && end === LONG
    const timing = multiple
      ? 'All start at 2 s.' + (pushes ? ' A second push follows at 8 s.' : '')
      : pushes
        ? 'Pushes at 2 and 8 s.'
        : 'Starts at 2 s.'
    const question = multiple
      ? 'Replay keeps ' + retainedText(recipe()) + '.'
      : 'Compare ' + contrast(first, pick[first].input, pushes).pair + '.'
    plan.textContent = end / HZ + ' s walk · ' + timing + ' ' + question
  }
  function draw(expanded) {
    first = active[0]
    const multiple = active.length > 1
    if (!multiple) remove = null
    else if (!active.includes(remove)) remove = active.at(-1)
    for (const btn of root.querySelectorAll('[data-kind]')) {
      const kind = btn.dataset.kind
      btn.setAttribute('aria-pressed', String(active.includes(kind)))
      btn.onclick = () => {
        if (recorded) active = [kind]
        else if (active.includes(kind)) active = active.filter((k) => k !== kind)
        else active.push(kind)
        draw(kind)
      }
    }
    get('#allKinds').disabled = active.length === kinds.length
    get('#clearKinds').disabled = !active.length
    get('#walkSummary').hidden = recorded || !active.length
    get('#selectedCount').textContent =
      'Your walk · ' + active.length + (active.length === 1 ? ' condition' : ' conditions')
    if (!recorded) {
      const group = active.length === 2 ? 'both' : 'all ' + active.length
      get('#tryWalk').textContent = multiple ? 'Run ' + group + ' conditions →' : 'Run experiment →'
    }
    get('#contactNote').hidden = !(active.includes('sticky') && active.includes('slip'))
    get('#openSweep').hidden = multiple
    const lengthPicker =
      first && !multiple && !isSurface(first)
        ? `<label>Walk length<select id="walkLength"><option value="${END}">6 seconds</option><option value="${LONG}">12 seconds</option></select></label>`
        : ''
    get('#firstSettings').innerHTML = recorded
      ? settings(first) + lengthPicker
      : active
          .map(
            (k) => `<div class="conditionRow">
          <details class="mixSetting" name="walkSetting" ${k === expanded ? 'open' : ''}>
            <summary><b>${conditionName(k)}</b><span data-setting="${k}"></span>
              <span class="settingAction"><span>Edit</span><span>Done</span></span>
            </summary>
            <div>${settings(k)}${lengthPicker}</div>
          </details>
          <button data-remove-kind="${k}" aria-label="Remove ${conditionName(k)}" title="Remove ${conditionName(k)}">×</button>
        </div>`
          )
          .join('')
    for (const btn of root.querySelectorAll('[data-remove-kind]')) {
      btn.onclick = () => {
        // Return keyboard focus to the corresponding add button. The same
        // action restores the user's settings if they change their mind.
        const toggle = get('[data-kind="' + btn.dataset.removeKind + '"]')
        toggle.click()
        toggle.focus()
      }
    }
    const durationSelect = get('#walkLength')
    if (durationSelect) {
      durationSelect.value = String(length)
      durationSelect.onchange = () => {
        length = Number(durationSelect.value)
        update()
      }
    }
    get('#replaySettings').innerHTML = multiple
      ? `<label>For comparison, replay without<select id="removeOne">${active
          .map((k) => `<option value="${k}">${conditionName(k)}</option>`)
          .join('')}</select></label>`
      : ''
    if (multiple) {
      get('#removeOne').value = remove
      get('#removeOne').onchange = (e) => {
        remove = e.target.value
        update()
      }
    }
    for (const host of root.querySelectorAll('[data-fault]')) {
      const kind = host.dataset.fault
      const save = (input) => {
        // Exact preset settings keep their original trace identities.
        const preset = choices(kind).find((p) =>
          kind === 'push'
            ? input.fromDeg === 90 && p.input.forceN === input.forceN
            : input.sensor === 'all' && p.input.lagTicks === input.lagTicks
        )
        pick[kind] = preset ?? { input }
      }
      const widget = mountFault(host, kind, pick[kind].input, (input) => {
        save(input)
        update()
      })
      save(widget.read())
    }
    const program = get('#programWalk')
    program.hidden = recorded || multiple || !['push', 'delay'].includes(first)
    program.textContent =
      first === 'push'
        ? 'Push from 2 random directions · 12 s →'
        : 'Delay 3 random sensor groups · 12 s →'
    program.onclick = () => {
      const fault = randomFault(pick[first].input)
      dialog.close()
      mix({ events: [fault], remove: first, horizon: LONG })
    }
    for (const el of root.querySelectorAll('[data-strength]'))
      el.onchange = () => {
        const kind = el.dataset.strength
        pick[kind] = choices(kind).find((p) => p.key === el.value)
        update()
      }
    for (const el of root.querySelectorAll('[data-field]'))
      el.oninput = () => {
        const field = el.dataset.field
        const kind = field === 'adhesionN' ? 'sticky' : 'platform'
        pick[kind] = { input: { ...pick[kind].input, [field]: Number(el.value) } }
        update()
      }
    update()
  }
  get('#allKinds').onclick = () => {
    active = [...new Set([...active, ...kinds])]
    draw()
    get('#removeOne').focus()
  }
  get('#clearKinds').onclick = () => {
    active = []
    draw()
    get('[data-kind]').focus()
  }
  for (const btn of root.querySelectorAll('[data-example]'))
    btn.onclick = () => {
      const { input } = examples.find((p) => p.key === btn.dataset.example)
      if (recorded) {
        dialog.close()
        return mix(input)
      }
      preset(input)
      draw()
      get('#tryWalk').focus()
    }
  get('#tryWalk').onclick = () => {
    dialog.close()
    if (active.length > 1) mix(recipe())
    else if (pick[first].input.fromDeg != null || pick[first].input.sensor != null)
      mix({ events: [pick[first].input], remove: first, horizon: length })
    else single(pick[first], length)
  }
  get('#openSweep').onclick = () => {
    const onset = levels.some((l) => l.key === levelKey) ? identity.at : AT
    sweep(first ?? 'push', length, onset)
  }
  draw(active.length === 1 ? first : undefined)
  dialog.showModal()
  dialog.scrollTop = 0
  get('#oneMode').focus({ preventScroll: true })
}
