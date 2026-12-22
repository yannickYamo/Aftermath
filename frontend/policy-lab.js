import { savedFleet } from './policy-lab-fleet.js'
import { featuredWalk, offerSlick, replaySlick, slickModel } from './slick-example.js'
import { preview, suggestion } from './policy-lab-coach.js'
import { mountCinema } from './rule-cinema.js'
import { ruleMissions, savedMissions } from './policy-lab-missions.js'
import { personalWalk, testWalk, walkSetup, walkPair } from './policy-lab-walk.js'
import { describe, distance } from './evidence.js'
import { benchmark, sampleEvery } from './policy-lab-benchmark.js'
import { exportSupervisor, identify, modelBytes } from './policy-lab-model.js'
import { HZ } from './contract.js'
import rule from '../reports/policy-lab-rule.json' with { type: 'json' }
import cautious from '../reports/policy-lab-cautious.json' with { type: 'json' }

const cases = {
  clean: 'Clean walk',
  push: '3 N push',
  delay: '40 ms lag',
  slip: '0.25 grip',
  combined: 'Push + grip + lag'
}
const label = (row) => (row.fall !== null ? 'Fell' : row.completed ? 'Finished' : 'Missed')
const seconds = (i) => (i / HZ).toFixed(2) + ' s'
const sign = (n) => (n > 0 ? '+' + n : n)
const roles = ['base', 'candidate']

export function paths(host, result, onsetTick) {
  const { base, candidate, firstRequest, firstMotion } = result
  // Same spatial scale on both axes. The target marks a positional goal only.
  const points = [...base.samples, ...candidate.samples]
  const left = Math.min(0, ...points.map(([x]) => x)) - 40
  const right = Math.max(700, ...points.map(([x]) => x)) + 40
  const extent = Math.max(200, ...points.map(([, y]) => Math.abs(y))) + 40
  const trail = (role) => result[role].samples.map(([x, y]) => x + ',' + -y).join(' ')
  const last = base.samples.length - 1
  const personal = !!result.speeds
  const baseline = personal ? 'Your walk' : 'Current'
  const request =
    firstRequest === null
      ? 'Identical requests.'
      : 'First speed difference at ' + seconds(firstRequest) + '.'
  const motion =
    firstMotion === null
      ? 'Identical motion.'
      : 'First pose or velocity difference at ' + seconds(firstMotion) + '.'
  host.innerHTML = `
    <div class="policyAxis">Top view · Forward →</div>
    <div class="policyLegend"><span>${baseline}</span><span>Speed rule</span></div>
    <svg viewBox="${left} ${-extent} ${right - left} ${2 * extent}" aria-hidden="true">
      <defs><pattern id="policyGrid" width="100" height="100" patternUnits="userSpaceOnUse">
        <path d="M0 100V0H100" stroke="var(--line)" stroke-width="2" fill="none"/></pattern></defs>
      <rect x="${left}" y="${-extent}" width="${right - left}" height="${2 * extent}" fill="url(#policyGrid)"/>
      <rect x="450" y="-200" width="${right - 450}" height="400" fill="var(--teal)" opacity=".09"/>
      <path d="M${right} -200H450V200H${right}" stroke="var(--teal)" fill="none" stroke-width="2"/>
      <text x="474" y="-142" font-size="34" fill="var(--teal)">Goal</text>
      <polyline points="${trail('base')}" stroke="var(--teal)" stroke-dasharray="14 7" fill="none" stroke-width="6"/>
      <polyline points="${trail('candidate')}" stroke="var(--gold)" fill="none" stroke-width="4"/>
      <circle r="18" stroke-width="5" stroke="var(--teal)" fill="none"/>
      <circle r="10" fill="var(--gold)"/>
    </svg>
    <label>Move through both walks <output></output>
      <input type="range" min="0" max="${last}" value="${last}" step="1" aria-label="Policy comparison time">
    </label>
    <div class="policyReadings">${roles
      .map(
        (role) => `<div><b>${role === 'base' ? baseline : 'Speed rule'}</b>
      <span></span></div>`
      )
      .join('')}</div>
    <p>${request} ${motion} ${result.scenario === 'clean' ? 'No disturbance.' : 'Disturbance at ' + seconds(onsetTick) + '.'}</p>`
  const input = host.querySelector('input')
  const markers = host.querySelectorAll('circle')
  const readings = host.querySelectorAll('.policyReadings span')
  input.oninput = () => {
    const index = Number(input.value)
    const time = seconds(index * sampleEvery)
    host.querySelector('output').textContent = time
    const values = roles.map((role, i) => {
      const [x, y] = result[role].samples[index]
      markers[i].setAttribute('cx', x)
      markers[i].setAttribute('cy', -y)
      const speed = personal
        ? ((i ? result.speeds[index] : 0.2) * 100).toFixed(1) + ' cm/s requested · '
        : ''
      return (readings[i].textContent = speed + x + ' mm forward · Y ' + sign(y) + ' mm')
    })
    input.setAttribute(
      'aria-valuetext',
      time + ' · ' + baseline + ' ' + values[0] + ' · Speed rule ' + values[1]
    )
  }
  input.oninput()
}

