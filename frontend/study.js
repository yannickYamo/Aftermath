import { decisionSheet } from './decision.js'
import {
  controllerLabels as labels,
  missionData,
  filterPairs,
  lossReplay,
  trialCSV
} from './study-data.js'
import followupReport from '../reports/followup.json' with { type: 'json' }
import { recoveryFindings } from './balance.js'
import { showDrift } from './drift-view.js'
import { studies, examples, regressions, followupLosses } from './studies.js'
import { levels } from './levels.js'
import { names, seconds } from './evidence.js'

function sweep() {
  const labels = { push: 'Push', slip: 'Friction', delay: 'Lag' }
  const groups = ['push', 'slip', 'delay'].map((s) => {
    const cells = levels
      .filter((g) => g.scenario === s)
      .map(({ key, text, group }) => {
        const count = group.success + '/' + group.n
        return `<td><button data-level="${key}" aria-label="Try ${labels[s]} ${text}, ${count} completed"><b>${text}</b><br>${count}</button></td>`
      })
    return '<tr><th scope="row">' + labels[s] + '</th>' + cells.join('') + '</tr>'
  })
  return (
    '<details><summary>How much disturbance can it handle?</summary>' +
    '<p>Current was tested at five start times per setting. Select a strength to try a separate experiment at 2.00 s. These trials are exploratory.</p>' +
    '<table class="sweep">' +
    groups.join('') +
    '</table></details>'
  )
}

// Rank columns chronologically. Do not imply uniform sampling in seconds.
export function verdictRows({ pairs, n, completed, gained, lost }) {
  const groups = new Map()
  for (const pair of pairs) {
    const { scenario } = pair.run
    if (!groups.has(scenario)) groups.set(scenario, [])
    groups.get(scenario).push(pair)
  }
  const clean = groups.get('clean') ?? []
  groups.delete('clean')
  if (clean.length && (clean.length !== 1 || !clean[0].base.success || !clean[0].run.success))
    throw Error('Unexpected clean comparison')
  const rows = Array.from(groups, ([scenario, trials]) => {
    const gains = trials.filter((t) => t.outcome === 'gain').length
    const losses = trials.filter((t) => t.outcome === 'loss').length
    return { scenario, trials, gains, losses, net: gains - losses }
  })
  const ticks = rows[0].trials.map((p) => p.run.at)
  if (
    ticks.length !== 20 ||
    ticks.some((t, i) => i && t <= ticks[i - 1]) ||
    rows.some(
      (r) => r.trials.length !== ticks.length || r.trials.some((p, i) => p.run.at !== ticks[i])
    ) ||
    n !== clean.length + rows.length * ticks.length ||
    completed !== pairs.filter((p) => p.run.success).length ||
    gained !== rows.reduce((count, r) => count + r.gains, 0) ||
    lost !== rows.reduce((count, r) => count + r.losses, 0)
  )
    throw Error('Inconsistent timing matrix')
  return { rows, ticks, clean: clean.length }
}

const signed = (n) => (n === 0 ? '0' : n > 0 ? '+' + n : '−' + Math.abs(n))

// Keep raw finishes and paired losses distinct. The release question is
// whether the candidate preserved the walks the baseline could already do.
export function policyVerdict(study, source) {
  return missionVerdict(study, missionData(study, source))
}

function missionVerdict(study, data) {
  const base = data.find((r) => r.policy === 'base')
  const next = data.at(-1)
  const label = labels[next.policy]
  const { result } = studies[study]
  const decision = study === 'followup' || result.recommendation === 'Hold'
    ? 'Keep the current controller' : 'Review the speed controller'
  const lost = next.lost === 1 ? 'one walk' : next.lost + ' walks'
  return {
    decision,
    comparison: `Current finished ${base.completed} of ${base.n} walks. ${label} finished ${next.completed}.`,
    risk: `${label} missed ${lost} that Current finished.`,
    rule: 'One lost finish blocks a switch.'
  }
}

