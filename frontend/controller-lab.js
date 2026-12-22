import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import { HZ, speedCommand } from './contract.js'
import { describe, names, seconds } from './evidence.js'
import { verify } from './lab-replay.js'
import { centimetres } from './paired.js'
import { alignRange, plotCursor, plotData, readings } from './telemetry.js'

// Keep development separate from the locked evaluation and its recommendation.
export const developmentTick = 78
const rule = protocol.controls.rule
const sliders = ['Starting multiplier', 'Tilt sensitivity', 'Rotation sensitivity']
const conditions = Object.fromEntries(
  ['push', 'slip', 'delay', 'combined'].map((scenario) => {
    const { forceN, friction, lagTicks } = protocol.conditions[scenario]
    const settings = [
      forceN && forceN + ' N',
      friction && friction.toFixed(2) + ' friction',
      lagTicks && (lagTicks * 1000) / HZ + ' ms'
    ]
    return [scenario, names[scenario] + ' · ' + settings.filter(Boolean).join(', ')]
  })
)

export function controllerConfig(scenario, weights) {
  if (
    !Object.hasOwn(conditions, scenario) ||
    !protocol.train.includes(developmentTick) ||
    !Array.isArray(weights) ||
    weights.length !== 3 ||
    !protocol.bounds.every(
      ([low, high], i) => Number.isFinite(weights[i]) && weights[i] >= low && weights[i] <= high
    )
  )
    throw Error('Outside the controller development protocol')
  return {
    scenario,
    options: {
      at: developmentTick,
      forceN: 8,
      friction: 0.05,
      lagTicks: 8,
      ...protocol.conditions[scenario],
      weights: [...weights]
    }
  }
}

// Synthetic IMU inputs for the response curve only. The worker uses measured inputs.
export function previewSpeed(weights, degrees) {
  return 100 * speedCommand([1, 0, 0, 0, 0, -Math.cos((degrees * Math.PI) / 180)], 0.2, weights)
}

export async function controllerPair(config, simulate, active = () => true, step = () => {}) {
  const { scenario, options } = controllerConfig(config.scenario, config.options.weights)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  if (!same(config.options, options)) throw Error('Unexpected development settings')
  const runs = []
  for (const weights of [null, options.weights]) {
    if (!active()) return
    step(weights ? 'Testing your settings · 2 of 2' : 'Testing Current · 1 of 2')
    const expected = { ...options, weights }
    const record = await simulate(scenario, structuredClone(expected))
    if (!active()) return
    await verify(record)
    if (
      record.scenario !== scenario ||
      record.rows.length !== 301 ||
      Object.entries(expected).some(([key, v]) => !same(record.identity[key], v))
    )
      throw Error('Run does not match the selected condition')
    runs.push(record)
  }
  const [base, candidate] = runs
  if (
    !same({ ...candidate.identity, weights: null }, base.identity) ||
    !same(base.rows[0].qpos, candidate.rows[0].qpos) ||
    !same(base.rows[0].qvel, candidate.rows[0].qvel)
  )
    throw Error('The two walks did not share a model and reset state')
  return { base, candidate }
}

function save(data) {
  const link = document.createElement('a')
  link.download = 'aftermath-controller-' + data.scenario + '.json'
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  )
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function preview(host, weights) {
  const points = Array.from(
    { length: 91 },
    (_, i) => 14 + 3 * i + ',' + (83 - 3 * previewSpeed(weights, i / 2)).toFixed(2)
  )
  const speed = previewSpeed(weights, 15)
  host.innerHTML = `<svg aria-hidden="true" viewBox="0 0 300 109">
    <path d="M14 23H284M14 53H284M14 83H284" stroke="var(--line)" />
    <polygon points="14,83 ${points.join(' ')} 284,83" fill="var(--wash)" />
    <path d="M14 23H284" stroke="var(--teal)" stroke-dasharray="4 3" />
    <polyline points="${points.join(' ')}" fill="none" stroke="#a45b05" stroke-width="2.5" />
    <circle cx="104" cy="${83 - 3 * speed}" r="4" fill="var(--gold)" stroke="var(--ink)"/>
    <text x="14" y="14">20 cm/s</text><text x="284" y="14" text-anchor="end">Current</text>
    ${[0, 15, 30, 45].map((a) => `<text x="${14 + 6 * a}" y="101" text-anchor="middle">${a}°</text>`).join('')}
  </svg>
  <figcaption>At 15° tilt, request <strong>${speed.toFixed(1)} cm/s</strong>. Current always requests 20 cm/s.</figcaption>`
}

