import test from 'node:test'
import assert from 'node:assert/strict'
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeArtifact } from '../experiments/write-artifact.js'

test('a verifier with an open archive never sees a replacement mid-read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aftermath-trials-'))
  const file = join(dir, 'trials.json')
  try {
    writeArtifact(file, '[1]')
    const reader = openSync(file, 'r')
    try {
      writeArtifact(file, '[2]')
      assert.equal(readFileSync(reader, 'utf8'), '[1]')
      assert.throws(() => writeArtifact(file, null), TypeError)
      assert.equal(readFileSync(file, 'utf8'), '[2]')
      assert.deepEqual(readdirSync(dir), ['trials.json'])
    } finally {
      closeSync(reader)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
