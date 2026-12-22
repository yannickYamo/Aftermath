import test from 'node:test'
import assert from 'node:assert/strict'
import { plotData, drawing, formatted, readings } from '../frontend/telemetry.js'
import { graphFile } from '../frontend/graph-file.js'
import { END, HZ } from '../frontend/contract.js'
import { cellSummary } from '../frontend/study.js'
import { examples } from '../frontend/studies.js'

function trace(scenario, at, hash, drift) {
  return {
    scenario,
    identity: { at, friction: 0.05 },
    traceHash: hash.repeat(64),
    rows: Array.from({ length: END + 1 }, (_, tick) => ({
      tick,
      tilt: tick > at ? Math.PI / 3 : 0,
      qpos: [1 - tick / 1000, tick > at ? drift : 0]
    }))
  }
}
const original = trace('slip', 100, 'a', -0.20014)
const alternative = trace('clean', 100, 'b', 0.02)
const example = { original, alternative, source: 'recorded' }

test('signal readouts use degrees, absolute drift and signed forward displacement from reset', () => {
  const side = plotData(example, 'side', false)
  assert.deepEqual(side.labels, ['Slick floor', 'Normal grip'])
  assert.equal(formatted(side.signal, side.lines[0][101]), '20.014 cm')
  assert.equal(formatted(side.signal, side.lines[1][101]), '2.0 cm')
  const travel = plotData(example, 'travel', false)
  assert.equal(travel.lines[0][0], 0)
  assert.equal(formatted(travel.signal, travel.lines[0][END]), '-30.0 cm')
  const tilt = plotData(example, 'tilt', false)
  assert.equal(formatted(tilt.signal, tilt.lines[0][101]), '60.0°')
})

test('the cursor and SVG distinguish small changes without inventing a pre-fork gap', () => {
  const data = plotData(example, 'tilt', false)
  assert.deepEqual(readings(data, 100), ['0.0°', '0.0°'])
  data.lines[0][101] = 2.26
  data.lines[1][101] = 2.34
  assert.deepEqual(readings(data, 101), ['2.26°', '2.34°'])
  const svg = graphFile({ context: example, data, tick: 101 })
  assert.match(svg, /Slick floor · 2.26°/)
  assert.match(svg, /Normal grip · 2.34°/)
  const travel = plotData(example, 'travel', false)
  travel.lines[0][120] = 24.18925835416454
  travel.lines[1][120] = 24.189485131959295
  assert.deepEqual(readings(travel, 120), ['24.1893 cm', '24.1895 cm'])
})

test('study exports distinguish identical clean traces by study and controller', () => {
  const clean = examples.filter((c) => c.scenario === 'clean')
  const captions = clean.map((selected) => {
    const context = { selected, original: alternative }
    const svg = graphFile({ context, data: plotData(context, 'tilt', false), tick: 0 })
    return svg.match(/<desc>(.*?)<\/desc>/)[1]
  })
  assert.equal(new Set(captions).size, 7)
  assert.ok(captions.some((s) => s.includes('Moderate study · Update controller')))
  assert.ok(captions.some((s) => s.includes('Severe study · Prior controller')))
})

test('the map labels the completion interval separately from the fall count', () => {
  const base = examples.filter(
    (c) => c.study === 'moderate' && c.policy === 'base' && c.partner == null
  )
  assert.match(
    cellSummary(base.find((c) => c.scenario === 'combined')),
    /19\/20 completed · 95% completion interval 76–99% · 0 falls/
  )
  assert.match(
    cellSummary(base.find((c) => c.scenario === 'clean')),
    /1\/1 completed · Single run · 0 falls/
  )
})

test('timeline covers all samples and draws the limit above the grid at phone and desktop widths', () => {
  for (const key of ['side', 'travel', 'tilt']) {
    const data = plotData(example, key, false)
    for (const width of [286, 390, 840, 1060]) {
      const { markup, x, y } = drawing(data, width)
      assert.equal(x(0), 38)
      assert.equal(x(END), width - 14)
      assert.ok(markup.includes('Slick floor · 2.00 s'))
      assert.doesNotMatch(markup, /NaN|Infinity|undefined/)
      assert.equal(markup.match(/<circle/g).length, 2)
      if (key === 'side')
        assert.ok(markup.indexOf('class="boundary"') > markup.lastIndexOf('class="grid"'))
      for (const line of data.lines) {
        assert.ok(line.every((v) => y(v) >= 21 && y(v) <= 83))
        assert.ok(line.every((v, i) => markup.includes(x(i) + ',' + y(v))))
      }
    }
  }
})

