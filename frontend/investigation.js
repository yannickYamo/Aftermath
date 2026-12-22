import { recordedClaims, resolveClaim } from './claims.js'

// Call only after replay verification. The terminal pose has
// no controller output. A null tick means the difference was never observed.
function firstChange(rows, reference, field) {
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i][field],
      b = reference[i][field]
    if (a.some((x, j) => x !== b[j])) return i
  }
  return null
}

export function responseTimes(original, alternative) {
  const a = original.rows,
    b = alternative.rows
  const threshold = Math.PI / 36
  let count = 0,
    tiltGap = null
  for (const row of a) {
    const delta = Math.abs(row.tilt - b[row.tick].tilt)
    if (!Number.isFinite(delta)) throw Error('Missing paired tilt')
    count = delta >= threshold ? count + 1 : 0
    if (count === 3) {
      tiltGap = row.tick - 2
      break
    }
  }
  return {
    action: firstChange(a, b, 'action'),
    target: firstChange(a, b, 'ctrl'),
    tiltGap
  }
}

const hypotheses = {
  sticky: 'A pull on the supporting foot may have changed when the next step began.',
  platform: 'Moving the support under a planted foot may have shifted the path.',
  push: 'The push may have knocked Microduck off its path.',
  delay: 'Old sensor readings may have changed how Microduck corrected its balance.',
  slip: 'The feet may have lost grip during a step.'
}

const interventions = {
  sticky: 'Removing adhesion',
  platform: 'Keeping the platform still',
  push: 'Taking away the push',
  slip: 'Restoring grip',
  delay: 'Removing the added sensor lag'
}
const alternatives = {
  sticky: 'The controller may also drift without adhesion.',
  platform: 'The same step might go off course on a stationary platform.',
  push: 'The walk might also drift sideways without a push.',
  delay: 'The gait might also be unstable with fresh measurements.',
  slip: 'This step might also be unstable on a grippy floor.'
}
const limits = {
  sticky: 'This force models contact adhesion. The response of a particular material is unknown.',
  platform: 'Removing the whole pulse cannot isolate the contribution of each axis.',
  push: 'A push at another point in the stride could have a different effect.',
  delay: 'These runs cannot identify which delayed sensor mattered most.',
  slip: 'We know the friction at contact. How far each foot slid is still unknown.'
}

export function investigation(original, before, alternative, after, context) {
  const scenario =
    original.scenario === 'compound' ? original.identity.input.remove : original.scenario
  const both = scenario === 'push' && original.identity?.secondAt != null
  const hypothesis = both ? 'Either push may have disrupted the walk.' : hypotheses[scenario]
  if (!Object.hasOwn(hypotheses, scenario)) throw Error('Expected one disturbance')
  const isolated =
    scenario === 'delay' && original.identity?.sensor && original.identity.sensor !== 'all'
  const unknown = isolated
    ? 'This tests one input group at one timing. A delay at another step may have a different effect.'
    : both
      ? 'This comparison removes both pushes together. It cannot isolate the effect of one push.'
      : limits[scenario]
  if (context && (context.original !== original || context.alternative !== alternative))
    throw Error('Evidence belongs to another investigation')
  const claims = context ? recordedClaims(context) : []
  // The final claim is computed from the full pose trace, including the
  // five-sample fall rule. Never trust a caller's outcome over the trace.
  const finish = claims.at(-1)
  const fell = finish ? finish.value === 'fall' : before.fall !== null
  const references = claims
    .filter((c) => c.code !== 'finish' || (alternative && claims.length === 2))
    .map((c) => resolveClaim(claims, c))
  if (!alternative) {
    return {
      heading: fell ? 'Why did it fall?' : 'What could explain this?',
      interpretation: hypothesis,
      rival: alternatives[scenario],
      unknown,
      references,
      caveat: 'The timing might also matter. Remove only the disturbance at this exact step.',
      events: []
    }
  }
  const { action, target, tiltGap } = responseTimes(original, alternative)
  const events = [
    [action, 'First different policy output'],
    [target, 'First different motor target'],
    [tiltGap, 'Tilt gap reached 5° for 3 samples', 'tilt']
  ]
    .filter(([tick]) => tick !== null)
    .sort(([a], [b]) => a - b)

  const otherFell = finish ? finish.reference === 'fall' : after.fall !== null
  const completed = finish ? finish.value === 'pass' : before.completed
  const otherCompleted = finish ? finish.reference === 'pass' : after.completed
  const change = both ? 'Removing both pushes' : interventions[scenario]
  let interpretation
  if (fell !== otherFell) {
    interpretation = fell
      ? `Only the disturbed walk fell. ${change} prevented the fall in this trial.`
      : `Only the replay fell. ${change} made balance worse in this trial.`
  } else if (fell) {
    interpretation = `Both walks fell. ${change} alone did not prevent the fall.`
  } else if (completed !== otherCompleted) {
    interpretation = otherCompleted
      ? `${change} let Microduck finish on course. It stayed upright both times.`
      : `${change} cost Microduck the finish. It stayed upright both times.`
  } else {
    interpretation = `${change} changed the motion. Both walks had the same task outcome.`
  }
  return {
    heading: 'How did it respond?',
    rival: otherCompleted
      ? 'The same controller finished on course without this disturbance.'
      : 'The same controller missed the goal without this disturbance.',
    unknown,
    references,
    interpretation,
    caveat: 'Samples are 20 ms apart. This comparison applies only to this simulated step.',
    events
  }
}