// Describe the task limits at the full-precision endpoint. A plotted
// position is rounded to a millimeter and can hide a narrow miss.
export function finish(side, useCm = false) {
  const forward = side.x - 0.45
  const lateral = 0.2 - Math.abs(side.lateral)
  const gap = (value) =>
    useCm && Math.abs(value) >= 0.001
      ? distance(Math.abs(value))
      : Math.abs(value) < 0.000005 && value !== 0
        ? 'under 0.01 mm'
        : (1000 * Math.abs(value)).toFixed(2) + ' mm'
  if (side.fall !== null) return 'fell at ' + seconds(side.fall)
  if (forward < 0) return 'ended ' + gap(forward) + ' short'
  if (lateral < 0) return 'ended ' + gap(lateral) + ' outside the lane'
  if (lateral === 0) return 'ended on the excluded lane boundary'
  if (forward === 0) return 'reached the line exactly'
  return forward <= lateral
    ? 'finished ' + gap(forward) + ' past the goal line'
    : 'finished ' + gap(lateral) + ' inside the lane'
}

function takeaway({ outcome, results }) {
  const wins = results.filter((r) => r.change === 'gain').map((r) => cases[r.scenario])
  if (outcome.lost.length || outcome.addedFalls.length)
    return 'Investigate a regression. The rule lost a finish or introduced a fall.'
  if (wins.length) return 'Extra finishes with the rule · ' + wins.join(', ')
  return outcome.status === 'No motion change'
    ? 'Both walks followed the same motion in each test.'
    : 'The rule changed the motion but left the finish results unchanged.'
}

function present(root, report, source, download, selection) {
  const { outcome, model, results, onsetTick } = report.evidence
  const timing = report.velstandInferenceMs
  root.innerHTML = `<small>${source} · One start per condition</small>
    <h3>Speed rule finished ${outcome.candidate} of ${results.length} · Current finished ${outcome.base}</h3>
    <p>${takeaway(report.evidence)}</p>
    <div class="policyResults">
      <div>
        <div class="policyRow"><span>Condition</span><span>Current</span><span>Speed rule</span></div>
        ${results
          .map(
            (r) => `<button class="policyRow" data-policy-case="${r.scenario}">
          <span>${cases[r.scenario]}</span><span>${label(r.base)}</span><span>${label(r.candidate)}</span>
        </button>`
          )
          .join('')}
        <h4></h4>
        <p class="policyMargin" aria-live="polite"></p>
        <p class="policyTiming"></p>
        <p class="policyGoal">Goal at 6 s · At least 450 mm forward, under 200 mm off center and no fall.</p>
      </div>
      <figure id="policyChart"></figure>
    </div>
    <details><summary>Measurements and model identity</summary>
      <p>${2 * results.length} repeats matched. Each controller starts from reset. Both paths sample trunk position every 100 ms, rounded to 1 mm. The finish uses the unrounded position.</p>
      ${
        timing
          ? `<p>Frozen VelStand inference p95 · Current ${timing.base.p95.toFixed(3)} ms · Speed rule ${timing.candidate.p95.toFixed(3)} ms.
      ${timing.base.n} calls per side including repeats. Excludes the speed rule, physics and rendering. Timing varies by machine.</p>`
          : ''
      }
      <p>SHA-256 · ${model.sha256}</p>
      <p>At ${seconds(onsetTick)} the selected condition starts. A push lasts 100 ms. The combined test uses a 2 N push, friction 0.50 and 20 ms lag. Clean has no disturbance. Each walk lasts six seconds.</p>
    </details>
    <button id="policyReport">Download evidence · JSON ↓</button>`
  const buttons = [...root.querySelectorAll('[data-policy-case]')]
  function select(r) {
    selection.scenario = r.scenario
    buttons.forEach((b) =>
      b.setAttribute('aria-pressed', String(r.scenario === b.dataset.policyCase))
    )
    const { candidate } = r
    root.querySelector('h4').textContent =
      cases[r.scenario] +
      ' · ' +
      { same: 'Same outcome', gain: 'New finish', loss: 'Lost finish' }[r.change]
    root.querySelector('.policyMargin').textContent =
      'Current ' + finish(r.base) + '. The rule ' + finish(candidate) + '.'
    root.querySelector('.policyTiming').textContent =
      r.scenario !== 'clean' && r.firstMotion !== null && r.firstMotion < onsetTick
        ? 'Motion changed before the disturbance. This test cannot show recovery.'
        : ''
    paths(root.querySelector('figure'), r, onsetTick)
  }
  buttons.forEach((b, i) => {
    b.onclick = () => select(results[i])
  })
  select(
    results.find((r) => r.change === 'loss' || outcome.addedFalls.includes(r.scenario)) ??
      results.find((r) => r.scenario === selection.scenario) ??
      results.find((r) => r.scenario === 'delay') ??
      results[0]
  )
  root.querySelector('#policyReport').onclick = () =>
    download(
      JSON.stringify(report) + '\n',
      'application/json',
      'json',
      '-policy-' + model.sha256.slice(0, 8)
    )
}