function verdict(data, { rows, ticks }) {
  const base = data.find((r) => r.policy === 'base')
  const next = data.at(-1)
  const label = labels[next.policy]
  const worst = rows.reduce((a, b) => (a.losses >= b.losses ? a : b))
  const matrix = rows
    .map(({ scenario, trials, losses, gains, net }) => {
      const marks = trials
        .map(({ run, outcome }) => {
          const kind = outcome === 'same' && run.success ? 'same both' : outcome
          return `<i class="${kind}" data-onset="${run.at}"></i>`
        })
        .join('')
      return `<button class="strip" data-slice="${scenario}" aria-controls="studyData"
      aria-label="Inspect ${names[scenario]} · ${trials.length} pairs, ${gains} gained, ${losses} lost, net ${signed(net)}">
      <span>${names[scenario]}</span><span class="marks" aria-hidden="true">${marks}</span>
      <span class="plus">${gains}</span><span class="minus">${losses}</span><b>${signed(net)}</b>
    </button>`
    })
    .join('')
  return `<figure class="outcomes">
    <figcaption>
      <span>${rows.length} conditions × ${ticks.length} start times</span>
      <span>Current ${base.completed}/${base.n} · ${label} ${next.completed}/${next.n}</span>
    </figcaption>
    <div class="scoreline">
      <span><b>${signed(next.completed - base.completed)}</b> Net finishes</span>
      <span class="plus"><b>${next.gained}</b> Gained</span>
      <span class="minus"><b>${next.lost}</b> Lost</span>
    </div>
    <div class="matrixHead" aria-hidden="true">
      <span>Condition</span><span>Earlier → Later</span><span class="plus">Gain</span><span class="minus">Loss</span><span>Net</span>
    </div>
    ${matrix}
    <div class="matrixKey">
      <span><i class="gain"></i>${label} only</span><span><i class="loss"></i>Current only</span>
      <span><i class="same both"></i>Both</span><span><i class="same"></i>Neither</span>
    </div>
    <div class="matrixTime">
      <span>Start time</span>
      <input id="matrixCursor" aria-label="Disturbance start time" type="range" min="0" max="${ticks.length - 1}" value="0">
      <output id="matrixReading" for="matrixCursor" aria-live="off"></output>
    </div>
    <p>Move through start times or choose a row to inspect the walks.</p>
    <button class="lossFocus" data-slice="${worst.scenario}" data-result="loss" aria-controls="studyData">
      <span>Most losses · ${names[worst.scenario]}</span>
      <span>Inspect ${next.lost === 1 ? 'the lost walk' : worst.losses + ' of ' + next.lost + ' lost walks'} →</span>
    </button>
  </figure>
  <p class="verdict">Current requests 20 cm/s. ${label} can slow down when Microduck tilts or turns.${next.clean ? ' Both finished a separate clean check.' : ''}</p>`
}

// Index the actual schedule. Equally spaced columns represent ranked
// observations, so never interpolate a time between two measured trials.
function alignTimings(article, { rows, ticks }) {
  const input = article.querySelector('#matrixCursor')
  const reading = article.querySelector('#matrixReading')
  const strips = [...article.querySelectorAll('.marks')]
  let current
  function inspect(index) {
    if (current === index) return
    const outcomes = rows.map((r) => r.trials[index].outcome)
    const gains = outcomes.filter((o) => o === 'gain').length
    const losses = outcomes.filter((o) => o === 'loss').length
    const value = seconds(ticks[index]) + ' · ' + gains + ' gained · ' + losses + ' lost'
    input.value = index
    input.setAttribute('aria-valuetext', value)
    reading.textContent = value
    for (const strip of strips) {
      if (current !== undefined) strip.children[current].removeAttribute('data-read')
      strip.children[index].setAttribute('data-read', '')
    }
    current = index
  }
  input.oninput = () => inspect(Number(input.value))
  for (const strip of strips) {
    strip.onpointermove = (event) => {
      if (event.pointerType !== 'mouse') return
      const { left, width } = strip.getBoundingClientRect()
      if (!width) return
      const index = Math.floor((ticks.length * (event.clientX - left)) / width)
      inspect(Math.max(0, Math.min(index, ticks.length - 1)))
    }
  }
  inspect(0)
}

