import { readMix, branchMix } from './compound-trials.js'
import { compoundInput } from './compound.js'
import { extendedOptions, referenceKey } from './push-schedule.js'
// A capsule contains an allowlisted recipe and expected evidence. Its author
// supplies no executable, trajectory, model path, worker URL or raw policy.
import { AT, END, HZ } from './contract.js'
import { horizon, LONG } from './horizon.js'
import { levelFor, atStep } from './levels.js'
import { recording, recordedBranch } from './archive.js'
import { verify, compare } from './lab-replay.js'
import { checkBalance, checkRecovery, balance, recovery } from './balance.js'
import { trial, examples, assertStudyTrace } from './studies.js'
import { matchedPair } from './paired.js'
import { verifiedMissionOptions } from './fleet.js'
import { surfaceTrial, surfaceBranch } from './surface-trials.js'
import { surfaceView, isSurface } from './surface-view.js'
import { inputEvent } from './run-physics.js'
import { checkSurfaceAt } from './run-session.js'
import { describe } from './evidence.js'
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import assets from '../backend/assets.lock.json' with { type: 'json' }

export const incidentLimit = 8192
const contract = {
  robot: assets.revision,
  physics: runtime['mujoco.wasm'][1],
  policy: runtime['velstand.onnx'][1],
  hz: HZ
}
const invalid = () => {
  throw Error('Expected an unmodified Aftermath v1 incident file.')
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const encode = (packet) => JSON.stringify(packet, null, 2) + '\n'

function studyKey({ study, policy, scenario, at, partner }) {
  return { kind: 'study', study, policy, scenario, at, paired: partner != null }
}

function studyPlan(key) {
  const index = examples.findIndex((cell) => same(studyKey(cell), key))
  if (index >= 0) return { index, ...trial(index) }
  const { study, policy, scenario, at } = key
  const cell = { study, policy, scenario, at }
  if (!same(key, studyKey(cell))) invalid()
  return { cell, ...verifiedMissionOptions(cell) }
}

// A recipe carries physical units. Study weights and settings come exclusively
// from this checkout, resolved by condition, policy and integer onset tick.
function recipeFor({ selected, surface, levelKey, original, alternative }) {
  if (selected) {
    const recipe = studyKey(selected)
    studyPlan(recipe)
    return recipe
  }
  const branch = !!alternative
  if (original.scenario === 'compound')
    return { kind: 'compound', input: compoundInput(original.identity.input), branch }
  if (surface) {
    const { at, ...setting } = surface.original.identity.event
    checkSurfaceAt(at)
    return { kind: 'surface', setting, ...(at !== AT && { at }), branch }
  }
  return {
    kind: 'lab',
    key: levelKey ?? 'clean',
    at: original.identity.at,
    ticks: horizon(original),
    branch
  }
}

function endpoint({ rows, traceHash }) {
  const { fall, x, lateral, completed } = describe(rows)
  return { hash: traceHash, fall, forwardM: x, lateralM: lateral, completed }
}

function packetFor(context) {
  const { original, control, alternative, first, pair } = context
  const recipe = recipeFor(context)
  const evidence = pair
    ? { base: endpoint(pair.base), candidate: endpoint(pair.candidate) }
    : { original: endpoint(original) }
  if (alternative) {
    Object.assign(evidence, { repeat: control.traceHash, without: endpoint(alternative), first })
  }
  return { version: 1, runtime: contract, recipe, evidence }
}

export function serializeIncident(context) {
  return encode(packetFor(context))
}

function labPlan(recipe) {
  const { key, ticks, at, branch } = recipe
  if (typeof key !== 'string' || typeof branch !== 'boolean' || ![END, LONG].includes(ticks))
    invalid()
  if (!same(recipe, { kind: 'lab', key, at, ticks, branch })) invalid()
  const level = key === 'clean' ? null : levelFor(key)
  const fixed = level === balance || level === recovery
  if (!level && (at !== AT || branch)) invalid()
  if (fixed && (at !== level.options.at || ticks !== END)) invalid()
  const options = !level ? {} : fixed ? level.options : atStep(key, at)
  const prefix = ticks === LONG ? 'long-' : ''
  return {
    level,
    scenario: level?.scenario ?? 'clean',
    key: prefix + key,
    clean: prefix + referenceKey(key, level?.cleanKey, ticks === LONG),
    options: ticks === LONG ? extendedOptions(level?.scenario, options) : options
  }
}

function validHash(hash) {
  return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)
}