// Keep a verified result with this exact original object while navigating
// Engineering. A different walk never inherits another walk's evidence.
const recent = new WeakMap()
function verdict({ base, candidate, firstMotion }) {
  if (firstMotion === null) return 'The rule left the motion unchanged'
  if (base.fall !== null && candidate.fall !== null) {
    const delta = candidate.fall - base.fall
    if (!delta) return 'Both walks fell at the same time'
    return (
      'Both fell · ' +
      seconds(Math.abs(delta)) +
      (delta > 0 ? ' later' : ' earlier') +
      ' with the rule'
    )
  }
  if (candidate.fall !== null) return 'Microduck fell only with the rule'
  if (base.fall !== null)
    return candidate.completed
      ? 'The rule avoided the fall and finished'
      : 'The rule avoided the fall but missed the goal'
  if (base.completed === candidate.completed)
    return base.completed ? 'Both walks finished' : 'Both stayed upright but missed the goal'
  return candidate.completed ? 'Only the speed rule finished' : 'Only your original walk finished'
}
function presentWalk(root, report, download, ruleName) {
  const {
    base,
    candidate,
    firstRequest,
    firstMotor,
    firstMotion,
    firstSpeed,
    onsetTick,
    end,
    model
  } = report
  const early = onsetTick !== null && firstMotion !== null && firstMotion < onsetTick
  const explanation =
    firstRequest === null
      ? 'The rule never changed the requested speed.'
      : 'At ' +
        seconds(firstRequest) +
        ' the rule first asked for ' +
        (firstSpeed * 100).toFixed(2) +
        ' cm/s instead of 20.' +
        (firstMotor === null
          ? ' Motor targets stayed the same.'
          : ' The first different motor target reached the joints at ' + seconds(firstMotor) + '.')
  root.innerHTML = `<small>VERIFIED REPLAY · ${ruleName}</small>
    <h3 id="policyVerdict">${verdict(report)}</h3>
    <p class="policyReason">Your original walk ${finish(base, true)}. With the rule, Microduck ${finish(candidate, true)}.</p>
    <div class="policyResults">
      <div>
        <table class="walkScores">
          <thead><tr><th>At ${end / HZ} s</th><th>Your walk</th><th>Speed rule</th></tr></thead>
          <tbody>${[
            ['Outcome', label],
            ['Fall onset', (side) => (side.fall === null ? 'No fall' : seconds(side.fall))],
            ['Forward', (side) => distance(side.x)],
            ['Off center', (side) => distance(Math.abs(side.lateral))]
          ]
            .map(
              ([name, value]) =>
                `<tr><th scope="row">${name}</th><td>${value(base)}</td><td>${value(candidate)}</td></tr>`
            )
            .join('')}</tbody>
        </table>
        <p class="policyGoal">Finish upright without falling, at least 45 cm forward and less than 20 cm off center. Positions include motion after a fall.</p>
        <p>${explanation}</p>
        ${early ? '<p class="policyTiming">Motion changed before the disturbance. This compares two approaches to the same conditions. It cannot establish recovery from the disturbance.</p>' : ''}
      </div>
      <figure id="policyChart"></figure>
    </div>
    <details><summary>How we checked this walk</summary>
      <p>One start, four simulations including your original. Its unchanged repeat matched exactly. The speed rule also matched its own repeat. Both paths sample position every 100 ms. We use unrounded positions for the result.</p>
      <p>Walk · ${base.hash}<br>Rule · ${model.sha256}</p>
    </details>
    <button id="policyReport">Save this comparison · JSON ↓</button>`
  paths(root.querySelector('figure'), report, onsetTick)
  root.querySelector('#policyReport').onclick = () =>
    download(
      JSON.stringify(report) + '\n',
      'application/json',
      'json',
      '-walk-' + base.hash.slice(0, 8)
    )
}

