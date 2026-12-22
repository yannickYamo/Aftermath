import { testFleet, savedFleet, regression } from './policy-lab-fleet.js'
import { paths, finish } from './policy-lab.js'
import { names, seconds } from './evidence.js'
import { ruleDecision } from './rule-decision.js'
import { mountCinema } from './rule-cinema.js'
import { diagnose } from './policy-lab-coach.js'
import { recording } from './archive.js'

const number = (i) => String(i + 1).padStart(2, '0')
const label = (row, i) => number(i) + ' · ' + names[row.scenario] + ' at ' + seconds(row.at)
const result = (row) =>
  row.candidate.fall !== null && row.base.fall === null
    ? 'New fall'
    : row.change === 'gain'
      ? 'Gained finish'
      : row.change === 'loss'
        ? 'Lost finish'
        : row.base.completed
          ? 'Both finished'
          : 'Both missed'
const headline = {
  hold: 'Keep Current',
  continue: 'Test more starts',
  'independent-test': 'Advance to independent testing',
  'no-gain': 'Keep Current · No extra finishes'
}
const explanation = {
  hold: 'One lost finish or new fall blocks this rule.',
  continue: 'No regressions so far. The remaining starts are untested.',
  'independent-test':
    'The rule preserved every finish and gained ground. Check it on new timings before a release.',
  'no-gain': 'No extra finishes at any of the tested start times.'
}