function rankings(data) {
  return `<figure class="rankings">
    <figcaption><span>Controller</span><span>Completed</span><span>Gained</span><span>Lost</span></figcaption>
    ${data
      .map(
        ({ policy, n, completed, gained, lost }) => `
      <div data-controller="${policy}" role="img" aria-label="${labels[policy]}, completed ${completed} of ${n}${policy === 'base' ? '' : ', gained ' + gained + ', lost ' + lost}">
        <strong>${labels[policy]}</strong>
        <span class="successTrack"><i aria-hidden="true"><i style="width:${(100 * completed) / n}%"></i></i>${completed}/${n}</span>
        <span class="better">${policy === 'base' ? '—' : gained}</span>
        <span class="worse">${policy === 'base' ? '—' : lost}</span>
      </div>`
      )
      .join('')}
    <p>Gains and losses compare each controller with Current under the same conditions at the same time.</p>
  </figure>`
}

function dataPanel(study, data) {
  const conditions = [...new Set(data[0].pairs.map((p) => p.run.scenario))]
  return `<details id="studyData">
    <summary>Inspect ${data[0].n} missions · CSV</summary>
    <p>The finish requires at least 45 cm forward, less than 20 cm off center and no sustained fall in six seconds. Both controllers start from reset. A gain means only the selected controller finished. A loss means only Current finished.</p>
    <div class="filters">
      <label>Compare to Current<select id="challenger">${data
        .filter((d) => d.policy !== 'base')
        .map((d) => `<option value="${d.policy}">${labels[d.policy]}</option>`)
        .join('')}</select></label>
      <label>Condition<select id="condition"><option value="all">All missions</option>${conditions.map((s) => `<option value="${s}">${names[s]}</option>`).join('')}${data[0].clean ? '<option value="clean">Clean check only</option>' : ''}</select></label>
      <label>Result<select id="outcome"><option value="all">All</option><option value="gain">Gained</option>
        <option value="loss">Lost</option><option value="same">Unchanged</option><option value="fall">Fell</option></select></label>
    </div>
    <div class="filterCount"><output id="counts" aria-live="polite"></output><button id="exportTrials">Save CSV ↓</button></div>
    <p>Forward distance in cm. A fall includes its onset time. The CSV also includes signed lateral position, settings and ${study === 'severe' ? 'completion. This study saved endpoints only.' : 'trace digests.'}</p>
    <div id="matches"></div>
  </details>`
}

