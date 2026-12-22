import { decisionRecord } from './decision-record.js'
import { fleetPrint } from './fleet-print.js'
import {
  startFleet,
  advanceVerified,
  stages,
  rehearse,
  fleetReport,
  focusMission,
  orders,
  orderReview
} from './fleet.js'
import tracks from '../reports/fleet-tracks.json' with { type: 'json' }
import { names, seconds } from './evidence.js'
import { centimetres, lossExplanation } from './paired.js'
import { HZ } from './contract.js'
import { studies } from './studies.js'

const scenarioName = (key) =>
  key === 'combined' ? 'Combined (push, slick floor and lag)' : names[key]
const number = (n) => String(n).padStart(2, '0')
const result = (r) =>
  r.fallAt !== null ? 'Fell at ' + seconds(r.fallAt) : r.success ? 'Finished' : 'Missed'
const change = (m) =>
  m.outcome === 'loss'
    ? m.extraFall
      ? 'Lost walk and new fall'
      : 'Lost walk'
    : m.extraFall
      ? 'New fall'
      : m.outcome === 'gain'
        ? 'Gain'
        : m.base.success
          ? 'Both finished'
          : 'Both missed'

function condition(study, scenario) {
  const settings = studies[study].conditions[scenario]
  const includes = (kind) => scenario === kind || scenario === 'combined'
  return [
    includes('push') && settings.forceN + ' N push',
    includes('delay') && (settings.lagTicks * 1000) / HZ + ' ms lag',
    includes('slip') && 'μ ' + settings.friction.toFixed(2)
  ]
    .filter(Boolean)
    .join(' · ')
}

// One physical scale for all plots. Forward is right, positive Y is up.
// Each marker visits measured coordinates only. Scores use the 50 Hz sources.
function trace(record, role) {
  const xy = tracks.tracks[record.traceHash]
  if (
    xy?.length !== 122 ||
    xy.at(-2) !== Math.round(record.x * 1000) ||
    xy.at(-1) !== Math.round(record.y * 1000)
  )
    throw Error('Fleet map does not match the study')
  const points = Array.from({ length: 61 }, (_, i) => xy[2 * i] + ',' + -xy[2 * i + 1])
  return `<g class="fc-${role}" data-track="${record.traceHash}">
    <polyline fill="none" points="${points.join(' ')}" vector-effect="non-scaling-stroke"/>
    <path d="${role === 'base' ? 'M-15 -15h30v30h-30Z' : 'M-20 -22L26 0L-20 22L-10 0Z'}"/>
  </g>`
}

function plot(fleet, group, sample, selected) {
  const routes = sample
    .filter((p) => p.run.scenario === group.scenario)
    .sort((a, b) => Number(a.number === selected) - Number(b.number === selected))
  return `<button class="fc-plot" data-condition="${group.scenario}"
      aria-pressed="${routes.some((m) => m.number === selected)}">
    <b>${names[group.scenario]}</b><span>${condition(fleet.study, group.scenario)}</span>
    <svg aria-hidden="true" viewBox="-80 -580 910 1160">
      <path d="M450 -200H800V200H450Z" fill="#244238"/>
      <path d="M0 -550V550M-50 0H800M450 -200V200" fill="none" stroke="#829192" stroke-dasharray="14 15" stroke-width="4"/>
      <path d="M450 -200h45M450 -200v45M450 200h45M450 200v-45" fill="none" stroke="#9ec6ad" stroke-width="7"/>
      ${routes
        .map(
          (
            m
          ) => `<g class="fc-route${m.alert ? ' fc-alert' : ''}${m.number === selected ? ' fc-picked' : ''}">
        ${trace(m.base, 'base')}${trace(m.run, 'new')}</g>`
        )
        .join('')}
    </svg>
    <span class="fc-count" data-alert="${!!group.alerts.length}">${group.base} → ${group.candidate} finishes<br>${group.alerts.length} flagged</span>
  </button>`
}