// Store a checked development result with the walk that initiated it.
// This keeps imported rules usable across navigation without silently
// substituting a previous experiment when the rule or the walk changes.
const missionResults = new WeakMap()
function renderMissions(host, result, walk, ruleName, download, navigate, fleet) {
  const { report, recorded, summary } = result
  const { current, rule, gained, lost, addedFalls } = summary
  const changes = [
    [gained, 'Gained'],
    [lost, 'Lost'],
    [addedFalls, 'New falls']
  ]
    .filter(([items]) => items.length)
    .map(([items, label]) => label + ' · ' + items.map((key) => cases[key]).join(', '))
    .join('. ')
  // A regression on the originating walk remains important even if the
  // five development missions had no losses. Never pool the two results.
  const personalLoss =
    (walk.base.completed && !walk.candidate.completed) ||
    (walk.base.fall === null && walk.candidate.fall !== null)
  const explanation =
    lost.length || addedFalls.length
      ? 'Investigate the regression before testing further.'
      : personalLoss
        ? 'The rule still failed your walk. Keep that case for the next test.'
        : gained.length
          ? 'Try more start times before drawing a conclusion.'
          : 'The same walks finished with and without the rule.'
  host.innerHTML = `
    <small>${recorded ? 'Recorded' : 'Live'} · ${ruleName} · Development only</small>
    <h4 id="ruleMissionVerdict" tabindex="-1">Speed rule finished ${rule} of 5 · Current finished ${current}</h4>
    <p><strong>${gained.length} gained · ${lost.length} lost · ${addedFalls.length} new falls</strong>${changes ? ' · ' + changes + '.' : ''} ${explanation}</p>
    <details>
      <summary>See the five matched missions</summary>
      <p>Same speed rule as your walk. Both controllers ran each six-second mission twice. One start per condition. Each repeat matched.</p>
      <table class="walkScores">
        <thead><tr><th>Condition</th><th>Current</th><th>Speed rule</th></tr></thead>
        <tbody>${report.evidence.results.map((row) => `<tr><th scope="row">${cases[row.scenario]}</th><td>${label(row.base)}</td><td>${label(row.candidate)}</td></tr>`).join('')}</tbody>
      </table>
      <button id="ruleMissionReport">Save these five missions · JSON ↓</button>
    </details>
    <div class="rolloutLink"></div>
    <button id="ruleRollout">Separate study · Review the learned Update →</button>`
  fleet(host.querySelector('.rolloutLink'), report, walk)
  host.querySelector('#ruleMissionReport').onclick = () =>
    download(
      JSON.stringify(report) + '\n',
      'application/json',
      'json',
      '-five-missions-' + walk.model.sha256.slice(0, 8)
    )
  host.querySelector('#ruleRollout').onclick = () => navigate('fleet', undefined, true)
}
export function renderPolicy(
  host,
  {
    current,
    simulate,
    download,
    measure,
    developmentScenario,
    navigate,
    returningRule,
    adjust,
    archive,
    cinema
  }
) {
  let closeView
  function clearResult() {
    closeView?.()
    closeView = null
    output.replaceChildren()
  }
  const personal = personalWalk(current)
  const original = current.original
  const example = personal && offerSlick(original, !!simulate)
  const setup = personal && walkSetup(original)
  let own = personal && (!returningRule || !!returningRule.walk)
  const before = personal && describe(original.rows)
  const saved = personal && recent.get(original)
  host.innerHTML = `<section id="policyBench">
    ${
      personal
        ? `<div id="policySources" class="policyPick" role="group" aria-label="Walk to test">
      <button id="policyMine">Your walk · ${setup.duration} s</button>
      <button id="policyExamples">Separate examples</button>
    </div>
    <div id="policySetup">
      <h2>${setup.title}</h2>
      <ul>${setup.settings.map((text) => '<li>' + text + '</li>').join('')}</ul>
      <p><strong>Original · ${before.fall !== null ? 'Fell at ' + seconds(before.fall) : before.completed ? 'Finished' : 'Missed the goal'}</strong> · ${distance(before.x)} forward · ${distance(Math.abs(before.lateral))} off center</p>
    </div>`
        : ''
    }
    <div id="policyExampleTitle"><small>SEPARATE STUDY · 6 S EACH</small><h2>Can slowing down save a walk?</h2></div>
    ${
      example
        ? `<div id="slickLesson" class="policyPick"><button id="trySlickRule">${simulate ? 'Test' : 'Replay'} the rule that finished →</button>
      <span>Low tilt gain · ${simulate ? 'It finished our reference walk. Can it finish yours?' : 'Selected on this exact walk. Will it work elsewhere?'}</span></div>`
        : ''
    }
    <p id="policyQuestion"></p>
    <div class="policyControls">
    <div class="policyPick" role="group" aria-label="Example speed rules">
      <button id="policyCautious">Early slowdown</button><button id="policyRule">Gentler slowdown</button>
    </div>
    <div class="policyPick">
      ${
        simulate
          ? `<select id="policyCase" aria-label="Test condition">
        <option value="all">All five examples</option>
        ${Object.entries(cases)
          .map(([s, name]) => `<option value="${s}">${name}</option>`)
          .join('')}
      </select>
      <button id="policyRun" class="primary">Run checks →</button>`
          : ''
      }
    </div></div>
    ${
      simulate
        ? `<details id="ruleEditor"><summary>Adjust how quickly Microduck slows down</summary>
      <p id="rulePrompt">Higher tilt or turn gains mean more braking. Higher bias keeps the full 20 cm/s request longer.</p>
      <div class="policyPick"><label>Bias<input type="number" id="ruleBias" min="1" max="1.35" step="any" required></label>
      <label>Tilt gain<input type="number" id="ruleTilt" min="0" max="4" step="any" required></label>
      <label>Turn gain<input type="number" id="ruleGyro" min="0" max="0.12" step="any" required></label>
      <button id="applyRule">Apply settings</button><button id="discardRule" hidden>Discard changes</button></div>
      <div id="rulePreview" aria-live="polite"></div>
      <p class="policyGoal">Bias 1–1.35 · Tilt 0–4 · Turn 0–0.12. Zero gains keep the original pace. Apply to replace the current result.</p>
    </details>`
        : ''
    }
    <p class="policyScope"></p>
    <p id="policyStatus" role="status" tabindex="-1"></p>
    <div id="policyEvidence"></div>
    <details><summary>Bring your own speed rule · Load or save ONNX</summary>
      <div class="policyPick">
        <button id="policyImport">Load ONNX ↑</button>
        <input id="policyFile" type="file" accept=".onnx" hidden>
        <button id="policySample">Save ONNX ↓</button>
      </div>
      <p id="policyIdentity"></p>
      ${simulate ? '' : '<p>Recorded edition. Check a model file here, then simulate it in the live lab or local SDK.</p>'}
      <p>IMU v1 uses a fixed ONNX Gemm graph. Only the three bounded coefficients may change. The simulator validates the bytes and uses its own speed equation. No other model code runs.</p>
      <p>Subtract tilt gain × observed tilt (rad) and gyro gain × angular speed (rad/s) from bias. Clip to 0–1 and multiply by 20 cm/s. A larger gain slows the duck sooner.</p>
      <pre>npm run policy -- sample mine.onnx 1 4 0.12
npm run --silent policy -- run mine.onnx &gt; smoke.json
npm run policy -- replay mine.onnx smoke.json delay</pre>
      <p>See docs/policy-lab.md in the checkout for the contract, SDK and repeat checks.</p>
    </details>
  </section>`
  const $ = (s) => host.querySelector(s)
  const root = $('#policyBench')
  const file = $('#policyFile')
  const status = $('#policyStatus')
  const output = $('#policyEvidence')
  let bytes
  const selection = { scenario: developmentScenario }
  let selectedModel, builtIn
  const ruleName = () =>
    selectedModel.sha256 === slickModel.sha256
      ? 'Low tilt gain'
      : builtIn === cautious
        ? 'Early slowdown'
        : builtIn === rule
          ? 'Gentler slowdown'
          : 'Your rule'
  function fleet(host, examples, walk = null) {
    const ready = !!savedFleet(selectedModel)
    const proposal = {
      name: ruleName(),
      model: selectedModel,
      bytes,
      walk,
      examples,
      source: walk ?? selectedModel
    }
    host.innerHTML = `<button id="testRuleFleet">Test this rule on the development fleet →</button>
      <span>${ready ? '80 recorded missions' : 'Start with 4 of 80 missions · 16 live simulations'} · Same rule, different starts.</span>`
    host.querySelector('button').onclick = () => navigate('fleet', undefined, { rule: proposal })
  }
  function showExamples(report, source) {
    present(output, report, source, download, selection)
    if (report.evidence.selection !== 'all') return
    const link = document.createElement('div')
    link.className = 'rolloutLink'
    output.querySelector('.policyResults').before(link)
    fleet(link, report)
  }
  function showWalk(walk) {
    const name = ruleName()
    presentWalk(output, walk, download, name)
    if (example && walk.model.sha256 === slickModel.sha256) {
      $('#slickLesson').hidden = true
      $('.policyReason').textContent += featuredWalk(original)
        ? ' We selected this setting on this walk.'
        : ' We selected this setting on a separate reference run.'
    }
    const panel = document.createElement('section')
    panel.className = 'ruleMissions'
    panel.setAttribute('aria-label', 'Test the same rule on other missions')
    const actions = document.createElement('div')
    actions.className = 'ruleCoach'
    $('.policyReason').after(actions, panel)
    const pair = walkPair(walk)
    if (cinema && pair) {
      const theater = document.createElement('div')
      theater.className = 'ruleCinemaOutside'
      actions.append(theater)
      closeView = mountCinema(theater, {
        row: walk,
        model: walk.model,
        measure,
        cinema,
        replay: async () => pair
      })
    }
    if (!walk.candidate.completed && simulate) {
      const trial =
        example && builtIn === cautious
          ? {
              gains: slickModel.gains,
              question: 'One tilt setting finished in our sweep. Try it on the same floor.',
              label: 'Tilt gain 4 → 0.25'
            }
          : suggestion(walk.model.gains, walk.candidate)
      const experiment = document.createElement('div')
      experiment.className = 'policyPick'
      experiment.innerHTML =
        '<span>' +
        trial.question +
        '</span><button id="ruleRetry">Test ' +
        trial.label +
        '</button>'
      experiment.querySelector('button').onclick = async () => {
        if ($('#policyRun').disabled) return
        fields.forEach((field, i) => {
          field.value = String(trial.gains[i])
        })
        if (await apply()) await runCheck(true)
      }
      actions.append(experiment)
    }
    const render = (result) => renderMissions(panel, result, walk, name, download, navigate, fleet)
    const previous = missionResults.get(walk)
    if (previous) return render(previous)
    const saved = savedMissions(walk.model)
    panel.innerHTML = `<button id="ruleMissions">${saved ? 'See this rule on 5 more missions' : 'Run this rule on 5 more missions'} →</button>
      <span role="status">${saved ? 'Recorded pairs' : '20 fresh simulations'} · Five development conditions, separate from your walk.</span>`
    const action = panel.querySelector('button')
    const feedback = panel.querySelector('span')
    action.onclick = async () => {
      if (action.disabled) return
      action.disabled = true
      busy(true)
      const dialog = root.closest('dialog')
      let cancelled = false
      const cancel = () => {
        cancelled = true
      }
      const active = () => !cancelled && panel.isConnected && (!dialog || dialog.open)
      dialog?.addEventListener('close', cancel, { once: true })
      try {
        const result = await measure('policy.missions', () =>
          ruleMissions(bytes, walk.model, simulate, {
            active,
            progress: ({ scenario, current, total }) => {
              feedback.textContent = current + ' / ' + total + ' · ' + cases[scenario] + '…'
            }
          })
        )
        if (!active()) return
        missionResults.set(walk, result)
        render(result)
        panel.querySelector('h4').focus()
      } catch (error) {
        if (active()) feedback.textContent = 'Results withheld. ' + error.message
      } finally {
        dialog?.removeEventListener('close', cancel)
        action.disabled = false
        busy(false)
      }
    }
  }
  function showSource() {
    if (personal) {
      $('#policyMine').setAttribute('aria-pressed', String(own))
      $('#policyExamples').setAttribute('aria-pressed', String(!own))
      $('#policySetup').hidden = !own
      if (!simulate) $('.policyControls').hidden = own
    }
    if (example) {
      $('#slickLesson').hidden = !own
      $('#trySlickRule').setAttribute(
        'aria-pressed',
        String(selectedModel.sha256 === slickModel.sha256)
      )
    }
    $('#policyExampleTitle').hidden = own
    $('#policyQuestion').textContent = own
      ? 'Would slowing down help? Keep the original conditions and timing. The rule can reduce the usual 20 cm/s request from the start.'
      : 'Current asks for 20 cm/s. The rule can slow Microduck when it tilts or turns. VelStand still drives all 14 motors.'
    if (simulate) {
      $('#policyCase').hidden = own
      $('#policyRun').textContent = own
        ? builtIn === savedMissions(slickModel)
          ? 'Retest low tilt gain →'
          : 'Test rule on this walk →'
        : 'Run example checks →'
    }
    $('.policyScope').textContent = own
      ? simulate
        ? 'VelStand drives all 14 motors. Check one walk, then test the same rule at 20 different start times.'
        : example
          ? 'Recorded experiment. The rule changes speed from the start. Both controllers ran twice.'
          : 'This recording shows your original walk. Testing another controller on it requires the live simulator. Separate examples use different walks.'
      : developmentScenario
        ? 'From Black box · ' +
          cases[developmentScenario] +
          ' on a separate development walk at 1.56 s. Try this rule on a separate development fleet after checking all five examples.'
        : 'These five examples use fixed settings and a separate start time. They are separate from your walk and the published Update.'
    clearResult()
    status.textContent = ''
    if (own) {
      const previous = recent.get(original)
      if (previous?.model.sha256 === selectedModel.sha256) showWalk(previous)
      else if (!builtIn && simulate)
        status.textContent = 'Rule loaded. Test it on your original walk.'
    } else if (simulate && $('#policyCase').value !== 'all') {
      // A five-case recording cannot answer a pending one-case request.
      status.textContent = 'Run example checks to measure this selection.'
    } else if (builtIn) showExamples(builtIn, 'Recorded examples')
    else
      status.textContent = simulate
        ? 'Rule loaded. Run example checks to test it.'
        : 'Compatible IMU v1 file. Run this rule in the live lab or local SDK.'
  }
  if (personal) {
    $('#policyMine').onclick = () => {
      if (!own) {
        own = true
        showSource()
      }
    }
    $('#policyExamples').onclick = () => {
      if (own) {
        own = false
        showSource()
      }
    }
  }
  if (simulate) $('#policyCase').onchange = showSource
  function busy(value) {
    for (const el of root.querySelectorAll(
      '.policyPick :is(button, input, select), #ruleMissions, #testRuleFleet'
    ))
      el.disabled = value
    if (!value && simulate) syncDraft()
  }
  const fields = ['#ruleBias', '#ruleTilt', '#ruleGyro'].map($)
  const gainsOfEditor = () =>
    fields.map((field) => (field.value.trim() === '' ? NaN : Number(field.value)))
  // Never let a visible draft send the previously installed model to
  // the fleet, download it as the draft or show stale results underneath.
  let dirty = false
  function syncDraft() {
    const changed = gainsOfEditor().some((v, i) => v !== selectedModel.gains[i])
    if (dirty && !changed) {
      status.textContent = ''
      // Reattach the theater when typing back the initial values after a draft.
      if (own && output.hidden && recent.get(original)?.model.sha256 === selectedModel.sha256)
        showSource()
    }
    if (changed && !dirty) {
      closeView?.()
      status.textContent = 'Draft · Apply these settings or discard the changes before testing.'
    }
    dirty = changed
    output.hidden = changed
    $('#discardRule').hidden = !changed
    for (const el of root.querySelectorAll(
      '.policyPick :is(button,select), #testRuleFleet, #ruleMissions'
    )) {
      if (!el.closest('#ruleEditor')) el.disabled = changed
    }
  }
  function refreshPreview() {
    syncDraft()
    const gains = gainsOfEditor()
    const view = $('#rulePreview')
    try {
      exportSupervisor(gains)
    } catch {
      view.textContent = 'Enter all three values within the limits below.'
      return
    }
    // The same three illustrative IMU readings make saturation visible.
    // No simulation outcome is extrapolated from this static response.
    view.innerHTML =
      '<small>Requested speed · Example sensor readings</small>' +
      [
        [0, 0, 'Level'],
        [5, 1, '5° tilt + 1 rad/s'],
        [10, 2, '10° tilt + 2 rad/s']
      ]
        .map(([degrees, rate, title]) => {
          const value = preview(gains, degrees, rate)
          return (
            '<div><span>' +
            title +
            '</span><i><i style="width:' +
            5 * Number(value) +
            '%"></i></i><b>' +
            value +
            ' cm/s</b></div>'
          )
        })
        .join('')
  }
  if (simulate) {
    for (const field of fields) field.oninput = refreshPreview
    $('#applyRule').onclick = apply
    $('#discardRule').onclick = () => {
      install(bytes, selectedModel, builtIn)
      $('#ruleEditor').open = false
      $('#policyRun').focus()
    }
  }
  async function apply() {
    if ($('#applyRule').disabled) return
    // Autofill can commit a value without an input event. Enter draft
    // mode first so its hint never replaces a validation error.
    syncDraft()
    busy(true)
    try {
      const gains = gainsOfEditor()
      const data = exportSupervisor(gains)
      const model = await identify(data)
      if (!root.isConnected) return
      install(data, model, savedMissions(model))
      $('#ruleEditor').open = false
      status.textContent =
        'Settings applied. ' + (own ? 'Test the rule on your walk.' : 'Run the example checks.')
      return true
    } catch (error) {
      status.textContent = 'Settings unchanged. ' + error.message
    } finally {
      busy(false)
      if (root.isConnected) status.focus()
    }
  }
  function install(data, model, report) {
    selectedModel = model
    if (simulate)
      fields.forEach((field, i) => {
        field.value = String(model.gains[i])
      })
    if (simulate) {
      $('#rulePrompt').textContent =
        'Higher tilt or turn gains mean more braking. Higher bias keeps the full 20 cm/s request longer.'
      refreshPreview()
    }
    bytes = data
    $('#policyCautious').setAttribute('aria-pressed', String(report === cautious))
    $('#policyRule').setAttribute('aria-pressed', String(report === rule))
    $('#policyIdentity').textContent =
      'Bias ' +
      model.gains[0] +
      ' · Tilt ' +
      model.gains[1] +
      ' · Gyro ' +
      model.gains[2] +
      ' · ' +
      model.sha256.slice(0, 12)
    builtIn = report
    showSource()
  }
  for (const [button, report] of [
    ['#policyCautious', cautious],
    ['#policyRule', rule]
  ]) {
    const { model } = report.evidence
    $(button).onclick = () => install(exportSupervisor(model.gains), model, report)
  }
  if (returningRule && !returningRule.walk) {
    const { model, bytes: data, examples } = returningRule
    install(data, model, savedMissions(model))
    if (!builtIn) showExamples(examples, 'Live simulation')
  } else if (saved)
    install(exportSupervisor(saved.model.gains), saved.model, savedMissions(saved.model))
  else $('#policyCautious').click()
  $('#policyImport').onclick = () => file.click()
  file.onchange = async () => {
    const selected = file.files?.[0]
    if (!selected) return
    busy(true)
    try {
      await measure('policy.import', async () => {
        if (selected.size !== modelBytes)
          throw Error('Choose a ' + modelBytes + '-byte IMU v1 graph from the SDK.')
        const data = new Uint8Array(await selected.arrayBuffer())
        install(data, await identify(data))
      })
    } catch (error) {
      status.textContent = 'File rejected. Current rule unchanged. ' + error.message
    } finally {
      // The file picker lives below the graph. Bring the outcome back into
      // view alongside the next action after both accepted and rejected files.
      if (root.isConnected) status.focus()
      file.value = ''
      busy(false)
    }
  }
  $('#policySample').onclick = () => download(bytes, 'application/octet-stream', 'onnx', '-imu-v1')
  if (example)
    $('#trySlickRule').onclick = async () => {
      if ($('#trySlickRule').disabled || !own) return
      install(exportSupervisor(slickModel.gains), slickModel, savedMissions(slickModel))
      await runCheck(true)
    }
  if (simulate && adjust) {
    fields.forEach((field, i) => {
      field.value = String(adjust.gains[i])
    })
    $('#rulePrompt').textContent =
      adjust.text + '. ' + adjust.question + ' Draft · ' + adjust.label + '.'
    refreshPreview()
    $('#ruleEditor').open = true
    fields[adjust.index].focus()
  }
  if (simulate) $('#policyRun').onclick = () => runCheck(false)
  async function runCheck(watch) {
    if ($('#policyRun')?.disabled) return
    const dialog = root.closest('dialog')
    let cancelled = false
    const cancel = () => {
      cancelled = true
    }
    dialog?.addEventListener('close', cancel, { once: true })
    const active = () => !cancelled && root.isConnected && (!dialog || dialog.open)
    busy(true)
    clearResult()
    try {
      if (own) {
        recent.delete(original)
        const steps = [
          'Checking the original walk',
          'Applying the speed rule',
          'Verifying the new walk'
        ]
        const options = {
          active,
          progress: (step) => {
            status.textContent = step + ' / 3 · ' + steps[step - 1] + '…'
          }
        }
        const report = await measure('policy.walk', () =>
          simulate
            ? testWalk(current, bytes, simulate, options)
            : replaySlick(current, archive, options)
        )
        if (active()) {
          recent.set(original, report)
          showWalk(report)
          status.textContent = ''
          const headline = $('#policyVerdict')
          headline.tabIndex = -1
          headline.focus()
          if (watch) await closeView?.open()
        }
        return
      }
      // Include repeat checks and validation in this outer span. The result's
      // network percentiles only time individual VelStand evaluations.
      const report = await measure('policy.benchmark', () =>
        benchmark(bytes, simulate, {
          selection: $('#policyCase').value,
          active,
          progress: ({ scenario, role, repeat, current, total }) => {
            status.textContent =
              current +
              ' / ' +
              total +
              ' · ' +
              cases[scenario] +
              ' · ' +
              (role === 'base' ? 'Current' : 'Speed rule') +
              (repeat ? ' repeat' : '')
          }
        })
      )
      if (active()) {
        status.textContent = 'Completed. ' + report.evidence.outcome.status + '.'
        showExamples(report, 'Live simulation')
      }
    } catch (error) {
      if (active()) {
        if (example && own) $('#slickLesson').hidden = false
        status.textContent = 'Results withheld. ' + error.message
      }
    } finally {
      dialog?.removeEventListener('close', cancel)
      busy(false)
    }
  }
  return () => closeView?.()
}