function showPair(host, pair) {
  const outcomes = [pair.base, pair.candidate].map((r) => describe(r.rows))
  const title = ({ fall, completed, x }) =>
    fall !== null
      ? 'Fell at ' + seconds(fall)
      : completed
        ? 'Finished'
        : x < 0.45
          ? 'Short'
          : 'Off course'
  const { scenario } = pair.base
  host.innerHTML = `<h3 tabindex="-1">${names[scenario]} · ${seconds(developmentTick)}</h3>
    <table aria-label="Six second results"><thead><tr><th>At 6 s</th><th>Current</th><th>Yours</th></tr></thead>
    <tbody>${[
      ['Outcome', title],
      ['Forward', (o) => centimetres(o.x, 0.45) + ' cm'],
      ['Off center', (o) => centimetres(Math.abs(o.lateral)) + ' cm']
    ]
      .map(
        ([label, value]) =>
          `<tr><th scope="row">${label}</th>${outcomes.map((o) => `<td>${value(o)}</td>`).join('')}</tr>`
      )
      .join('')}</tbody></table>
    <p>Finish at least 45 cm forward and less than 20 cm off center without a sustained fall. Standing still misses the goal.</p>
    <div class="track dual">
      <div class="ruler"><select aria-label="Compare controllers by">
        <option value="speed">Requested speed</option><option value="tilt">Trunk tilt</option></select>
        <span data-time></span></div>
      <div class="chart"><svg aria-hidden="true"></svg>
        <input class="scrubber" aria-label="Controller comparison time" type="range" min="0" max="300" value="${developmentTick}">
      </div>
      <div class="lab-values"><span>Current <b></b></span><span>Yours <b></b></span></div>
    </div>
    <p>One development pair. Both controllers started from reset and may diverge before the disturbance. The final request at 5.98 s is held until 6 s. This result cannot qualify a controller for release.</p>`
  const field = host.querySelector('select')
  const range = host.querySelector('input')
  alignRange(range)
  function draw() {
    const data = plotData({ original: pair.base, pair }, field.value, false)
    const move = plotCursor(
      host.querySelector('svg'),
      data,
      host.querySelector('.chart').clientWidth || 490
    )
    range.oninput = () => {
      const tick = Number(range.value)
      const values = readings(data, tick)
      host.querySelector('[data-time]').textContent = seconds(tick)
      host.querySelectorAll('b').forEach((b, i) => (b.textContent = values[i]))
      range.setAttribute(
        'aria-valuetext',
        seconds(tick) + ' · Current ' + values[0] + ' · Yours ' + values[1]
      )
      move(tick)
    }
    range.oninput()
  }
  field.onchange = draw
  draw()
  host.querySelector('h3').focus()
  return typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
}

