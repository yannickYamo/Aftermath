import test from 'node:test'
import assert from 'node:assert/strict'
import { scopeFile } from '../frontend/graph-file.js'
import { scopeWindow, scopePlot, scopePeak } from '../frontend/scope.js'

test('scope zoom anchors its pointer and clamps panning to the measured interval', () => {
  assert.deepEqual(scopeWindow(600, 300, 150, 0.25), [75, 375])
  assert.deepEqual(scopeWindow(300, 600, 270, 0.9), [0, 300])
  assert.deepEqual(scopeWindow(600, 0.2, 101, 0.5), [96, 106])
  assert.deepEqual(scopeWindow(600, 300, 0, 0.5), [0, 300])
  assert.deepEqual(scopeWindow(600, 100, 600, 0.5), [500, 600])
})

test('scope reports the first synchronized maximum gap, independent of the absolute peaks', () => {
  assert.deepEqual(
    scopePeak([
      [1, 10, 6, 0],
      [1, 9, 2, 4]
    ]),
    { tick: 2, value: 4 }
  )
  assert.deepEqual(scopePeak([[-5, -1, 0, 4]]), { tick: 3, value: 4 })
})

test('scope zoom preserves calibration, both traces, start and split markers and signed samples', () => {
  const data = {
    at: 100,
    first: 101,
    event: 'Slick floor',
    signal: { name: 'Forward travel', unit: ' cm', limit: 45, note: 'Finish at 45 cm or more' },
    lines: [
      Array.from({ length: 601 }, (_, i) => i / 10),
      Array.from({ length: 601 }, (_, i) => (i > 100 ? -i / 10 : i / 10))
    ]
  }
  for (const width of [240, 390, 880, 1440]) {
    const full = scopePlot(data, [0, 600], width, 300)
    const zoom = scopePlot(data, [90, 140], width, 300)
    const late = scopePlot(data, [300, 550], width, 300)
    assert.equal(full.y(-60), zoom.y(-60))
    assert.equal(full.y(60), zoom.y(60))
    assert.ok(full.y(-60) > full.y(60))
    assert.equal(zoom.fraction(zoom.x(115)), 0.5)
    assert.equal(zoom.fraction(0), 0)
    assert.equal(zoom.fraction(width), 1)
    for (const { markup } of [full, zoom, late]) {
      assert.doesNotMatch(markup, /NaN|Infinity|undefined/)
      assert.equal(markup.match(/<polyline/g).length, 2)
      assert.match(markup, /scopeBoundary/)
    }
    assert.match(zoom.markup, /scopeOnset/)
    assert.match(zoom.markup, /scopeSplit/)
    assert.doesNotMatch(late.markup, /scopeSplit|scopeOnset/)
  }
})

test('held requests have vertical steps and flat trials do not invent an event', () => {
  const { markup, x, y } = scopePlot(
    {
      at: null,
      signal: { name: 'Requested speed', unit: ' cm/s', hold: true },
      lines: [[20, 10, 10]]
    },
    [0, 2],
    680,
    320
  )
  assert.ok(markup.includes(x(1) + ',' + y(20) + ' ' + x(1) + ',' + y(10)))
  assert.doesNotMatch(markup, /scopeBoundary|scopeOnset|scopeSplit|scopeBand/)
  const flat = scopePlot(
    { at: null, signal: { name: 'Trunk tilt', unit: '°' }, lines: [[0, 0, 0]] },
    [0, 2],
    260,
    225
  )
  assert.doesNotMatch(flat.markup, /NaN|Infinity|undefined/)
})

test('expanded export retains only the selected samples and rejects an out-of-range cursor', () => {
  const data = {
    lines: [[0, 1, 2, 3, 4]], at: null, labels: ['Original'], event: 'Walking trial',
    signal: { name: 'Trunk tilt', unit: '°', note: 'Tilt' }
  }
  const original = {
    scenario: 'clean', identity: {}, traceHash: 'a'.repeat(64),
    rows: data.lines[0].map((v) => ({ qpos: [v, 0], tilt: v / 100 }))
  }
  const snapshot = { data, tick: 2, context: { original }, windowTicks: [1, 3] }
  const svg = scopeFile(snapshot)
  assert.equal(svg.match(/points="([^"]+)"/)[1].split(' ').length, 3)
  assert.match(svg, /0.02 s – 0.06 s/)
  assert.match(svg, /Cursor · 0.04 s/)
  assert.doesNotMatch(svg, /NaN|undefined|<script/)
  assert.throws(() => scopeFile({ ...snapshot, tick: 0 }), /window/)
})
