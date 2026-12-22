import { pairSummary, docked, pairLabels } from './warehouse-pairs.js'
// Route desks are projections of one completed experiment. They must never
// look up the walk engine's current incident or the published study.
import { HZ } from './contract.js'

import { seconds } from './warehouse-format.js'

// Counts in this strip are practice attempts, never delivery tests. Select
// the actual winner in the existing replay instead of creating another clock.
function roundStrip(epochs) {
  const buttons = epochs.map(({ epoch, trials, reward }, i) => {
    const best = trials.findIndex((t) => t.reward === reward)
    const t = trials[best]
    const outcome = docked(t) ? seconds(t.tick) : t.outcome
    return `<button data-winner="${i * 4 + best}" aria-label="R${epoch} ${trials.filter(docked).length}/4 · Replay round ${epoch} winner · ${outcome} · ${trials.filter(docked).length} of 4 docked">
      R${epoch}<span>${trials.map((trial, j) => `<i data-dock="${docked(trial)}" data-best="${j === best}"></i>`).join('')}</span>
      <b>${trials.filter(docked).length}/4</b></button>`
  })
  return `<div class="whRoundStrip">${buttons.join('')}</div>`
}

const glyphs = {
  mission: 'M3 5h18v14H3z M6 12h3l2-4 3 8 2-4h2',
  epochs: 'M3 6h18M3 12h18M3 18h18M8 4v4m8 2v4m-6 2v4',
  tests: 'M4 4h16v16H4zM8 9l2 2 5-5M8 15h8',
  design: 'M3 19h18M6 15v-4m6 4V4m6 11V8'
}
const rooms = [
  ['mission', 'Black box', 'How did this run end?'],
  ['epochs', 'Policy lab', 'What did training change?'],
  ['tests', 'Mission control', 'Which settings should we keep?'],
  ['design', 'Design space', 'What does a miss cost?']
]

export const desks = rooms
  .map(
    ([key, title, prompt]) => `
  <button data-pane="${key}" ${key === 'mission' ? 'id="pathRelease"' : ''}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${glyphs[key]}"/></svg>
    <span><b>${title}</b><small>${prompt}</small></span>
  </button>`
  )
  .join('')

const pace = (policy) => +(100 * policy.speed).toFixed(1) + ' cm/s'
const gain = (policy) => +policy.gain.toFixed(3) + ' /s'
function trainingGuide(report) {
  const { epochs } = report
  const { prior, next, count, valid, lost, gained } = pairSummary(report)
  const [original, candidate] = pairLabels(report)
  const attempts = epochs.flatMap((e) => e.trials)
  const finished = attempts.filter(docked).length
  const result =
    valid && report.verified && !report.program
      ? `${original} docked ${prior}/${count} · ${candidate} docked ${next}/${count}. ${gained.length} gained, ${lost.length} lost.`
      : 'Comparison withheld. Inspect the runs individually.'

  const rows = epochs.map(({ trials, epoch, reward }) => {
    const docks = trials.filter((t) => t.outcome === 'Docked').length
    const average = trials.reduce((sum, t) => sum + t.reward, 0) / trials.length
    return `<tr><th scope="row">${epoch}</th><td>${docks}/${trials.length}</td><td>${average.toFixed(2)}</td><td>${reward.toFixed(2)}</td></tr>`
  })
  return `<button type="button" id="trainingExplain" popovertarget="trainingReport">Training scores &amp; sensor inputs ↗</button>
    <section id="trainingReport" popover aria-labelledby="trainingTitle">
      <div class="whMission"><strong id="trainingTitle">What did training achieve?</strong>
        <button type="button" autofocus popovertarget="trainingReport" popovertargetaction="hide">Close</button>
      </div>
      <div class="whReportColumns">
        <div><h4>Practice · ${finished} of ${attempts.length} docked</h4>
          <table><caption>Scores by round</caption><thead><tr><th>Round</th><th>Docks</th><th>Mean</th><th>Best</th></tr></thead><tbody>${rows.join('')}</tbody></table>
          <p>${finished ? 'Noise changes between rounds. Compare scores within a round.' : 'Every attempt missed. The best score ranks failed attempts, even if it rises.'}</p>
          <h4>Separate route test</h4><p>${result}</p>
          <p>Open Route fleet to inspect the paths. A practice score cannot authorize a switch.</p>
        </div>
        <div><h4>What the policy learns</h4>
          <p>Each round tries four combinations of cruise speed and steering gain with the same tracker noise. The two best scores guide the next search. The final winner is frozen for testing.</p>
          <p>This form of reinforcement learning is called cross-entropy policy search. The walking network stays fixed.</p>
          <h4>How points work</h4>
          <p>Docking earns 100 points minus two per second. An 8 s delivery earns 84 points.</p>
          <p>A miss earns progress points minus a distance penalty. A fall, exit or zone entry costs 15 more points. See the scoring formula in Policy lab.</p>
        </div>
        <div><h4>What the robot senses</h4>${sensorGuide}</div>
      </div>
    </section>`
}

