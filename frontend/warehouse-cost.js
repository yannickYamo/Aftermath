import { HZ } from './contract.js'
import { pathDecision } from './warehouse-decision.js'

// Robot time is the unit of cost. Charge every attempt, even a quick fall.
// The downtime slider adds an assumption after each miss. It cannot change
// a trajectory, the simulated deadline or the decision to keep a controller.
const defaultRecovery = 10
const maximumRecovery = 60
function account(trials, recovery) {
  const docks = trials.filter((trial) => trial.outcome === 'Docked').length
  const ticks = trials.reduce((sum, trial) => sum + trial.tick, 0)
  const misses = trials.length - docks
  const reset = misses * recovery
  return {
    ticks,
    seconds: ticks / HZ,
    docks,
    misses,
    reset,
    perDock: docks ? (ticks + reset * HZ) / (HZ * docks) : null
  }
}

export function routeCost(report, recovery = defaultRecovery) {
  if (!Number.isInteger(recovery) || recovery < 0 || recovery > maximumRecovery)
    throw Error('Invalid recovery time')
  const { before, after, verified, program, trainedOn } = report
  const challenge = trainedOn != null
  // Only the matched test pairs may enter this calculation. The upstream
  // verifier checks physical effectiveness and prefixes in the full traces.
  const prefix = challenge ? 'eventPrefix' : 'prefix'
  if (
    verified !== true ||
    program ||
    !before.length ||
    before.length !== after.length ||
    before.some(
      (a, i) => !a[prefix] || a[prefix] !== after[i][prefix] || a.seed !== after[i].seed
    ) ||
    [...before, ...after].some(
      (t) =>
        !['Docked', 'Timeout', 'Fell', 'Keep out', 'Off map'].includes(t.outcome) ||
        !t.hash ||
        t.repeat !== t.hash ||
        !Number.isInteger(t.tick) ||
        t.tick <= 0 ||
        t.tick > 12 * HZ
    )
  )
    return null
  const a = account(before, recovery)
  const b = account(after, recovery)
  const rows = [a, b]
  if (!a.docks || !b.docks) return { rows, delta: null, tie: null }

  // Cross-multiply cost per dock before rounding to display precision.
  // With equal completion counts the two lines have the same slope.
  const base = b.ticks * a.docks - a.ticks * b.docks
  const slope = (b.misses * a.docks - a.misses * b.docks) * HZ
  const delta = (base + recovery * slope) / (HZ * a.docks * b.docks)
  const tie = slope && base * slope <= 0 ? Math.abs(base / slope) : null
  return { rows, delta, tie }
}

function reading({ delta, tie }, labels) {
  if (delta == null) return 'A time per delivery needs at least one dock on each side.'
  const gap = Math.abs(delta)
  const change = gap < 0.01 ? 'under 0.01' : gap.toFixed(2)
  const difference =
    delta === 0
      ? 'Equal time per delivery.'
      : labels[1] + ' takes ' + change + ' s ' + (delta > 0 ? 'more' : 'less') + ' per delivery.'
  return difference + (tie == null ? '' : ' Break-even at ' + tie.toFixed(2) + ' s per reset.')
}

export function designSpace(host, report, labels, choose) {
  const decision = pathDecision(report)
  const initial = routeCost(report)
  host.innerHTML = `<section class="whCost">
    <h4>How much time does a delivery cost?</h4>
    <div class="whCostChart"></div>
    <div class="whCostInput" hidden><label for="routeRecovery">Assumed reset per miss</label>
      <output for="routeRecovery"></output>
      <input id="routeRecovery" type="range" aria-label="Assumed reset time per miss" min="0" max="${maximumRecovery}" step="1" value="${defaultRecovery}">
    </div>
    <p role="status" class="whCostResult"></p>
    <p class="whCostGate"></p>
    <button class="whCostReplay"></button>
  </section>`
  const get = (s) => host.querySelector(s)
  const result = get('.whCostResult')
  const gate = get('.whCostGate')
  const replay = get('.whCostReplay')
  const i = decision.focus
  const side = report.before[i].outcome !== 'Docked' && report.after[i].outcome === 'Docked' ? 0 : 1
  const trial = side ? report.after[i] : report.before[i]
  replay.textContent =
    'Inspect test ' + (i + 1) + ' · ' + labels[side] + ' · ' + trial.outcome + ' →'
  replay.onclick = () => choose(i, side)
  if (!initial) {
    result.textContent = 'Time comparison withheld.'
    gate.textContent = report.program
      ? 'Several conditions changed. Retrain on the same hazards to compare controllers.'
      : report.verified
        ? 'Rerun the paired tests to check matching starts and repeats.'
        : decision.reason
    return
  }

  const chart = get('.whCostChart')
  chart.innerHTML = labels
    .map(
      () => `<div class="whCostRow">
    <div class="whMission"><b></b><span></span></div>
    <div class="whCostBar" aria-hidden="true"><i></i><i></i></div><small></small>
  </div>`
    )
    .join('')
  const rows = [...chart.children]
  const input = get('#routeRecovery')
  const resetMatters = initial.rows.some((r) => r.misses && r.docks)
  get('.whCostInput').hidden = !resetMatters
  gate.textContent =
    report.trainedOn != null
      ? 'Same controller in both conditions.'
      : decision.verdict +
        (decision.regression
          ? '. Early failures can make a controller look faster.'
          : resetMatters
            ? '. Reset time cannot change this verdict.'
            : '.')
  function paint(cost) {
    const max = Math.max(...cost.rows.map((r) => r.perDock ?? 0))
    input.setAttribute('aria-valuetext', input.value + ' seconds')
    get('output').textContent = input.value + ' s'
    rows.forEach((row, j) => {
      const r = cost.rows[j]
      row.querySelector('b').textContent = labels[j]
      row.querySelector('span').textContent =
        r.perDock == null ? 'No deliveries' : r.perDock.toFixed(2) + ' s / dock'
      const bar = row.querySelector('.whCostBar')
      bar.hidden = r.perDock == null
      if (!bar.hidden) {
        bar.children[0].style.width = (100 * r.seconds) / (r.docks * max) + '%'
        bar.children[1].style.width = (100 * r.reset) / (r.docks * max) + '%'
      }
      row.querySelector('small').textContent =
        r.seconds.toFixed(2) +
        ' s simulated' +
        (r.misses && r.docks ? ' + ' + r.reset + ' s reset' : '') +
        ' · ' +
        r.docks +
        '/' +
        report.before.length +
        ' docked'
    })
    result.textContent = reading(cost, labels)
  }
  input.oninput = () => paint(routeCost(report, +input.value))
  paint(initial)
}