function headline(stage) {
  if (stage.action === 'withdraw') return 'You stopped the test'
  if (!stage.percent || stage.rollback) return 'Keep the current controller'
  return stage.gains ? 'The update helped in this group' : 'No new failures so far'
}

function reading(stage, focus) {
  if (stage.action === 'withdraw')
    return 'You ended the rehearsal. The full study still recommends Current.'
  if (!stage.percent)
    return `Update rescued ${stage.gains} walks but missed ${stage.losses} that Current finished. One lost finish or new fall blocks release.`
  if (!stage.rollback) {
    const gain =
      focus.outcome === 'gain'
        ? `Only Update finished mission ${number(focus.number)} (${scenarioName(focus.run.scenario).toLowerCase()}). `
        : ''
    return gain + 'Update kept every finish by Current. There were no new falls in this group.'
  }
  const id = 'Mission ' + number(focus.number)
  if (focus.extraFall) return id + ' stopped the test. Update fell where Current stayed upright.'
  const offset = Math.abs(focus.run.y)
  if (offset >= 0.2 && focus.run.x >= 0.45)
    return `${id} stopped the test. Both ducks stayed upright. Update finished ${centimetres(offset)} cm off center, outside the 20 cm limit. Current finished ${centimetres(Math.abs(focus.base.y))} cm off center.`
  return id + ' stopped the test. ' + lossExplanation({ base: focus.base, candidate: focus.run })
}

// Progress counts missions tested so far, never the number of finishes.
// Only the stages already reached may reveal an outcome.
function stageLabel(stage, percent) {
  if (percent === stage.percent && stage.rollback) return 'Stopped'
  if (percent <= stage.percent) return 'Passed'
  if (stage.rollback) return 'Skipped'
  return stages.indexOf(percent) === stages.indexOf(stage.percent) + 1 ? 'Next' : 'Planned'
}

function nextGroup(stage, nextSize) {
  if (stage.rollback)
    return ['Rollout stopped', 'A lost finish or a new fall sends every mission back to Current.']
  if (stage.action === 'withdraw') return ['Rollout stopped', 'Reset to try again in small groups.']
  if (!stage.percent)
    return [
      'Could a smaller test catch it?',
      'Replay the study in stages. Each group keeps the earlier missions and adds new disturbance times.'
    ]
  if (stage.percent === 100) return ['Rollout complete', 'Review the full study before deciding.']
  const cost =
    stage.source === 'verified' ? ' Runs ' + (nextSize - stage.n) * 2 + ' new simulations.' : ''
  return [
    'Try more disturbance times',
    `Expand from ${stage.n} to ${nextSize} missions. One lost finish or new fall stops the test.${cost}`
  ]
}

function rehearsal(stage, total, nextSize, title, inspectable) {
  const [question, hint] = nextGroup(stage, nextSize)
  const steps = stages.slice(1).map((percent) => {
    const label = stageLabel(stage, percent)
    return `<li data-stage="${label}"><b>${(total * percent) / 100} missions</b> ${label}</li>`
  })
  return `<section class="fc-rehearse">
    <h3>${question}</h3>
    <p>${hint}</p>
    ${stage.action === 'withdraw' ? '' : `<ol aria-label="Total missions at each stage">${steps.join('')}</ol>`}
    <div><button id="fleetAdvance" class="${inspectable ? '' : 'primary'}">${title}</button>
    ${stage.active ? '<button id="fleetWithdraw">Stop test</button>' : ''}</div>
  </section>`
}

// Both bars count the same missions. The hatched end is the set of successes
// unique to that controller. An equal total can still conceal a regression.
function category(mission) {
  return mission.outcome === 'same' ? (mission.base.success ? 'both' : 'neither') : mission.outcome
}

