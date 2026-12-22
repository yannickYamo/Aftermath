import { eventHandle, eventHistory } from '../frontend/event-editor.js'
import { drawing } from '../frontend/telemetry.js'
import assert from 'node:assert/strict'
import { verifyCompoundPair } from '../frontend/compound.js'

// In the comparison the split label displaces the middle lag label.
// Check what the hand actually previews as well as the tick on release.
function sparseMarkers() {
  const rail = document.createElement('div')
  const data = {
    at: 100,
    first: 102,
    signal: {},
    ticks: [0, 1],
    event: 'Lag',
    start: 0,
    end: 600,
    lines: [Array(601).fill(0)],
    delayPulses: [{ at: 250 }, { at: 400 }]
  }
  rail.innerHTML = '<svg>' + drawing(data, 525).markup + '</svg>'
  let onset
  eventHandle(rail, data, 525, 38, 14, {
    pause() {},
    edit: assert.fail,
    move(at) {
      onset = at
    }
  })
  const third = rail.querySelectorAll('.editEvent')[1]
  assert.match(third.textContent, /Lag 3/)
  third.onpointerdown({ button: 0, pointerId: 8, clientX: 350 })
  third.onpointermove({ pointerId: 8, clientX: 389.4167 })
  assert.equal(third.textContent, 'Linked 9.00 s')
  third.onpointerup({ pointerId: 8 })
  assert.equal(onset, 150)
}

// Repeated edits must never build a chain through cached record references.
// The original and last two predecessors are sufficient for one session.
function historyBounds() {
  const trail = eventHistory()
  const box = document.createElement('section')
  box.innerHTML = '<h2>Walk</h2>'
  const original = { rows: [{ tilt: 0, qpos: [0, 0] }] }
  const walks = Array.from({ length: 30 }, () => ({ original, log: {} }))
  const visits = []
  const show = (walk) =>
    trail.show(box, walk, (source, position) => {
      visits.push(position)
      assert.equal(walks[position], source)
      show(source)
    })
  show(walks[0])
  for (let i = 1; i < walks.length; i++) {
    const commit = trail.capture(walks[i - 1], i - 1)
    show(walks[i])
    commit(walks[i])
    show(walks[i])
  }
  // Rebuilding the graph after a comparison should retain its controls.
  show({ ...walks.at(-1), alternative: {} })
  box.querySelector('#undoEvent').click()
  box.querySelector('#undoEvent').click()
  assert.equal(box.querySelector('#undoEvent'), null)
  box.querySelector('#restoreOriginal').click()
  assert.deepEqual(visits, [28, 27, 0])
  assert.equal(box.querySelector('.editHistory'), null)
  // The same original may be reused by an unrelated experiment.
  trail.capture(walks[0], 0)(walks[1])
  show(walks[2])
  assert.equal(box.querySelector('.editHistory'), null)
}

// Replay the real worker in the browserless UI. These synthetic coordinates
// only exercise the handler, never a claim about hit testing or presentation.
export async function eventPath(window, ready, takeTrace) {
  const $ = (s) => window.document.querySelector(s)
  const input = (selector, value) => {
    const node = $(selector)
    node.value = String(value)
    node.dispatchEvent(new window.Event('input'))
  }
  sparseMarkers()
  historyBounds()
  assert.equal($('.editEvent'), null)
  $('[data-case="slip"]').click()
  await ready()
  assert.equal($('#editTiming').hidden, false)
  $('#editTiming').click()
  $('#cancelEvent').click()
  const before = await takeTrace()
  const handle = $('.editEvent')
  assert.match(handle.textContent, /Slick floor/)
  const pointer = { pointerId: 7, button: 0, clientX: 100 }
  handle.onpointerdown(pointer)
  handle.onpointermove({ ...pointer, clientX: 156 })
  assert.equal(handle.textContent, 'Start 3.00 s')
  handle.onpointercancel()
  assert.match(handle.textContent, /2.00 s/)
  assert.equal((await takeTrace()).original.traceHash, before.original.traceHash)
  handle.onpointerdown(pointer)
  handle.onpointermove({ ...pointer, clientX: 156 })
  handle.onpointerup(pointer)
  await ready()
  const moved = await takeTrace()
  assert.equal(moved.original.identity.at, 150)
  assert.equal(moved.original.rows.find((r) => r.slick).tick, 150)
  $('.editEvent').click()
  assert.ok($('#applyEvent').disabled)
  $('[data-grip="0.40"]').click()
  $('#applyEvent').click()
  await ready()
  const changed = await takeTrace()
  assert.equal(changed.original.identity.at, 150)
  assert.equal(changed.original.identity.friction, 0.4)
  assert.match($('#restoreOriginal').title, /fell at 4.30 s/)
  $('#undoEvent').click()
  await ready()
  assert.equal((await takeTrace()).original.traceHash, moved.original.traceHash)
  $('#undoEvent').click()
  await ready()
  assert.equal((await takeTrace()).original.traceHash, before.original.traceHash)
  assert.equal($('#undoEvent'), null)
  assert.equal($('#restoreOriginal'), null)
  $('#experiment').click()
  $('#clearKinds').click()
  $('[data-kind="push"]').click()
  $('[data-kind="slip"]').click()
  $('#tryWalk').click()
  await ready()
  const initialMix = await takeTrace()
  $('.editEvent').click()
  input('#eventStart', 127)
  $('#applyEvent').click()
  await ready()
  $('.editEvent').click()
  input('[data-angle]', 225)
  input('[data-magnitude="push"]', 3.5)
  $('[data-edit-kind="slip"]').click()
  $('[data-grip="0.40"]').click()
  input('#eventStart', 125)
  $('#applyEvent').click()
  await ready()
  $('#test').click()
  await ready()
  const proof = await takeTrace()
  assert.equal(proof.compound.at, 125)
  assert.equal(proof.original.identity.secondAt, 425)
  assert.deepEqual(proof.compound.events, [
    { kind: 'push', forceN: 3.5, fromDeg: 225 },
    { kind: 'slip', friction: 0.4 }
  ])
  assert.equal(
    await verifyCompoundPair(proof.original, proof.control, proof.alternative),
    proof.first
  )
  $('#trainRoute').click()
  assert.ok($('#warehouseTrain'))
  $('dialog').close()
  $('#traceLoop').click()
  assert.equal(window.document.querySelectorAll('.loopJoints button').length, 14)
  assert.ok($('#feedbackWatch'))
  $('dialog').close()
  $('#restoreOriginal').click()
  await ready()
  assert.equal((await takeTrace()).original.traceHash, initialMix.original.traceHash)
  assert.equal($('#restoreOriginal'), null)
  console.log(
    'Live chart · cancel, drag, friction, two undos, original restoration, force, direction, mixed timing, matched replay and control loop passed'
  )
}
