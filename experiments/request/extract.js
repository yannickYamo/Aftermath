// Emit only the measured series needed by the offline reader and paper.
// Bind them to full private triplets instead of shipping body or model data.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import report from '../../reports/requests.json' with { type: 'json' }

const compact = ({ record, issued }, expected) => {
  assert.equal(record.traceHash, expected.traceHash)
  return {
    traceHash: record.traceHash,
    fallAt: expected.fallAt,
    tiltRad: record.rows.map((r) => r.tilt),
    issuedMps: issued
  }
}
const curves = []
const ledger = [
  [
    'cohort',
    'lag_tick',
    'fork_tick',
    'action_tick',
    'target_tick',
    'motion_tick',
    'original_fall_tick',
    'override_fall_tick',
    'original_completed',
    'override_completed',
    'original_x_m',
    'override_x_m',
    'original_y_m',
    'override_y_m',
    'triplet_sha256'
  ]
]
for (const row of report.rows) {
  const { cohort, at, fork, first, artifactSha256, original: a, alternative: b } = row
  const raw = readFileSync('.artifacts/requests/' + cohort + '-' + at + '.json')
  assert.equal(createHash('sha256').update(raw).digest('hex'), artifactSha256)
  const data = JSON.parse(raw)
  if (cohort === 'discovery') {
    curves.push({
      at,
      fork,
      first,
      artifactSha256,
      original: compact(data.original, a),
      alternative: compact(data.alternative, b)
    })
  }
  ledger.push([
    cohort,
    at,
    fork,
    row.action,
    row.target,
    first,
    a.fallAt,
    b.fallAt,
    +a.success,
    +b.success,
    a.x,
    b.x,
    a.y,
    b.y,
    artifactSha256
  ])
}
for (const [file, content] of [
  ['reports/request-curves.json', JSON.stringify(curves) + '\n'],
  ['reports/requests.csv', ledger.map((r) => r.join(',')).join('\n') + '\n']
]) {
  if (process.argv.includes('--check'))
    assert.equal(readFileSync(file, 'utf8'), content, 'Stale evidence: ' + file)
  else writeFileSync(file, content)
}