const sensorGuide = `
  <p><b>Navigation · 25 Hz</b> A simulated overhead tracker reads two tags to estimate position and heading. It assumes continuous visibility with noisy measurements. The navigator uses the next waypoint to request speed and turning.</p>
  <p><b>Walking · 50 Hz</b> The fixed walking network uses those commands, inertial readings, joint positions and speeds, and action history to command 14 motors. Physics advances at 200 Hz.</p>
  <p><b>Camera views</b> show the replay. No images or depth readings train this policy. The simulator independently checks the actual position to score docking and zone entry.</p>
  <p>Open Sensors &amp; motors to trace the selected run.</p>
`

export function policySummary(report) {
  const { initial, policy, trainedOn, startingFault, epochs, fleet } = report
  if (trainedOn)
    return `<h4>Same controller, new hazard test</h4>
    <p>No training ran in this challenge. The saved controller still requests ${pace(policy)} with steering gain ${gain(policy)}.</p>
    <p>Retraining keeps these hazards in place and tries new settings.</p><details><summary>What does the robot sense?</summary>${sensorGuide}</details>`
  const first = startingFault ? 'Saved' : 'Starting'
  return `<h4>What training changed</h4>
    <div class="whLearnGrid"><span></span><span>${first}</span><span>Final winner</span>
    <span>Cruise</span><b>${pace(initial)}</b><b>${pace(policy)}</b>
    <span>Turn gain</span><b>${gain(initial)}</b><b>${gain(policy)}</b></div>
    <p class="whChecks">Practice docks · Pick a round to replay its winner</p>
    ${roundStrip(epochs)}
    <p id="pathLearning" class="whChecks" role="status"></p>
    <p>${epochs.length * 4} practice runs tuned speed and steering. The 14-motor walking network stayed fixed.</p>
    ${fleet ? '<p>These are the original ' + (fleet.recordedTraining ? 'recorded' : 'live') + ' practice runs. The wider route test did not retrain the controller.</p>' : ''}
    ${trainingGuide(report)}`
}

// These are individual simulations. Keep reward and test verdicts in
// separate views, particularly when all four attempts miss the goal.
export function roundReading({ trials, epoch, reward }, index) {
  const trial = trials[index]
  const best = trials.findIndex((t) => t.reward === reward)
  const outcome = trial.outcome
  const scoring =
    outcome === 'Docked'
      ? `100 − 2 × ${(trial.tick / HZ).toFixed(2)} s = ${trial.reward.toFixed(2)} points.`
      : `${trial.reward.toFixed(2)} points for progress and distance${outcome === 'Timeout' ? '.' : ', including a 15-point penalty.'}`
  const leader = best === index ? 'Highest score' : 'Trial ' + (best + 1) + ' scored highest'
  return (
    `Round ${epoch} · Trial ${index + 1} · ${outcome} at ${(trial.tick / HZ).toFixed(2)} s. ${scoring} ${leader}.` +
    (trials[best].outcome !== 'Docked' ? ' Even the winner missed the dock.' : '')
  )
}

export function deliveryGate(report, labels) {
  const prefix = report.trainedOn
    ? 'Same settings, different hazards.'
    : 'Both controllers face the same route and tracker noise.'
  const { repeats, valid, gained, lost } = pairSummary(report)
  const gains = gained.length,
    losses = lost.length
  const summary =
    report.verified && valid && (gains || losses)
      ? '<p>' +
        labels[1] +
        ' gained ' +
        gains +
        ' and lost ' +
        losses +
        ' deliveries across ' +
        report.after.length +
        ' pairs.</p>'
      : ''
  const reason =
    !report.verified || !valid
      ? 'A switch needs a verified comparison.'
      : report.trainedOn
        ? 'A challenge cannot promote a controller.'
        : 'Switch only with 20/20 docks, extra finishes and no new falls, exits or zone crossings.'
  return `<h4>${labels[0]} vs ${labels[1].toLowerCase()}</h4>
    ${summary || '<p>' + prefix + '</p>'}
    <details class="whChecks"><summary>${valid ? repeats + ' of ' + repeats + ' repeats matched' : 'Repeat check incomplete'} · Criteria</summary>
    <p>${summary ? prefix + ' ' : ''}${reason}</p></details>`
}