function scores(stage) {
  const common = stage.base - stage.losses
  const key = (id, label, n) =>
    `<button data-finish="${id}" aria-pressed="false" ${n ? '' : 'disabled'}>${label} <b>${n}</b></button>`
  const bar = (label, total, unique, role) => `<div class="fc-score fc-score-${role}">
    <span>${label}</span>
    <span class="fc-track" aria-hidden="true"><i style="width:${(100 * common) / stage.n}%"></i><i style="width:${(100 * unique) / stage.n}%"></i></span>
    <b>${total} of ${stage.n}</b></div>`
  return `<figure class="fc-scores">
    <figcaption>Walks finished <span>At 6 s · ≥45 cm forward · under 20 cm off center · no fall</span></figcaption>
    ${bar('Current', stage.base, stage.losses, 'base')}
    ${bar('Update', stage.candidate, stage.gains, 'new')}
    <div class="fc-prompt">Choose a group to see which walks changed.</div>
    <div class="fc-breakdown" role="group" aria-label="Explore missions by who finished">
      ${key('both', 'Both', common)}
      ${key('gain', 'Update only', stage.gains)}
      ${key('loss', 'Current only', stage.losses)}
      ${key('neither', 'Neither', stage.n - common - stage.gains - stage.losses)}
    </div>
    <div id="fleetSubset" hidden>
      <p aria-live="polite"></p>
      <button id="fleetCycle">Next example →</button>
      <button id="fleetLocate">Show on map ↓</button>
    </div>
  </figure>`
}

function resultMark(m) {
  if (m.extraFall) return ['fall', m.outcome === 'loss' ? '−×' : '×']
  if (m.outcome === 'loss') return ['loss', '−']
  if (m.outcome === 'gain') return ['gain', '+']
  return m.base.success ? ['pass', '●'] : ['miss', '·']
}

function matrix(stage, sample, previous, total) {
  const columns = stage.n / stage.groups.length
  const added = new Set(stage.percent ? sample.slice(previous.active).map((m) => m.number) : [])
  return `<div class="fc-stage">
    <div class="fc-stage-title"><b>${stage.percent ? stage.n + ' of ' + total + ' missions tested with Update (' + stage.percent + '%)' : 'All ' + total + ' missions · Full study'}</b>
      <span>${stage.gains} gained · ${stage.losses} lost · ${stage.newFalls} new falls</span></div>
    ${stage.groups
      .map(
        (group) => `<div class="fc-row">
      <div class="fc-row-label">${names[group.scenario]} <span>${group.base} → ${group.candidate} / ${group.n}</span></div>
      <div class="fc-cells" role="group" aria-label="${names[group.scenario]} missions" style="--count:${columns}">
      ${sample
        .filter((m) => m.run.scenario === group.scenario)
        .map((m) => {
          const [status, mark] = resultMark(m)
          const label =
            'Mission ' +
            number(m.number) +
            ' · ' +
            scenarioName(group.scenario) +
            ' at ' +
            seconds(m.run.at) +
            ' · Current ' +
            result(m.base) +
            ', Update ' +
            result(m.run) +
            ' · ' +
            change(m) +
            (added.has(m.number) ? ' · Added this stage' : '')
          return `<button class="fc-cell" data-mission="${m.number}" data-result="${status}" ${m.extraFall && m.outcome === 'loss' ? 'data-both' : ''} ${added.has(m.number) ? 'data-new' : ''}
          aria-label="${label}" title="${label}">${mark}${columns === 1 ? `<span>${change(m)}</span>` : ''}</button>`
        })
        .join('')}</div></div>`
      )
      .join('')}
    <div class="fc-stage-title"><span>Finishes · Current → Update</span><span>+ Gained　− Lost　× New fall　−× Both flags　● Both finished　· Both missed${stage.percent ? '　◤ Added' : ''}</span></div>
    <p class="fc-current" aria-live="polite"></p>
  </div>`
}