test('zoom retains the intervention at either end of a trial and never zooms clean runs', () => {
  for (const at of [8, 100, END - 1]) {
    const data = plotData({ original: trace('push', at, 'e', 0) }, 'side', true)
    assert.equal(data.end - data.start, HZ)
    assert.ok(data.start <= at && data.end >= at)
    assert.ok(data.start >= 0 && data.end <= END)
    assert.doesNotMatch(drawing(data, 290).markup, /NaN|undefined|Infinity/)
  }
  const clean = plotData({ original: alternative }, 'tilt', true)
  assert.equal(clean.at, null)
  assert.equal(clean.end, END)
  assert.doesNotMatch(drawing(clean, 375).markup, /class="onset"/)
})

test('paired controller switches preserve series order and scale', () => {
  const pair = { base: trace('slip', 100, 'b', 0.02), candidate: original, scale: 0.3 }
  const a = plotData({ original, pair }, 'side', false)
  const b = plotData({ original: pair.base, pair }, 'side', false)
  assert.deepEqual(a.labels, ['Current', 'Update'])
  assert.equal(a.active, 1)
  assert.equal(b.active, 0)
  assert.deepEqual(a.lines, b.lines)
  assert.deepEqual(a.ticks, b.ticks)
  assert.equal(drawing(a, 600).markup, drawing(b, 600).markup)
})

test('graph export binds its visible window, cursor and both digests without embedding executable content', () => {
  const data = plotData(example, 'side', true)
  const snapshot = { context: example, data, tick: 105 }
  const xml = graphFile(snapshot)
  assert.ok(xml.includes(original.traceHash) && xml.includes(alternative.traceHash))
  assert.ok(xml.includes('translate(' + drawing(data, 874).x(105) + ' 0)'))
  assert.match(xml, /2.10 s/)
  assert.match(xml, /Slick floor · 20.014 cm/)
  assert.match(xml, /Normal grip · 2.0 cm/)
  assert.doesNotMatch(xml, /<script|<image|href=|NaN|undefined|Infinity/)
  assert.throws(
    () => graphFile({ ...snapshot, context: { original: { ...original, traceHash: 'bad' } } }),
    /digest/
  )
})

test('the split marker is bound to physical divergence across scales and exports', () => {
  for (const first of [101, 102]) {
    const context = { ...example, first }
    for (const zoom of [true, false]) {
      const data = plotData(context, 'travel', zoom)
      for (const width of [266, 286, 390, 840, 1060]) {
        const { markup, x } = drawing(data, width)
        assert.ok(markup.includes('class="fork" d="M' + x(first) + ' 16V'))
        const labels = [...markup.matchAll(/class="(?:annotation|forkLabel)" x="([\d.]+)"/g)].map(
          (m) => Number(m[1])
        )
        assert.equal(labels.length, 2)
        assert.ok(labels[0] >= 60 && labels[1] - labels[0] >= 110 && labels[1] <= width - 49)
      }
      assert.ok(
        graphFile({ context, data, tick: first }).includes(
          'Split · ' + (first / HZ).toFixed(2) + ' s'
        )
      )
    }
  }
  for (const context of [
    { original },
    { original, pair: { base: original, candidate: alternative }, first: 101 }
  ]) {
    assert.doesNotMatch(drawing(plotData(context, 'tilt', false), 390).markup, /forkLabel/)
  }
})

test('a multi-signal export uses full traces at one instant even from a zoomed view', () => {
  const context = { ...example, first: 101 }
  const xml = graphFile({ context, data: plotData(context, 'side', true), tick: 130 }, 'motion')
  assert.equal(xml.match(/class="cursor"/g).length, 3)
  assert.equal(xml.match(/class="fork"/g).length, 3)
  assert.equal(xml.match(/class="series/g).length, 6)
  assert.equal(xml.match(/class="forkLabel"/g).length, 1)
  const transform = drawing(plotData(context, 'tilt', false), 874).x(130)
  assert.equal(xml.split('translate(' + transform + ' 0)').length, 4)
  assert.match(xml, /60.0°[\s\S]*-13.0 cm[\s\S]*20.014 cm/)
  assert.doesNotMatch(xml, /undefined|NaN|<script|<image|href=/)
  assert.throws(
    () =>
      graphFile(
        { context: { original }, data: plotData({ original }, 'tilt', false), tick: 0 },
        'motion'
      ),
    /comparison/
  )
})

test('the request shows the last issued speed through the final interval, ignoring the terminal observation', () => {
  const a = trace('delay', 158, 'c', 0.1)
  const b = trace('delay', 158, 'd', 0.1)
  for (const r of [...a.rows, ...b.rows]) r.obs = { 48: r.tick === END ? 99 : 0.2 }
  b.rows[END - 1].obs[48] = 0.125
  const data = plotData({ original: b, pair: { base: a, candidate: b } }, 'speed', false)
  assert.equal(data.signal.hold, true)
  assert.deepEqual(readings(data, END), ['20.0 cm/s', '12.5 cm/s'])
  assert.deepEqual(readings(data, END - 1), readings(data, END))
  assert.equal(data.ticks.at(-1), 20)
  assert.ok(!drawing(data, 286, 83, END).markup.includes('NaN'))
})
