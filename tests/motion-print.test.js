import assert from 'node:assert/strict'
import test from 'node:test'
import { offsets, lengthLabel, printData } from '../frontend/motion-print.js'
import { atStep, levels } from '../frontend/levels.js'
import { pairedOutcomes } from '../frontend/studies.js'
import { readFileSync, existsSync } from 'node:fs'

const mjcf = '.artifacts/rl/src/mjlab_microduck/robot/microduck/robot_allcollisions_backlash.xml'
test(
  'body offsets are Euclidean and use the named MJCF origins',
  { skip: !existsSync(mjcf) },
  () => {
    const names = [
      'world',
      ...Array.from(readFileSync(mjcf, 'utf8').matchAll(/<body name="([^"]+)"/g), (m) => m[1])
    ]
    const a = { xpos: Array.from({ length: names.length * 3 }, () => 0) }
    const b = structuredClone(a)
    b.xpos[names.indexOf('trunk_base') * 3] = -0.001
    b.xpos[names.indexOf('ankle_left') * 3 + 1] = 0.002
    b.xpos.splice(names.indexOf('ankle_right') * 3, 3, 0, 0.003, -0.004)
    const measures = offsets(a, b)
    assert.deepEqual(
      measures.map((d) => d.mm),
      [1, 2, 5]
    )
    assert.deepEqual(offsets(b, a), measures)
    assert.equal(lengthLabel(2.320544595978496), '2.32 mm')
    assert.equal(lengthLabel(0.001), '<0.01 mm')
    assert.throws(() => offsets(a, { xpos: [] }), /Missing/)
  }
)
test('no motion print without a matched control', () => {
  assert.throws(() => printData({ original: {}, alternative: {}, first: 1 }), /Missing/)
  assert.throws(
    () =>
      printData({
        original: { traceHash: 'a' },
        control: { traceHash: 'b' },
        alternative: {},
        first: 1
      }),
    /Missing/
  )
})
test('only timing changes on the live playground, never a pilot or frozen study', () => {
  for (const { key, options } of levels) {
    for (const at of [50, 101, 200]) assert.deepEqual(atStep(key, at), { ...options, at })
    assert.equal(options.at, 100)
    for (const at of [49, 50.5, 201, NaN, '100']) assert.throws(() => atStep(key, at))
  }
  for (const key of ['balance', 'recovery', 'cell1', 'clean']) assert.throws(() => atStep(key, 100))
})
test('paired outcomes expose every disturbed walk once, including losses', () => {
  const rows = pairedOutcomes()
  assert.equal(rows.length, 4)
  for (const row of rows)
    assert.deepEqual(
      row.outcomes.map((o) => o.at),
      rows[0].outcomes.map((o) => o.at)
    )
  const changes = rows.flatMap((r) => r.outcomes.map((o) => o.change))
  assert.deepEqual(
    [-1, 0, 1].map((c) => changes.filter((d) => d === c).length),
    [7, 60, 13]
  )
})
