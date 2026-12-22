import { randomUUID } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'

// A trial archive is hundreds of MB. A concurrent verifier must see either
// the prior complete recording or the next one, even if evaluation fails.
export function writeArtifact(target, data) {
  const pending = target + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(pending, data, { flag: 'wx' })
    renameSync(pending, target)
  } finally {
    rmSync(pending, { force: true })
  }
}