export function fleetDesk() {
  let state = startFleet(),
    selection = null,
    frame = 60
  return function renderFleet(host, api) {
    let timer = null
    const $ = (s) => host.querySelector(s)
    function paint(t) {
      frame = t
      $('#fleetTime').value = String(t)
      $('#fleetTime').setAttribute('aria-valuetext', (t / tracks.hz).toFixed(1) + ' seconds')
      $('#fleetClock').textContent = (t / tracks.hz).toFixed(1) + ' s'
      for (const node of host.querySelectorAll('[data-track]')) {
        const xy = tracks.tracks[node.dataset.track]
        node.lastElementChild.setAttribute(
          'transform',
          'translate(' + xy[2 * t] + ' ' + -xy[2 * t + 1] + ')'
        )
      }
    }
    function stop() {
      clearInterval(timer)
      timer = null
      if ($('#fleetPlay')) $('#fleetPlay').textContent = 'Play paths'
    }
    function render() {
      stop()
      const { fleet, history } = state
      const stage = history.at(-1)
      const sample = fleet.ordered.slice(0, stage.n)
      const previous = history.at(-2)
      const focus = focusMission(state)
      if (!stage.missionNumbers.includes(selection)) selection = focus.number
      const done = stage.rollback || stage.action === 'withdraw' || stage.percent === 100
      const next = stages[stages.indexOf(stage.percent) + 1]
      const size = done ? 0 : (fleet.missions.length * next) / 100
      const baseline = !stage.percent
      const inspectable = (baseline || stage.rollback) && focus.replay != null
      const fresh = stage.source === 'verified'
      const title = done
        ? stage.percent
          ? 'See full study'
          : 'Reset test'
        : stage.percent
          ? (fresh ? 'Run ' : 'Replay ') + (size - stage.n) + ' more missions →'
          : 'Replay the first ' + size + ' missions →'
      const context = baseline ? 'Full study' : stage.rollback ? 'Test stopped' : 'Test in progress'
      const source = fresh ? 'MuJoCo rerun verified' : 'Saved simulations'
      const missionReason =
        inspectable && baseline
          ? `<span class="fc-reason"><b>Mission ${number(focus.number)} · ${names[focus.run.scenario]} at ${seconds(focus.run.at)}</b> ${lossExplanation({ base: focus.base, candidate: focus.run })}</span>`
          : ''
      host.innerHTML = `<section id="fleetLab">
        <div class="fc-heading">
          <div><small>${source} · Published speed test · ${context} · ${stage.n} of ${fleet.missions.length} missions</small>
            <h2 tabindex="-1">${headline(stage)}</h2></div>
        </div>
        <div class="fc-summary"><p role="status">${reading(stage, focus)}${missionReason}</p>
          <div>${inspectable ? '<button class="primary" id="fleetInvestigate">Compare mission ' + number(focus.number) + ' →</button>' : ''}
          ${baseline || stage.rollback ? '<button id="fleetDecision">Save decision · 1 page ↓</button>' : ''}
          ${api.pathTraining && !api.referenceOnly && (baseline || stage.rollback) ? `<button id="fleetPath">${api.hasPath ? '← Back to your route' : 'Factory route · Try a path →'}</button>` : ''}</div>
        </div>
        <p class="fc-versus">Same duck, same missions. <strong>Current</strong> requests steady speed. <strong>Update</strong> uses a learned rule to slow down when the duck tilts or turns.</p>
        <div class="fc-overview">
          ${rehearsal(stage, fleet.missions.length, size, title, inspectable)}
          ${scores(stage)}
        </div>
        ${matrix(stage, sample, previous, fleet.missions.length)}
        <div class="fc-body">
          <div class="fc-map">
            <div class="fc-plots" data-lanes="${fleet.conditions.length}" style="--lanes:${fleet.conditions.length}"></div>
            <div class="fc-key"><span>□ Current</span><span>▸ Update</span><span>Flagged path</span><span>▧ Finish zone</span></div>
            <div class="fc-player">
              <button id="fleetPlay">Play paths</button>
              <input id="fleetTime" type="range" min="0" max="60" step="1" aria-label="Fleet timeline">
              <output id="fleetClock" aria-live="off" for="fleetTime"></output>
            </div>
          </div>
          <div id="fleetInspect"></div>
        </div>
        <p class="fc-note">Top view · Forward → · Select a mission above to highlight both paths. The goal is 45 cm forward, under 20 cm off center and no fall.</p>
        ${
          !api.referenceOnly && (baseline || stage.rollback)
            ? `<div class="fc-design">
          <span>Could better grip or faster sensors help?</span>
          <button id="fleetDesign">Compare upgrade costs →</button>
        </div>`
            : ''
        }
        <details id="fleetSettings"><summary>Change the test set or timing order</summary>
          <p>Changing either setting opens the full saved study and resets this test. Start a fresh MuJoCo run from New experiment.</p>
          <div class="fc-settings">
            <label>Test set<select id="fleetStudy">
              <option value="moderate">Moderate · 80 missions</option><option value="followup">Follow-up · 60 missions</option>
            </select></label>
            <label>Timing order<select id="fleetOrder">${Object.entries(orders)
              .map(([key, label]) => `<option value="${key}">${label}</option>`)
              .join('')}</select></label>
          </div>
        </details>
        <details id="fleetSensitivity"><summary>Would a different test order catch a problem sooner?</summary>
          <p>Same missions, same controllers. Only the order changes. Each row stops at the first group that lost a finish or added a fall.</p>
          <div id="fleetOrders"></div>
        </details>
        <details><summary>Controller details and rollout log · ${stage.active} of ${fleet.missions.length} on Update</summary>
          <ol>${history.map((e) => `<li>${e.action === 'withdraw' ? 'Manual rollback' : e.percent ? e.n + ' of ' + fleet.missions.length + ' missions tested (' + e.percent + '%)' : 'Shadow'} · ${e.alerts.length} flagged · ${e.rollback ? 'Automatic rollback · ' : ''}${e.active} on Update</li>`).join('')}</ol>
          <p>Current uses VelStand with a steady forward request. Update adds a learned speed rule that responds to body tilt and rotation. Both use the same frozen walking network.</p>
          <p>Shadow checks all paired simulations. Each stage adds start times in the selected order, testing every condition at each start. Changing either setting restarts the rehearsal. Spread samples every fourth timing before filling in the gaps. This is a rehearsal of a controller already on hold. No robot or production system changes.</p>
          <p>One lost completion or one new fall returns every mission to Current. A mission can trigger both flags. A full rollout is possible only after clean earlier stages. Both controllers run from reset. These pairs show differences in outcome and cannot attribute them to a single action.</p>
          <p>Each mission uses one simulated Microduck. The score excludes the clean walk. Finish at least 45 cm forward, under 20 cm off center and without falling. The plots sample trunk position at 10 Hz, rounded to millimeters. Scores use unrounded 50 Hz records.</p>
          <button id="fleetExport">Download rollout log · JSON ↓</button>
        </details>
        <button id="fleetPrint">Save mission plot · SVG ↓</button>

      </section>`
      $('#fleetStudy').value = fleet.study
      $('#fleetOrder').value = fleet.order
      for (const id of ['#fleetStudy', '#fleetOrder']) {
        $(id).onchange = () => {
          state = api.measure('fleet.schedule', () =>
            startFleet($('#fleetStudy').value, $('#fleetOrder').value)
          )
          selection = null
          frame = 60
          render()
          $('h2').focus()
        }
      }
      const sensitivity = $('#fleetSensitivity')
      sensitivity.ontoggle = () => {
        if (!sensitivity.open || $('#fleetOrders').childElementCount) return
        for (const result of orderReview(fleet.study)) {
          const button = document.createElement('button')
          button.dataset.order = result.order
          button.textContent =
            orders[result.order] +
            ' · ' +
            (result.alerts.length ? 'Rolled back at ' : 'Checked ') +
            result.n +
            ' of ' +
            fleet.missions.length +
            ' missions (' +
            result.percent +
            '%) · ' +
            (result.order === fleet.order ? 'Current order' : 'Restart here →')
          button.disabled = result.order === fleet.order
          button.onclick = () => {
            $('#fleetOrder').value = result.order
            $('#fleetOrder').onchange()
          }
          $('#fleetOrders').append(button)
        }
      }
      const inspect = (m) => {
        // The walk player replaces the active experiment. From Factory,
        // inspect the same pair in the local plot and finish table instead.
        if (api.referenceOnly) {
          stop()
          frame = 60
          choose(m.number, '#fleetMission')
          $('.fc-body').scrollIntoView?.({ block: 'nearest' })
          return
        }
        return m.replay != null
          ? api.openWalk({ key: m.run.scenario, index: m.replay })
          : api.openMission(fleet.study, m.run)
      }
      if ($('#fleetInvestigate'))
        $('#fleetInvestigate').onclick = () => {
          selection = focus.number
          inspect(focus)
        }
      function act(action) {
        // A rollback is a successful operation. Preserve the failed walk in
        // the decision log and reserve span errors for execution failures.
        state = api.measure('fleet.' + action, () => rehearse(state, action))
        selection = null
        frame = 60
        render()
        $('h2').focus()
      }
      $('#fleetAdvance').onclick = (e) => {
        if (e.detail > 1) return
        if (!done && fresh) return runBatch(state)
        act(done ? 'reset' : 'advance')
      }
      if ($('#fleetWithdraw')) $('#fleetWithdraw').onclick = () => act('withdraw')
      $('#fleetTime').oninput = (e) => {
        stop()
        paint(+e.target.value)
      }
      $('#fleetPlay').onclick = () => {
        if (timer !== null) return stop()
        if (frame === 60) paint(0)
        $('#fleetPlay').textContent = 'Pause'
        timer = setInterval(() => {
          if (!host.isConnected || !host.closest('dialog')?.open) return stop()
          paint(frame + 1)
          if (frame === 60) stop()
        }, 1000 / tracks.hz)
      }
      if ($('#fleetPath')) $('#fleetPath').onclick = api.pathTraining
      if ($('#fleetDesign')) $('#fleetDesign').onclick = () => api.navigate('design')
      if ($('#fleetDecision'))
        $('#fleetDecision').onclick = () => {
          const page = api.measure('fleet.decision', () => decisionRecord(state))
          api.download(page, 'image/svg+xml', 'svg', '-' + fleet.study, 'release-decision')
        }
      $('#fleetExport').onclick = () =>
        api.download(
          JSON.stringify(fleetReport(state), null, 2) + '\n',
          'application/json',
          'json',
          '-fleet'
        )
      $('#fleetPrint').onclick = () =>
        api.download(
          fleetPrint(state, selection),
          'image/svg+xml',
          'svg',
          '-' + fleet.study + '-mission-' + number(selection)
        )

      // One tab stop per condition. Arrow keys compare neighboring times
      // or hold the time constant while switching disturbances.
      const cells = [...host.querySelectorAll('[data-mission]')]
      for (const button of cells) {
        const id = Number(button.dataset.mission)
        button.onclick = () => choose(id, '[data-mission="' + id + '"]')
        button.onkeydown = (e) => {
          const width = stage.groups.length
          const i = stage.missionNumbers.indexOf(id)
          const targets = {
            ArrowRight: i + width,
            ArrowLeft: i - width,
            ArrowUp: i % width > 0 ? i - 1 : -1,
            ArrowDown: i % width < width - 1 ? i + 1 : -1,
            Home: i % width,
            End: stage.n - width + (i % width)
          }
          if (!Object.hasOwn(targets, e.key)) return
          e.preventDefault()
          const next = stage.missionNumbers[targets[e.key]]
          if (next) choose(next, '[data-mission="' + next + '"]')
        }
      }
      // Browse a subset without filtering the denominator or moving the
      // rollback trigger. Each pick selects the same ID in the full grid.
      const categories = host.querySelectorAll('[data-finish]')
      const subset = $('#fleetSubset')
      let filter = null
      function browse(key, next) {
        filter = key
        const matches = sample.filter((m) => category(m) === key)
        const index = matches.findIndex((m) => m.number === selection)
        if (!matches.length) return
        const target = index < 0 ? 0 : (index + Number(next)) % matches.length
        const m = matches[target]
        choose(m.number, null, true)
        subset.hidden = false
        $('#fleetCycle').hidden = matches.length < 2
        const summary = (r) =>
          r.fallAt !== null
            ? result(r)
            : result(r) +
              ' (' +
              centimetres(r.x, 0.45) +
              ' cm forward, ' +
              centimetres(Math.abs(r.y)) +
              ' cm off center)'
        subset.querySelector('p').textContent =
          `${target + 1} of ${matches.length} · Mission ${number(m.number)} · ${scenarioName(m.run.scenario)} at ${seconds(m.run.at)}. Current · ${summary(m.base)}. Update · ${summary(m.run)}.`
      }
      for (const btn of categories)
        btn.onclick = () => {
          if (filter === btn.dataset.finish) choose(selection)
          else browse(btn.dataset.finish, false)
        }
      $('#fleetCycle').onclick = () => browse(filter, true)
      $('#fleetLocate').onclick = () => {
        $('#fleetMission').focus()
        $('.fc-body').scrollIntoView?.({ block: 'nearest' })
      }
      function choose(id, focus, browsing = false) {
        if (!browsing) {
          filter = null
          subset.hidden = true
        }
        for (const btn of categories)
          btn.setAttribute('aria-pressed', String(btn.dataset.finish === filter))
        selection = id
        const m = sample.find((p) => p.number === id)
        const { scenario, at } = m.run
        for (const cell of cells) {
          const row = fleet.missions[Number(cell.dataset.mission) - 1]
          cell.tabIndex = row.run.at === at ? 0 : -1
          cell.setAttribute('aria-pressed', String(row.number === id))
        }
        $('.fc-current').textContent =
          'Mission ' +
          number(m.number) +
          ' · ' +
          scenarioName(scenario) +
          ' at ' +
          seconds(at) +
          ' · ' +
          change(m) +
          ' · Current ' +
          result(m.base).toLowerCase() +
          ', Update ' +
          result(m.run).toLowerCase()
        $('.fc-plots').innerHTML = stage.groups
          .map((group) => plot(fleet, group, sample, id))
          .join('')
        for (const btn of host.querySelectorAll('[data-condition]'))
          btn.onclick = () => {
            const rows = sample.filter((p) => p.run.scenario === btn.dataset.condition)
            choose(
              (rows.find((p) => p.run.at === at) ?? rows[0]).number,
              '.fc-plot[aria-pressed=true]'
            )
          }
        const options = sample.filter((p) => p.run.scenario === scenario)
        const flags = stage.alerts
        const replayable = m.replay != null || api.live
        const finishCells = (p) =>
          `<td>${centimetres(p.x, 0.45)}</td><td>${centimetres(Math.abs(p.y))}</td><td>${result(p)}</td>`
        $('#fleetInspect').innerHTML = `
          <small>Mission ${number(id)} / ${names[scenario]}</small>
          <h3>${change(m)} · ${seconds(at)}</h3>
          <p>${condition(fleet.study, scenario)}</p>
          <label>Condition starts<select id="fleetMission">${options.map((p) => `<option value="${p.number}">${seconds(p.run.at)} · ${change(p)}</option>`).join('')}</select></label>
          <table><caption>Finish in cm · 6 s</caption><thead><tr><th></th><th>Forward</th><th>Off center</th><th>Result</th></tr></thead>
            <tbody><tr><th>Current</th>${finishCells(m.base)}</tr><tr><th>Update</th>${finishCells(m.run)}</tr></tbody></table>
          <p>${m.outcome === 'loss' ? lossExplanation({ base: m.base, candidate: m.run }) : m.extraFall ? 'Only Update fell. That stops the rollout even if both missed.' : m.outcome === 'gain' ? 'Update completed a walk that Current missed.' : m.base.success ? 'Both controllers reached the goal.' : 'Neither reached the goal. This is an existing failure.'}</p>
          ${api.referenceOnly ? '<p>Play paths to see both walks from above. For 3D replay, return to Walk and choose New experiment → Published study.</p>' : replayable ? `<button id="fleetReplay" class="fc-replay">${m.replay != null ? 'Inspect both walks' : 'Open Update walk'} →</button>` : '<p>Full replay of this mission needs the live lab. All lost walks are available here.</p>'}
          ${flags.length && !(flags.length === 1 && flags[0] === id) ? '<button id="fleetNext">Show ' + (flags.length === 1 ? 'flagged mission' : 'next flag · ' + flags.length + ' total') + ' ↗</button>' : ''}
        `
        $('#fleetMission').value = String(id)
        $('#fleetMission').onchange = (e) => choose(+e.target.value, '#fleetMission')
        if ($('#fleetNext'))
          $('#fleetNext').onclick = () =>
            choose(flags[(flags.indexOf(id) + 1) % flags.length], '#fleetNext')
        if ($('#fleetReplay')) $('#fleetReplay').onclick = () => inspect(m)
        paint(frame)
        if (focus) ($(focus) ?? $('#fleetMission')).focus()
      }
      choose(selection)
    }
    // Do not mutate the previous result on cancellation, a mismatch, or a
    // late reply after switching desks. Never substitute a saved score.
    let generation = 0
    async function runBatch(start) {
      stop()
      const job = ++generation
      const active = () => generation === job && host.isConnected && host.closest('dialog')?.open
      host.innerHTML = `<section id="fleetLab">
        <small>LIVE MUJOCO / FLEET TEST</small><h2 tabindex="-1">Checking each walk</h2>
        <p role="status" id="fleetWorking"></p>
        <progress id="fleetProgress" aria-label="Verified walks"></progress>
        <p>Both controllers must reproduce the saved result for every new mission.</p>
        <button id="fleetCancel">Cancel test</button></section>`
      $('#fleetCancel').onclick = () => {
        generation++
        render()
        $('h2').focus()
      }
      try {
        const verified = await api.measure('fleet.verify', () =>
          advanceVerified(
            start,
            api.fleetWalk,
            active,
            ({ checked, total, number: id, scenario, policy }) => {
              $('#fleetProgress').max = total
              $('#fleetProgress').value = checked
              $('#fleetWorking').textContent =
                `${checked} of ${total} walks verified · Mission ${number(id)} · ${scenarioName(scenario)} · ${policy === 'base' ? 'Current' : 'Update'}`
            }
          )
        )
        if (!active() || !verified) return
        state = verified
        selection = null
        frame = 60
        render()
        $('h2').focus()
      } catch {
        if (!active()) return
        host.innerHTML = `<section id="fleetLab"><h2>Test incomplete</h2>
          <p role="alert">A walk could not be verified. No new results were accepted.</p>
          <button id="fleetRetry">Retry this group</button><button id="fleetBack">Previous results</button></section>`
        $('#fleetRetry').onclick = () => runBatch(start)
        $('#fleetBack').onclick = () => {
          render()
          $('h2').focus()
        }
        $('#fleetRetry').focus()
      }
    }
    if (api.plan) {
      const start = startFleet(api.plan.study, api.plan.order)
      if (api.plan.live) runBatch(start)
      else {
        // The playground asks for the full decision even if a different
        // rehearsal is in progress. Only a staged test starts at 5%.
        state = api.plan.full
          ? start
          : api.measure('fleet.advance', () => rehearse(start, 'advance'))
        selection = null
        frame = 60
        render()
      }
    } else render()
    api.rememberFleet()
    return () => {
      generation++
      stop()
    }
  }
}