function connectData(article, study, data, review) {
  const panel = article.querySelector('#studyData')
  const select = (id) => panel.querySelector('#' + id)
  const result = (run) => {
    const flag = run.success
      ? 'Finished'
      : run.fallAt !== null
        ? 'Fell · ' + seconds(run.fallAt)
        : [run.x < 0.45 ? 'Short' : '', Math.abs(run.y) >= 0.2 ? 'Wide' : '']
            .filter(Boolean)
            .join(' + ')
    return `<td>${(run.x * 100).toFixed(1)}<span>${flag}</span></td>`
  }
  function update() {
    const policy = select('challenger').value
    const row = data.find((d) => d.policy === policy)
    const condition = select('condition').value
    const pairs = condition === 'clean' ? [row.clean] : row.pairs
    const filtered = filterPairs(pairs, condition, select('outcome').value)
    select('counts').textContent =
      filtered.length + ' of ' + pairs.length + (condition === 'clean' ? ' clean check' : ' missions')
    const save = select('exportTrials')
    save.disabled = !filtered.length
    save.onclick = () => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(
        new Blob([trialCSV(study, filtered)], { type: 'text/csv;charset=utf-8' })
      )
      link.download =
        ['aftermath', study, policy, select('condition').value, select('outcome').value].join('-') +
        '.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
    const matches = select('matches')
    if (!filtered.length) {
      matches.innerHTML = '<p>No walks match these filters. Choose All to widen the selection.</p>'
      return
    }
    matches.innerHTML = `<div class="matchScroll" role="region" aria-label="Matched walks, scroll for more" tabindex="0">
      <table aria-label="Forward distance in centimetres and outcome">
        <thead><tr><th>Onset</th><th>Current</th><th>${labels[policy]}</th><th>Change</th></tr></thead>
        <tbody>${filtered
          .map((pair) => {
            const { run, base, outcome } = pair
            const replay = lossReplay(study, pair)
            const title = run.scenario === 'clean' ? 'Clean check' : names[run.scenario]
            const time = run.scenario === 'clean' ? '—' : seconds(run.at)
            const badge = { same: 'Same', gain: 'Gain', loss: 'Loss' }[outcome]
            return `<tr><th scope="row">${time}<span>${title}</span></th>
            ${result(base)}${result(run)}<td class="change-${outcome}">${
              replay == null
                ? badge
                : `<button data-match="${replay}" aria-label="Replay loss for ${title} at ${time}">Loss ↗</button>`
            }</td></tr>`
          })
          .join('')}</tbody></table></div>`
    for (const btn of matches.querySelectorAll('[data-match]'))
      btn.onclick = () => review(Number(btn.dataset.match))
  }
  select('challenger').value = data.at(-1).policy
  for (const button of article.querySelectorAll('[data-slice]')) {
    button.onclick = () => {
      select('challenger').value = data.at(-1).policy
      select('condition').value = button.dataset.slice
      select('outcome').value = button.dataset.result ?? 'all'
      panel.open = true
      update()
      select('condition').focus({ preventScroll: true })
      panel.scrollIntoView?.({ block: 'start' })
    }
  }
  panel.onchange = update
  panel.ontoggle = () => {
    if (panel.open && !select('counts').textContent) update()
  }
}

export function studyLabel({ study, policy }, paired) {
  if (!Object.hasOwn(studies, study) || !Object.hasOwn(studies[study].weights, policy))
    throw Error('Unknown study or controller')
  const label = paired ? 'Matched controllers from reset' : labels[policy] + ' controller'
  return studies[study].label + ' study · ' + label
}

export function cellSummary(c) {
  const interval =
    c.n === 1
      ? 'Single run'
      : `95% completion interval ${Math.round(c.low * 100)}–${Math.round(c.high * 100)}%`
  return `${names[c.scenario]} · ${labels[c.policy]} · ${c.success}/${c.n} completed · ${interval} · ${c.falls} ${c.falls === 1 ? 'fall' : 'falls'}`
}

function grid(study, data) {
  const { result } = studies[study]
  const header = result.totals
    .map(({ policy }) => '<th scope="col">' + labels[policy] + '</th>')
    .join('')
  const row = (scenario) => {
    const cells = result.cells
      .filter((cell) => cell.scenario === scenario)
      .map(({ policy, success, n }) => {
        const i = examples.findIndex(
          (c) => c.study === study && c.scenario === scenario && c.policy === policy
        )
        const count = success + '/' + n
        return `<td><button data-cell="${i}" aria-label="${scenario === 'clean' ? 'Clean check' : names[scenario]}, ${labels[policy]}, ${count}" style="background:rgba(20,177,149,${0.07 + (0.42 * success) / n})">${count}</button></td>`
      })
    return `<tr><th scope="row">${scenario === 'clean' ? 'Clean check' : names[scenario]}</th>${cells.join('')}</tr>`
  }
  const conditions = [...new Set(data[0].pairs.map((p) => p.run.scenario))]
  const totals = result.totals.map(({ policy }) => {
    const { completed, n } = data.find((t) => t.policy === policy)
    return `<td>${completed}/${n}</td>`
  }).join('')
  const worst = result.totals.map((t) => `<td>${Math.round(t.worst * 100)}%</td>`).join('')
  return `<table class="policy-grid" aria-label="${studies[study].label} study, walks completed per attempt"><thead><tr><th>Condition</th>${header}</tr></thead>
    ${data[0].clean ? `<tbody class="cleanCheck">${row('clean')}</tbody>` : ''}
    <tbody>${conditions.map(row).join('')}</tbody><tfoot><tr><th scope="row">Missions</th>${totals}</tr>
    <tr><th scope="row">Worst rate</th>${worst}</tr></tfoot></table>`
}

