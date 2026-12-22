import { recording, recordedBranch } from './archive.js'
import { AT } from './contract.js'
import { inputEvent } from './run-physics.js'
import { checkSurfaceAt, checkSurfaceIdentity, verifyRunOriginal, verifyRunPair } from './run-session.js'

export const surfacePresets = [
  { key: 'sticky-light', label: '0.5 N', input: { kind: 'sticky', adhesionN: 0.5 } },
  { key: 'sticky', label: '4 N', input: { kind: 'sticky', adhesionN: 4 } },
  { key: 'sticky-strong', label: '8 N', input: { kind: 'sticky', adhesionN: 8 } },
  { key: 'platform', label: 'Y +40 · Z +15 mm', input: { kind: 'platform', yMm: 40, zMm: 15 } },
  { key: 'platform-side', label: 'Y −60 · Z 0 mm', input: { kind: 'platform', yMm: -60, zMm: 0 } },
  { key: 'platform-drop', label: 'Y 0 · Z −30 mm', input: { kind: 'platform', yMm: 0, zMm: -30 } }
]

// Validate before normalizing key order. The event, including key order,
// is part of the trace digest shared with the streaming simulator.
function settings(input) {
  const event = inputEvent(input, AT)
  if (event.kind === 'sticky') return { kind: event.kind, adhesionN: event.adhesionN }
  if (event.kind === 'platform') return { kind: event.kind, yMm: event.yMm, zMm: event.zMm }
  throw Error('Choose a sticky floor or a moving platform.')
}

function recordedKey(input) {
  const preset = surfacePresets.find((p) => JSON.stringify(p.input) === JSON.stringify(input))
  if (!preset) throw Error('This setting requires live simulation.')
  return preset.key
}

export async function surfaceTrial(archive, send, input, at = AT) {
  checkSurfaceAt(at)
  if (archive && at !== AT) throw Error('Custom timing requires the live lab.')
  const request = settings(input)
  const original = archive
    ? await recording(archive, recordedKey(request))
    : await send({ op: 'surface', input: request, at })
  if (JSON.stringify(original.identity.event) !== JSON.stringify({ ...request, at }))
    throw Error('The surface recording does not match the requested setting.')
  checkSurfaceIdentity(original.identity)
  if (!archive) await verifyRunOriginal(original)
  return original
}

export async function surfaceBranch(archive, send, original) {
  const { at, ...input } = original.identity.event
  checkSurfaceIdentity(original.identity)
  if (archive && at !== AT) throw Error('Custom timing requires the live lab.')
  const request = settings(input)
  if (archive) {
    const key = recordedKey(request)
    return { original, ...await recordedBranch(archive, original, key, key + '-clean') }
  }
  const { control, alternative } = await send({ op: 'surface-branch', input: request, at })
  const first = await verifyRunPair(original, control, alternative)
  return { original, control, alternative, first }
}
