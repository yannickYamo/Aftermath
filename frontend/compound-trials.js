import { recording, recordedBranch } from './archive.js'
import { exampleKey } from './mixes.js'
import { verifyCompoundOriginal, verifyCompoundPair } from './compound.js'

// Reopened incident files and the builder use the same trust boundary.
// Even an intact recording is wrong if it answers a different question.
export async function readMix(archive, send, input) {
  const original = archive
    ? await recording(archive, exampleKey(input))
    : await verifyCompoundOriginal(await send({ op: 'compound', input }))
  if (JSON.stringify(original.identity.input) !== JSON.stringify(input))
    throw Error('The simulated conditions differ from the request')
  return original
}

export async function branchMix(archive, send, original) {
  const input = original.identity.input
  if (archive) {
    const key = exampleKey(input)
    return recordedBranch(archive, original, key, key + '-without')
  }
  const { control, alternative } = await send({ op: 'compound-branch', input })
  const first = await verifyCompoundPair(original, control, alternative)
  return { control, alternative, first }
}