export function openControllerLab(dialog, { simulate, recorded, back }) {
  const article = dialog.querySelector('article')
  article.innerHTML = `<section class="controller-lab">
    <button id="labBack">← Policy studies</button>
    <small>Development · Manual speed control</small>
    <h2>When should Microduck slow down?</h2>
    <p>Start with the hand-written rule. Adjust how strongly a lean or a quick turn reduces the speed request. VelStand still controls all 14 motors.</p>
    <div class="lab-design">
      <div>${sliders
        .map(
          (label, i) => `<label for="gain${i}">${label} <span></span></label>
        <input id="gain${i}" type="range" min="${protocol.bounds[i][0]}" max="${protocol.bounds[i][1]}" step="${i === 1 ? 0.1 : 0.01}" value="${rule[i]}">`
        )
        .join('')}</div>
      <div><small>Preview · Rotation at 1 rad/s</small><figure></figure></div>
    </div>
    <details><summary>How the request is calculated</summary>
      <p>Every 20 ms, start with the multiplier. Subtract tilt sensitivity × tilt in radians and rotation sensitivity × angular speed in rad/s. Limit the result to 0–1, then multiply by 20 cm/s.</p>
      <p>The preview varies tilt at a fixed rotation rate. During simulation, only the observed gravity and gyroscope readings enter the rule. No training or saved policy changes occur.</p>
    </details>
    <div class="lab-actions"><select id="labCase" aria-label="Development disturbance">
      ${Object.entries(conditions)
        .map(([s, label]) => `<option value="${s}">${label}</option>`)
        .join('')}</select>
      <button id="labReset">Reset rule</button>
      ${recorded ? '' : '<button id="labRun">Run both walks →</button>'}
    </div>
    <p>${recorded ? 'Recorded mode shows the formula preview only. Open the live lab with <code>python3 -B backend/serve.py --open</code> to run both walks.' : 'Both walks last 6 s. Disturbance begins at ' + seconds(developmentTick) + ', a development timing outside the locked studies.'}</p>
    <strong role="status"></strong><section id="labResults"></section>
    <button id="labSave">Save settings</button>
  </section>`
  const root = article.querySelector('.controller-lab')
  const get = (selector) => root.querySelector(selector)
  const fields = [...root.querySelectorAll('input')]
  const active = () => dialog.open && article.contains(root)
  const settings = () =>
    controllerConfig(
      get('#labCase').value,
      fields.map((f) => Number(f.value))
    )
  const status = get('[role=status]')
  const results = get('#labResults')
  const button = get('#labSave')
  let pair, observer
  function update() {
    observer?.disconnect()
    results.replaceChildren()
    status.textContent = ''
    pair = null
    button.textContent = 'Save settings'
    fields.forEach(
      (f, i) => (get('label[for="gain' + i + '"] span').textContent = Number(f.value).toFixed(2))
    )
    preview(get('figure'), settings().options.weights)
  }
  function disconnect() {
    observer?.disconnect()
    dialog.removeEventListener('close', disconnect)
  }
  dialog.addEventListener('close', disconnect)
  get('#labBack').onclick = () => {
    disconnect()
    back()
  }
  fields.forEach((f) => (f.oninput = update))
  get('#labCase').onchange = update
  get('#labReset').onclick = () => {
    fields.forEach((f, i) => (f.value = rule[i]))
    update()
  }
  button.onclick = () =>
    save({
      version: 1,
      kind: 'manual-development',
      hz: HZ,
      durationSeconds: 6,
      ...settings(),
      runs: pair
        ? [pair.base, pair.candidate].map((r) => {
            const { x, lateral, completed, fall } = describe(r.rows)
            return {
              role: r === pair.base ? 'base' : 'manual',
              identity: r.identity,
              traceHash: r.traceHash,
              forwardM: x,
              lateralM: lateral,
              completed,
              fallTick: fall,
              requestedMps: r.rows.slice(0, -1).map((row) => row.obs[48]),
              tiltRad: r.rows.map((row) => row.tilt)
            }
          })
        : []
    })
  if (!recorded)
    get('#labRun').onclick = async () => {
      const config = settings()
      update()
      const controls = root.querySelectorAll('button, input, select')
      controls.forEach((c) => (c.disabled = true))
      try {
        const next = await controllerPair(
          config,
          simulate,
          active,
          (text) => (status.textContent = text)
        )
        if (!active() || !next || JSON.stringify(config) !== JSON.stringify(settings())) return
        observer = showPair(results, next)
        observer?.observe(results.querySelector('.chart'))
        pair = next
        status.textContent = ''
        button.textContent = 'Save settings and results'
      } catch {
        results.replaceChildren()
        status.textContent = 'The pair could not be verified. Retry when the simulator is ready.'
      } finally {
        controls.forEach((c) => (c.disabled = false))
      }
    }
  update()
  dialog.scrollTop = 0
  get('#labBack').focus({ preventScroll: true })
}