function losses(rows) {
  if (!rows.length) return ''
  return `<details class="losses"><summary>Inspect ${rows.length} lost walks</summary>
  <p>Current finished each walk. Update missed the goal. Both ran from reset with the same disturbance timing. Select a walk to inspect the fall threshold or the finish.</p>
  ${rows
    .map(({ scenario, at, index, candidate }) => {
      const issues = []
      if (candidate.fallAt !== null) issues.push('fall')
      if (candidate.x < 0.45) issues.push('short')
      if (Math.abs(candidate.y) >= 0.2) issues.push('off course')
      return `<button data-loss="${index + 1}" data-review="${examples[index].study}">${names[scenario]} · ${seconds(at)} <span>${issues.join(' + ')} ↗</span></button>`
    })
    .join('')}</details>`
}

function followupInterval() {
  const { paired95Pp, completed, n } = followupReport.summary.overall.find(
    (r) => r.role === 'candidate'
  )
  const base = followupReport.summary.overall.find((r) => r.role === 'base')
  const points = (value) => Number(value.toFixed(2))
  return `<p>Completion changed by ${points(100 * (completed / n - base.completed / base.n))} percentage points for Update versus Current. The paired 95% interval spans ${points(paired95Pp[0])} to ${points(paired95Pp[1])} points across these timings.</p>`
}

function uncertainty(result) {
  const vsBase = result.comparisons.find((c) => c.policy === 'base')
  const points = (value) => Number((100 * value).toFixed(2))
  const falls = result.cells.some((c) => c.falls) ? '' : 'No walk reached the fall threshold.'
  return `<p>Across 80 disturbed walks, the completion rate for Update minus Current was ${points(vsBase.delta)} percentage points. The paired 95% interval spans ${points(vsBase.low)} to ${points(vsBase.high)} points. ${falls}</p>`
}

