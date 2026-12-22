import { sampleTick, schedule } from './faults.js'
import { verifyCompoundOriginal, verifyCompoundPair } from './compound.js'
// A diagnostic suggestion can select a supported fact. It cannot supply
// display prose, code, units, a field path or a new measurement.
import { surfaceView } from './surface-view.js'
import { verifyRunOriginal, verifyRunPair } from './run-session.js'
import { HZ } from './contract.js'
import { compare, verify } from './lab-replay.js'
import { motionMetrics, horizon } from './horizon.js'

const fields = ['code', 'tick', 'originalHash', 'alternativeHash', 'value', 'reference']
const outcome = {
  fall: 'fell',
  pass: 'finished on course',
  miss: 'missed the goal'
}

function result(record, motion) {
  if (motion.fallTick !== null) return 'fall'
  return motion.forwardM >= 0.45 && Math.abs(record.rows.at(-1).qpos[1]) < 0.2 ? 'pass' : 'miss'
}

function label({ code, value, reference }) {
  const pair = (format) =>
    reference === null ? format(value) : format(value) + ' vs ' + format(reference)
  switch (code) {
    case 'adhesion':
      return 'Peak pull per foot · ' + pair((n) => n + ' N')
    case 'deckY':
    case 'deckZ':
      return 'Platform ' + code.at(-1) + ' · ' + pair((n) => Math.round(n * 1000) + ' mm')
    case 'force':
      return 'Push force · ' + pair((n) => n + ' N')
    case 'contact':
      return 'Foot friction · ' + pair((n) => n.toFixed(2))
    case 'source':
      return 'Sensor time · ' + pair((n) => (n / HZ).toFixed(2) + ' s')
    case 'lean':
      return 'Sustained lean · ' + pair((n) => ((n * 180) / Math.PI).toFixed(1) + '°')
    case 'finish':
      return (
        'Original ' +
        outcome[value] +
        (reference === null ? '' : ' · Alternative ' + outcome[reference])
      )
    default:
      throw Error('Unknown evidence type')
  }
}

// UI path only. The caller has already run verify() or compare() on these
// exact objects. A compact closed set keeps review independent of wording.
export function recordedClaims({ original, control, alternative, first }) {
  const { rows, identity, scenario, traceHash } = original
  const END = horizon(original)
  if (
    !traceHash ||
    !!alternative !== !!control ||
    (alternative &&
      (control.traceHash !== traceHash ||
        !alternative.traceHash ||
        !Number.isInteger(first) ||
        first <= identity.at ||
        first > END))
  )
    throw Error('Missing matched evidence')
  const claims = []
  function add(code, tick, measure) {
    const value = measure(original)
    const reference = alternative ? measure(alternative) : null
    if (
      code !== 'finish' &&
      (!Number.isFinite(value) || (alternative && !Number.isFinite(reference)))
    )
      throw Error('Missing measurement')
    claims.push(
      Object.freeze({
        code,
        tick,
        originalHash: traceHash,
        alternativeHash: alternative?.traceHash ?? null,
        value,
        reference
      })
    )
  }
  const { at } = identity
  const inputs = scenario === 'compound' ? identity.input.events.map((e) => e.kind) : [scenario]
  for (const kind of inputs) {
    if (kind === 'push') {
      add('force', at, (r) => r.rows[at].force)
      const second = identity.secondAt
      if (second != null) add('force', second, (r) => r.rows[second].force)
    } else if (kind === 'delay') {
      const delay = identity.input?.events.find((e) => e.kind === 'delay')
      const pulses = delay?.seed != null ? schedule({ ...delay, at }) : [{ at }]
      for (const { at: tick } of pulses) {
        add('source', tick, (r) => {
          const row = r.rows[tick]
          if (
            row.sensed?.length !== 34 ||
            row.sensed.some((v, i) => {
              const value = r.rows[sampleTick(row, i)]?.sensed[i]
              return (
                !Number.isFinite(v) || !Number.isFinite(value) || Math.fround(value) !== row.obs[i]
              )
            })
          )
            throw Error('Missing sensor evidence')
          return tick - row.lag
        })
      }
    } else if (kind === 'slip') {
      const contact = rows.find(
        (r) =>
          r.slick && r.contacts.length && (!alternative || alternative.rows[r.tick].contacts.length)
      )
      if (contact)
        add('contact', contact.tick, (r) =>
          scenario === 'compound'
            ? r.rows[contact.tick].contacts[0][2]
            : r.rows[contact.tick].contacts[0]
        )
    } else if (kind === 'sticky') {
      const loaded = rows.find((r) => r.adhesion.some((n) => n > 0))
      if (!loaded) throw Error('No adhesive load measured')
      add('adhesion', loaded.tick, (r) => Math.max(...r.rows[loaded.tick].adhesion))
    } else if (kind === 'platform') {
      const peak = rows.reduce((a, b) =>
        Math.hypot(...b.platform) > Math.hypot(...a.platform) ? b : a
      )
      if (!peak.platform.some(Boolean)) throw Error('No platform motion measured')
      add('deckY', peak.tick, (r) => r.rows[peak.tick].platform[0])
      add('deckZ', peak.tick, (r) => r.rows[peak.tick].platform[1])
    } else throw Error('Expected one disturbance')
  }
  const motion = motionMetrics(original)
  if (motion.lossTick !== null) add('lean', motion.lossTick, (r) => r.rows[motion.lossTick].tilt)
  add('finish', END, (r) => result(r, r === original ? motion : motionMetrics(r)))
  return Object.freeze(claims)
}

// Treat incoming JSON as a choice among locally measured claims. Return
// fresh display data from the trusted row only, never the supplied object.
export function resolveClaim(claims, candidate) {
  if (
    !candidate ||
    Object.getPrototypeOf(candidate) !== Object.prototype ||
    Reflect.ownKeys(candidate).length !== fields.length
  )
    return null
  const entries = fields.map((field) => Object.getOwnPropertyDescriptor(candidate, field))
  if (entries.some((d) => !d?.enumerable || !('value' in d))) return null
  const claim = claims.find((c) => fields.every((field, i) => c[field] === entries[i].value))
  if (!claim) return null
  return {
    tick: claim.tick,
    label: label(claim),
    kind: claim.code === 'lean' ? 'tilt' : claim.code
  }
}

// External boundary. Verify raw recordings once before reviewing any
// suggestions. Missing or invalid evidence rules out every claim.
export async function claimReviewer(context) {
  try {
    const { original, control, alternative, first } = context
    if (original.identity?.version === 'compound-1') {
      if (alternative || control || first != null) {
        if (
          !control ||
          !alternative ||
          (await verifyCompoundPair(original, control, alternative)) !== first
        )
          throw Error('Missing verified compound comparison')
      } else await verifyCompoundOriginal(original)
    } else if (original.identity?.version === 'run-1') {
      if (alternative || control || first != null) {
        if (
          !control ||
          !alternative ||
          (await verifyRunPair(original, control, alternative)) !== first
        )
          throw Error('Missing verified surface comparison')
      } else await verifyRunOriginal(original)
      context = surfaceView(context)
    } else if (alternative || control || first != null) {
      if (!control || !alternative || (await compare(original, control, alternative)) !== first)
        throw Error('Missing verified comparison')
    } else await verify(original)
    const claims = recordedClaims(context)
    return (candidate) => resolveClaim(claims, candidate)
  } catch {
    return () => null
  }
}