// Fail on unknown versions, unexpected fields, duplicate keys and malformed
// numbers before loading any model. Canonical formatting is part of v1.
function parse(text) {
  if (
    typeof text !== 'string' ||
    text.length > incidentLimit ||
    new TextEncoder().encode(text).length > incidentLimit
  )
    invalid()
  let packet
  try {
    packet = JSON.parse(text)
  } catch {
    invalid()
  }
  const { recipe, evidence } = packet ?? {}
  if (!recipe || !evidence || packet.version !== 1 || !same(packet.runtime, contract)) invalid()
  if (recipe.kind === 'study') studyPlan(recipe)
  else if (recipe.kind === 'compound') {
    const { input, branch } = recipe
    if (
      typeof branch !== 'boolean' ||
      !same(recipe, { kind: 'compound', input: compoundInput(input), branch })
    )
      invalid()
  } else if (recipe.kind === 'surface') {
    const { setting, branch, at = AT } = recipe
    if (
      typeof branch !== 'boolean' ||
      !same(recipe, { kind: 'surface', setting, ...(at !== AT && { at }), branch }) ||
      !isSurface(setting?.kind)
    )
      invalid()
    checkSurfaceAt(at)
    inputEvent(setting, at)
  } else labPlan(recipe)
  const paired = recipe.kind === 'study' && recipe.paired
  const roles = paired
    ? ['base', 'candidate']
    : recipe.branch
      ? ['original', 'without']
      : ['original']
  for (const role of roles) {
    const { hash, fall, forwardM, lateralM, completed } = evidence[role] ?? {}
    if (
      !same(evidence[role], { hash, fall, forwardM, lateralM, completed }) ||
      !validHash(hash) ||
      !(fall === null || Number.isInteger(fall)) ||
      !Number.isFinite(forwardM) ||
      !Number.isFinite(lateralM) ||
      typeof completed !== 'boolean'
    )
      invalid()
  }
  if (recipe.branch) {
    if (evidence.repeat !== evidence.original.hash || !Number.isInteger(evidence.first)) invalid()
    roles.push('repeat', 'first')
  }
  if (
    Object.keys(evidence).length !== roles.length ||
    text !== encode({ version: 1, runtime: contract, recipe, evidence })
  )
    invalid()
  return packet
}

async function reproduce(recipe, { archive, log, simulate }) {
  const source = archive ? 'recorded' : 'worker'
  const read = (scenario, key, options) =>
    archive ? recording(archive, key) : simulate(log, scenario, options).then(verify)

  if (recipe.kind === 'compound') {
    const send = (request) => simulate(log, 'run', request)
    const original = await readMix(archive, send, recipe.input)
    const proof = recipe.branch ? await branchMix(archive, send, original) : {}
    return { original, compound: recipe.input, ...proof, log, source }
  }
  if (recipe.kind === 'surface') {
    const send = (request) => simulate(log, 'run', request)
    const original = await surfaceTrial(archive, send, recipe.setting, recipe.at)
    const tape = recipe.branch ? await surfaceBranch(archive, send, original) : { original }
    return surfaceView(tape, log, source)
  }
  if (recipe.kind === 'study') {
    const { index, cell, options, expectedHash } = studyPlan(recipe)
    if (index == null && archive) throw Error('This fleet mission requires the live lab.')
    const original = await read(cell.scenario, 'cell' + index, options)
    if (index != null) assertStudyTrace(index, original)
    else if (original.traceHash !== expectedHash)
      throw Error('Fleet mission differs from its study.')
    let pair
    if (cell.partner != null) {
      const peer = trial(cell.partner)
      const other = await read(peer.cell.scenario, 'cell' + cell.partner, peer.options)
      const records = { [cell.policy]: original, [peer.cell.policy]: other }
      pair = matchedPair(index, records.base, records.candidate)
    }
    return { original, pair, selected: cell, source, log }
  }

  const { level, scenario, key, clean, options } = labPlan(recipe)
  if (archive && level && level !== balance && level !== recovery && recipe.at !== AT)
    throw Error('Custom timing requires the live lab.')
  const original = await read(scenario, key, options)
  if (
    original.scenario !== scenario ||
    original.identity.at !== recipe.at ||
    horizon(original) !== recipe.ticks ||
    original.identity.weights !== null ||
    Object.entries(options).some(([field, value]) => original.identity[field] !== value)
  )
    throw Error('The walk differs from the requested setting.')
  const context = { original, levelKey: level?.key, source, log }
  if (recipe.branch) {
    if (archive) Object.assign(context, await recordedBranch(archive, original, key, clean))
    else {
      const control = await read(scenario, key, options)
      if (control.traceHash !== original.traceHash) throw Error('Unchanged run failed.')
      const alternative = await simulate(log, 'clean', options)
      const first = await compare(original, control, alternative)
      Object.assign(context, { control, alternative, first })
    }
  }
  if (level === balance) checkBalance(context)
  if (level === recovery) checkRecovery(context)
  return context
}

export async function replayIncident(text, services) {
  const { recipe } = parse(text)
  const run = () => reproduce(recipe, services)
  const context = services.log ? await services.log.measure('incident.replay', run) : await run()
  if (serializeIncident(context) !== text)
    throw Error('The replay differs from the file. Check the simulator version and evidence.')
  const result = describe(context.original.rows)
  const tick =
    context.pair?.start ??
    context.first ??
    result.fall ??
    (result.completed ? result.peak.tick : horizon(context.original))
  return { context, tick }
}
