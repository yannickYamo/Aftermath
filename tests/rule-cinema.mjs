// Optional DOM check, same external Happy DOM arrangement as rule-fleet.mjs.
// Physics and verification are real. Stub only the renderer and frame clock.
import assert from 'node:assert/strict'
import { setup } from '../experiments/local.js'
import { physicalPair, mountCinema } from '../frontend/rule-cinema.js'
import { testWalk, walkPair } from '../frontend/policy-lab-walk.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { paths } from '../frontend/policy-lab.js'
import fleet from '../reports/rule-fleet.json' with { type: 'json' }

const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const win = new Window()
const doc = win.document
const $ = (selector) => doc.querySelector(selector)
doc.body.innerHTML = '<figure id="policyChart"></figure>'
const { model, results } = fleet[0]
const row = results[42]
paths($('#policyChart'), row, row.at)
const host = doc.createElement('div')
$('#policyChart').append(host)
const { run } = await setup()
const records = await physicalPair(row, model, run)
let reads = 0,
  frames = [],
  stopped = 0,
  frame
const cinema = () => {
  const draw = (a, b, context) => {
    assert.equal(a.tick, b.tick)
    assert.equal(a, records.base.rows[a.tick])
    assert.equal(b, records.candidate.rows[b.tick])
    assert.equal(context.first, row.firstMotion)
    frames.push(a.tick)
  }
  draw.dispose = () => stopped++
  return draw
}
win.requestAnimationFrame = (next) => {
  frame = next
  return 1
}
win.cancelAnimationFrame = () => {
  frame = null
}
win.matchMedia = () => ({ matches: true })
const props = {
  row,
  model,
  simulate: () => assert.fail(),
  cinema,
  replay: async () => {
    reads++
    return records
  }
}
try {
  const cleanup = mountCinema(host, props)
  assert.equal(reads, 0)
  await cleanup.open()
  assert.equal($('#ruleCinemaPlay')?.textContent, 'Play', host.textContent)
  assert.equal(reads, 1)
  assert.match(host.textContent, /Requested/)
  assert.match(host.textContent, /20.0 cm\/s/)
  assert.deepEqual(frames, [row.at - 25])
  $('#ruleCinemaEvent').click()
  $('#ruleCinemaPlay').click()
  frame(0)
  frame(1000)
  assert.equal(frames.at(-1), row.at + 50)
  $('#ruleCinemaTime').value = '151'
  $('#ruleCinemaTime').oninput()
  assert.equal(frame, null)
  assert.equal(frames.at(-1), 151)
  $('#ruleCinemaEnd').click()
  assert.match(host.textContent, /Short of goal27\.1 cm.*Finished58\.4 cm/s)
  $('#ruleCinemaClose').click()
  assert.equal(stopped, 1)
  assert.equal($('#policyChart input').value, '60')
  win.matchMedia = () => ({ matches: false })
  await cleanup.open()
  assert.equal(reads, 1)
  assert.equal($('#ruleCinemaPlay').textContent, 'Pause')
  cleanup()
  cleanup()
  assert.equal(frame, null)
  assert.equal(stopped, 2)
  host.replaceChildren()
  const stale = mountCinema(host, props)
  const pending = stale.open()
  stale()
  await pending
  assert.equal($('#ruleCinemaPlay'), null)
  host.replaceChildren()
  const rejected = mountCinema(host, { ...props, row: { ...row, firstMotion: 0 } })
  await rejected.open()
  assert.match(host.textContent, /Could not verify/)
  assert.equal($('#ruleCinemaPlay'), null)
  rejected()
  const broken = mountCinema(host, {
    ...props,
    cinema() {
      const draw = () => {
        throw Error('Lost renderer')
      }
      draw.dispose = () => stopped++
      return draw
    }
  })
  await broken.open()
  assert.equal(stopped, 3)
  assert.match(host.textContent, /Unable to display/)
  broken()
  const original = await run('slip')
  const walk = await testWalk({ original }, exportSupervisor(model.gains), run)
  const actual = walkPair(walk)
  const personal = mountCinema(host, {
    ...props,
    row: walk,
    replay: async () => actual,
    cinema() {
      const draw = (a, b) => {
        assert.equal(a.tick, b.tick)
        frames.push(a.tick)
      }
      draw.dispose = () => stopped++
      return draw
    }
  })
  await personal.open()
  assert.equal(walk.base.fall, 215)
  $('#ruleCinemaFall').click()
  assert.equal(frames.at(-1), 215)
  if (walk.candidate.fall !== null && walk.candidate.fall !== walk.base.fall) {
    $('#ruleCinemaRuleFall').click()
    assert.equal(frames.at(-1), walk.candidate.fall)
  }
  assert.equal(frame, null)
  personal()
  assert.equal(stopped, 4)
  console.log(
    'Rule 3D replay passed · seek, time, autoplay, reduced motion, cleanup, stale and invalid pair'
  )
} finally {
  await win.happyDOM.close()
}