// Keep a single development result per verified source. Navigating back can
// resume a completed stage, but a fresh walk or model gets a different key.
const completed = new WeakMap()
export function renderRuleFleet(
  host,
  { simulate, measure, navigate, download, archive, cinema },
  proposal
) {
  const { name, model, source } = proposal
  const recorded = !!savedFleet(model)
  let closeView,
    report = completed.get(source),
    busy = false,
    cancelled = false
  host.innerHTML = `<section id="policyBench">
    <small>DEVELOPMENT FLEET · ${name} · ${recorded ? 'Saved pairs' : 'Live simulation'}</small>
    <div id="ruleScore"></div>
    <div class="policyPick">
      <button id="ruleExpand"></button><button id="ruleCancel" hidden>Stop test</button>
      <button id="rulePrint" hidden>Save decision · 1 page ↓</button>
      <button id="ruleSave" hidden>Save evidence · JSON ↓</button>
    </div>
    <p id="ruleProgress" role="status"></p>
    <div id="ruleReview"></div>
    <details id="ruleGate"><summary>What would earn an independent test?</summary>
      <div></div>
      <p>Keep every Current finish, gain at least one and add no falls across 80 missions. A regression on your walk or the five checks also blocks advancement. Independent testing would use fresh starts before any release.</p>
      <p>We screened 76 other settings here. 66 lost a finish. The other 10 gained none. This leaves open what a different controller might achieve.</p>
    </details>
    <details><summary>Test conditions and rule identity</summary>
      <p>Each start has a 3 N push, 40 ms sensor lag, friction 0.25 and a combined test with 2 N, 20 ms and 0.50 friction. Both controllers start from reset. Each six-second simulation runs twice and its trace must match.</p>
      <p>Finish at least 45 cm forward, under 20 cm off center without falling. The plot uses millimeter samples every 100 ms. The score uses the unrounded endpoint.</p>
      <p>These 20 start times are reserved for exploring rules. Repeated use can favor the tested timings. The published Update has a separate study.</p>
      <p>IMU v1 · Bias ${model.gains[0]} · Tilt ${model.gains[1]} · Gyro ${model.gains[2]}</p>
      <p id="policyIdentity">SHA-256 · ${model.sha256}</p>
    </details>
    <div class="policyPick"><button id="ruleReturn">← Back to Policy lab</button>
      <button id="ruleReference">See the published Update →</button></div>
  </section>`
  const $ = (s) => host.querySelector(s)
  const advance = $('#ruleExpand'),
    cancel = $('#ruleCancel'),
    save = $('#ruleSave'),
    print = $('#rulePrint'),
    status = $('#ruleProgress')
  const dialog = host.closest('dialog')
  const mounted = () => host.isConnected && (!dialog || dialog.open)
  const active = () => !cancelled && mounted()
  $('#ruleReturn').onclick = () => navigate('policy', undefined, { returningRule: proposal })
  $('#ruleReference').onclick = () => navigate('fleet', undefined, true)
  cancel.onclick = () => {
    cancelled = true
    cancel.disabled = true
    status.textContent = 'Stopping after this simulation…'
  }
  save.onclick = () =>
    download(
      JSON.stringify(report) + '\n',
      'application/json',
      'json',
      '-rule-fleet-' + model.sha256.slice(0, 8)
    )
  print.onclick = async () => {
    if (!report || print.disabled || busy) return
    const shown = report
    print.disabled = true
    try {
      const page = await measure('policy.decision', () => ruleDecision(shown))
      if (mounted() && report === shown && !busy)
        download(page, 'image/svg+xml', 'svg', '-rule-fleet-' + model.sha256.slice(0, 8))
    } catch {
      if (mounted() && !busy)
        status.textContent =
          'Could not verify this decision. Recheck the rule and mission evidence.'
    } finally {
      print.disabled = busy
    }
  }
  function show() {
    closeView?.()
    const {
      evidence: { results },
      decision: d
    } = report
    const personal = report.original
    const slice = d.byCondition.find((r) => r.scenario === personal?.scenario)
    const localGain = personal && !personal.base.completed && personal.candidate.completed
    const note = [
      d.personalLoss
        ? 'Your own walk regressed with this rule.'
        : localGain
          ? 'The rule saved your walk.' +
            (slice
              ? ' Here it finished ' +
                slice.rule +
                ' of ' +
                slice.n +
                ' ' +
                names[slice.scenario].toLowerCase() +
                ' missions.'
              : '')
          : '',
      d.exampleLoss ? 'The five examples also revealed a regression.' : ''
    ].join(' ')
    $('#ruleGate div').textContent =
      'This rule kept ' +
      (d.current - d.losses.length) +
      ' of ' +
      d.current +
      ' Current finishes, gained ' +
      d.gains.length +
      ' and added ' +
      d.falls.length +
      ' falls across ' +
      d.n +
      ' missions.'
    const focus = diagnose(results, model.gains)
    const hasPair = (row) =>
      archive && ['base', 'candidate'].every((role) => archive.runs?.['rule-' + row[role].hash])
    // Prefer a matched gain on the visitor's condition. For recorded
    // playback, prefer a gain with full poses over a path-only recording.
    const gains = d.gains.map((n) => n - 1)
    const preferred = report.original?.scenario ?? 'slip'
    const gain =
      gains.find((i) => results[i].scenario === preferred && hasPair(results[i])) ??
      gains.find((i) => hasPair(results[i])) ??
      gains.find((i) => results[i].scenario === preferred) ??
      gains[0]
    const canWatch = gain != null && cinema && (simulate || hasPair(results[gain]))
    const marks = (scenario) =>
      results
        .filter((r) => r.scenario === scenario)
        .map((r) => `<i aria-hidden="true" data-change="${regression(r) ? 'loss' : r.change}"></i>`)
        .join('')
    const points = (v) => (v > 0 ? '+' : '') + v
    $('#ruleScore').innerHTML = `<h2 tabindex="-1">${headline[d.action]}</h2>
      <p><strong>${d.n} of 80 missions</strong> · Current finished ${d.current}. ${name} finished ${d.rule}.</p>
      <p class="ruleBalance"><b>${d.gains.length} gained</b><b>${d.losses.length} lost</b><b>${d.falls.length} new falls</b></p>
      <p>${note} ${explanation[d.action]}</p>
      ${focus ? `<div class="ruleDiagnosis"><strong>${focus.text}</strong> · Mission ${number(focus.mission)} · Rule ${finish(results[focus.mission].candidate, true)}.</div>` : ''}
      <div class="policyPick">
        ${gain != null ? `<button id="ruleGain">${canWatch ? 'Watch a gain in 3D' : 'Inspect a gain'} · ${names[results[gain].scenario]} ${number(gain)} →</button>` : ''}
        ${focus ? `<button id="ruleLoss">Inspect regression ${number(focus.mission)} →</button>` : ''}
      </div>
      ${focus && simulate ? `<div class="ruleCoach"><div class="policyPick"><span>${focus.question}</span><button id="ruleAdjust">Edit ${focus.label}</button></div></div>` : ''}
      <p class="policyScope">Five checks · ${report.examples.outcome.candidate}/5. These missions vary the disturbance time. The published Update uses a separate schedule.</p>`
    if (focus && simulate)
      $('#ruleAdjust').onclick = () =>
        navigate('policy', undefined, { returningRule: proposal, adjust: focus })
    print.hidden = false
    advance.hidden = d.n === 80
    advance.textContent =
      (d.action === 'hold' ? 'Investigate ' : 'Test ') +
      (d.n === 4 ? '16 more missions →' : '60 more missions →')
    save.hidden = false
    $('#ruleReview').innerHTML = `<div class="policyResults">
      <div>
        <div class="policyRow"><span>Finishes</span><span>Current</span><span>Rule</span></div>
        ${d.byCondition.map((r) => `<button class="policyRow" data-rule-slice="${r.scenario}"><span>${names[r.scenario]}<span class="ruleMarks">${marks(r.scenario)}</span></span><span>${r.current}/${r.n}</span><span>${r.rule}/${r.n}</span></button>`).join('')}
        <p class="ruleKey">Each mark is a start time. <b>↑ Gain</b> · <b>↓ Regression</b></p>
        <label class="ruleInspect">Inspect a mission<select id="ruleSelect">${results.map((r, i) => `<option value="${i}">${label(r, i)} · ${result(r)}</option>`).join('')}</select></label>
        <p id="ruleMargin" aria-live="polite"></p>
        <button id="ruleNext">Next regression →</button>
      </div><figure id="policyChart"></figure>
    </div>
    ${d.interval ? `<p class="policyScope">Completion change ${points((100 * (d.rule - d.current)) / d.n)} percentage points · 95% paired interval ${points(d.interval.lowPp)} to ${points(d.interval.highPp)} across 20 start times.</p>` : ''}`
    const select = $('#ruleSelect')
    const slices = [...host.querySelectorAll('[data-rule-slice]')]
    const flags = results.flatMap((r, i) => (regression(r) ? [i] : []))
    $('#ruleNext').hidden = flags.length < 2
    $('#ruleNext').onclick = () => inspect(flags.find((i) => i > Number(select.value)) ?? flags[0])
    function inspect(i) {
      closeView?.()
      const row = results[i]
      select.value = String(i)
      for (const b of slices)
        b.setAttribute('aria-pressed', String(b.dataset.ruleSlice === row.scenario))
      $('#ruleMargin').textContent =
        result(row) +
        '. Current ' +
        finish(row.base, true) +
        '. The rule ' +
        finish(row.candidate, true) +
        '.' +
        (row.firstMotion !== null && row.firstMotion < row.at
          ? ' Motion changed before the disturbance.'
          : '')
      const chart = $('#policyChart')
      paths(chart, row, row.at)
      const theater = document.createElement('div')
      chart.append(theater)
      const replay = hasPair(row)
        ? async () => ({
            base: await recording(archive, 'rule-' + row.base.hash),
            candidate: await recording(archive, 'rule-' + row.candidate.hash)
          })
        : null
      closeView = mountCinema(theater, { row, model, cinema, simulate, measure, replay })
    }
    function first(slice) {
      const matches = (r) => !slice || r.scenario === slice
      const find = (predicate) => results.findIndex((r) => matches(r) && predicate(r))
      const loss = find(regression),
        gain = find((r) => r.change === 'gain')
      inspect(loss >= 0 ? loss : gain >= 0 ? gain : results.findIndex(matches))
    }
    for (const b of slices) b.onclick = () => first(b.dataset.ruleSlice)
    select.onchange = () => inspect(Number(select.value))
    first()
    function reveal(i) {
      inspect(i)
      select.focus({ preventScroll: true })
      $('#ruleReview').scrollIntoView?.({ block: 'nearest' })
    }
    if (focus) $('#ruleLoss').onclick = () => reveal(focus.mission)
    if (gain != null)
      $('#ruleGain').onclick = () => {
        reveal(gain)
        if (canWatch) closeView.open()
      }
  }
  async function expand() {
    if (busy) return
    const start = report?.decision.n ?? 0
    if (start === 80) return
    const end = recorded || start === 20 ? 80 : start === 4 ? 20 : 4
    busy = true
    cancelled = false
    advance.disabled = true
    print.disabled = true
    cancel.hidden = recorded
    cancel.disabled = false
    status.textContent = 'Checking the rule and mission schedule…'
    try {
      const next = await measure('policy.fleet', () =>
        testFleet({ ...proposal, previous: report?.evidence }, end, simulate, {
          active,
          progress: ({ index, scenario, role, repeat }) => {
            status.textContent = `Mission ${index + 1} of ${end} · ${names[scenario]} · ${role === 'base' ? 'Current' : 'Your rule'}${repeat ? ' repeat' : ''}…`
          }
        })
      )
      if (!active()) return
      report = next
      completed.set(source, report)
      show()
      status.textContent = ''
      $('#ruleScore h2').focus()
    } catch (error) {
      if (host.isConnected) {
        status.textContent = cancelled
          ? 'Stopped. No partial group was scored.'
          : 'Results withheld. ' + error.message
        if (!report) advance.textContent = 'Retry fleet test'
      }
    } finally {
      busy = false
      cancel.hidden = true
      advance.disabled = false
      print.disabled = false
    }
  }
  advance.onclick = expand
  if (report) show()
  else {
    $('#ruleScore').innerHTML =
      '<h2>Does this rule hold up?</h2><p>Current and your rule face the same push, lag, slick floor and combined conditions. Each pair is checked twice.</p>'
    advance.textContent = recorded ? 'Read 80 missions' : 'Test the first 4 of 80'
    expand()
  }
  return () => {
    cancelled = true
    closeView?.()
  }
}