export function showStudy(dialog, launch, openLab, saveDecision) {
  const article = dialog.querySelector('article')
  function render(study) {
    const { result } = studies[study]
    const moderate = study === 'moderate'
    const followup = study === 'followup'
    const data = missionData(study)
    const matrix = verdictRows(data.at(-1))
    const summary = missionVerdict(study, data)
    const example = moderate ? regressions[0] : followup ? followupLosses[0] : null
    article.innerHTML = `<section class="policy-study">
      <small>SIMULATED MISSIONS · 6 S EACH</small>
      <div id="studies" role="group" aria-label="Evaluation conditions">
        <button data-study="moderate" aria-pressed="${moderate}">Moderate</button>
        <button data-study="severe" aria-pressed="${study === 'severe'}">Severe</button>
        <button data-study="followup" aria-pressed="${followup}">Follow-up</button>
      </div>
      <div class="studyVerdict" aria-live="polite">
        <h2>${summary.decision}</h2>
        <p>${summary.comparison} <strong>${summary.risk}</strong> ${summary.rule}</p>
      </div>
      <div class="studyActions">
        ${example ? `<button id="exampleLoss" data-cell="${example.index + 1}">Replay a loss · ${names[example.scenario]} at ${seconds(example.at)} →</button>` : ''}
        ${moderate && saveDecision ? '<button id="openDecision">Why keep Current? <span>Release review ↗</span></button>' : ''}
      </div>
      ${verdict(data, matrix)}
      ${dataPanel(study, data)}
      ${moderate ? losses(regressions) : followup ? losses(followupLosses) : ''}
      <details id="studyGrid">
        <summary>Compare all controllers · Finishes and uncertainty</summary>
        ${rankings(data)}
        ${followup ? followupInterval() : `
          <p>Rule uses hand-set speed adjustments. Prior is the earlier learned controller.${moderate ? '' : ' The severe study did not test Update.'}</p>
          <p>Choose a cell to see its interval and replay an example. Every controller also finished one clean check, shown separately from the mission totals.</p>
          ${grid(study, data)}
          <div id="readCell" hidden><p id="interval" aria-live="polite"></p><button id="replayCell" aria-describedby="interval">Replay this walk →</button></div>
          ${moderate ? uncertainty(result) : ''}
          <p>${moderate ? '3 N push, 0.25 friction or 40 ms lag. Combined uses 2 N, 0.50 and 20 ms.' : '8 N push, 0.05 friction or 160 ms lag. Combined applies all three.'}</p>
          <p>Each condition uses 20 matched start times. Replays use the lower median forward distance. Intervals reflect timing variation only.</p>`}
      </details>
      ${moderate || followup ? `<details id="otherTimings">
        <summary>${moderate ? 'Follow-up study · 60 separate missions' : 'Replay a fall and a recovery'}</summary>
        ${recoveryFindings()}
        ${moderate ? losses(followupLosses) : ''}
      </details>` : ''}
      ${sweep()}
      <div class="studyLinks">
        ${openLab ? '<button id="exploreController">Edit a speed rule →</button>' : ''}
        ${moderate ? '<button id="driftLink">What if sensor lag becomes common? →</button>' : ''}
        <button data-level="balance" class="pilotLink">Replay a return to balance →</button>
      </div>
      </section>`
    alignTimings(article, matrix)
    if (moderate && saveDecision)
      article.querySelector('#openDecision').onclick = () => decisionSheet(dialog, launch, () => {
        render('moderate')
        article.querySelector('#openDecision').focus()
      }, saveDecision)
    if (openLab) article.querySelector('#exploreController').onclick = () => openLab()
    connectData(article, study, data, (i) => {
      dialog.close()
      launch(examples[i].scenario, i)
    })
    dialog.scrollTop = 0
    if (moderate)
      article.querySelector('#driftLink').onclick = () =>
        showDrift(dialog, launch, () => {
          render('moderate')
          article.querySelector('#driftLink').focus()
        })
    for (const el of article.querySelectorAll('[data-study]'))
      el.onclick = () => {
        const next = el.dataset.study
        render(next)
        article.querySelector('[data-study="' + next + '"]').focus()
      }
    for (const el of article.querySelectorAll('[data-cell],[data-loss]')) {
      const i = Number(el.dataset.cell ?? el.dataset.loss)
      const c = examples[i]
      if (el.hasAttribute('data-cell') && c.partner == null) {
        el.setAttribute('aria-pressed', 'false')
        el.setAttribute('aria-controls', 'readCell')
        el.onclick = (event) => {
          for (const other of article.querySelectorAll('.policy-grid [data-cell]'))
            other.setAttribute('aria-pressed', other === el)
          article.querySelector('#readCell').hidden = false
          article.querySelector('#interval').textContent = cellSummary(c)
          article.querySelector('#replayCell').onclick = () => {
            dialog.close()
            launch(c.scenario, i)
          }
          // Keyboard users can replay immediately without tabbing past the remaining cells.
          if (event.detail === 0)
            article.querySelector('#replayCell').focus({ preventScroll: true })
          article.querySelector('#readCell').scrollIntoView?.({ block: 'nearest' })
        }
      } else {
        el.onclick = () => {
          dialog.close()
          launch(c.scenario, i)
        }
      }
    }
    for (const el of article.querySelectorAll('[data-level]')) {
      el.onclick = () => {
        dialog.close()
        launch(el.dataset.level)
      }
    }
  }
  render('moderate')
  if (!dialog.open) dialog.showModal()
}
