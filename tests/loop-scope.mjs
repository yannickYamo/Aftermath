// Optional production-trace DOM check. Uses the same Happy DOM setup as live:dom.
// The synthetic clock exercises playback, never positioning or browser latency.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compare } from '../frontend/lab-replay.js'
import { gait } from '../frontend/signature.js'
import { openFeedback } from '../frontend/feedback.js'
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const win = new Window()
const doc = win.document
globalThis.document = doc
doc.body.innerHTML = '<dialog><article></article></dialog>'
const $ = (selector) => doc.querySelector(selector)
let frame = null
win.requestAnimationFrame = (callback) => {
  frame = callback
  return 1
}
win.cancelAnimationFrame = () => {
  frame = null
}
const trials = JSON.parse(readFileSync('.artifacts/long-trials.json'))
try {
  const { original, control } = trials.slip
  const alternative = trials.clean.original
  // Reproduce Inspect at the time shown in the reported steady walk.
  // Dimensions are injected to check projection, never to certify CSS fit.
  const figure = doc.createElement('figure')
  doc.body.append(figure)
  let selectedJoint, plotTick
  const inspect = gait(figure, { original: alternative }, (i) => {
    plotTick = i
    inspect(i)
  }, (key) => { selectedJoint = key })
  const anglePlot = figure.querySelector('.chart')
  const selector = $('#gaitSignal')
  const input = $('#gaitTick')
  const readings = () => [...figure.querySelectorAll('output')].map((el) => el.textContent)
  inspect(236)
  assert.deepEqual(readings(), ['28.7', '20.1'])
  assert.equal(figure.querySelector('time').textContent, '4.72 s')
  assert.deepEqual([...figure.querySelectorAll('text[text-anchor=end]')].map((el) => el.textContent).slice(0, 5),
    ['15', '20', '25', '30', '35'])
  for (const [width, height] of [[784, 218], [366, 177]]) {
    Object.defineProperties(anglePlot, {
      clientWidth: { configurable: true, value: width },
      clientHeight: { configurable: true, value: height }
    })
    inspect.resize()
    assert.equal(figure.querySelector('svg').getAttribute('viewBox'), '0 0 ' + width + ' ' + height)
    assert.equal(input.value, '236')
    assert.deepEqual(readings(), ['28.7', '20.1'])
  }
  $('#gaitZoom').click()
  assert.deepEqual([input.min, input.max], ['211', '261'])
  for (const [j, option] of [...selector.options].slice(1).entries()) {
    selector.value = option.value
    selector.onchange()
    assert.equal(selectedJoint, option.value)
    const row = alternative.rows[236]
    assert.deepEqual(readings(), [row.ctrl[j], row.qpos[7 + 2*j]].map((v) => (180*v/Math.PI).toFixed(1) + '°'))
    if (option.value === 'left_knee') assert.deepEqual(readings(), ['32.9°', '-3.6°'])
  }
  input.value = '237'
  input.oninput()
  assert.equal(plotTick, 237)
  inspect(600)
  assert.equal(readings()[0], '—')
  assert.equal(input.max, '600')
  selector.value = ''
  selector.onchange()
  $('#gaitPeak').click()
  assert.equal(plotTick, 460)
  figure.remove()
  console.log('Inspect passed · 4.72 s, two plot sizes, 14 motors, 20 ms scrub, last pose and peak')
  const first = await compare(original, control, alternative)
  let last
  openFeedback($('dialog'), { original, control, alternative, first }, 215, (i, running) => {
    last = [i, running]
  })
  assert.equal(frame, null)
  assert.equal($('#feedbackTime').textContent, '4.30 s')
  assert.ok($('.feedbackBar #feedbackFollow'))
  assert.equal($('#feedbackLast').hidden, true)
  assert.equal($('#feedbackAll').open, false)
  assert.ok($('#feedbackAll .motorBank'))
  assert.equal(doc.activeElement, $('#feedbackTick'))
  assert.equal(doc.querySelectorAll('.loopTrace polyline').length, 4)
  assert.equal($('#feedbackTick').min, '90')
  assert.equal($('#feedbackTick').max, '215')
  assert.match($('#feedbackWindow').textContent, /4.30 s.*fall onset/)
  $('#feedbackFull').click()
  assert.equal($('#feedbackTick').max, '600')
  assert.equal($('#feedbackTick').value, '215')
  assert.equal(frame, null)
  $('#feedbackFull').click()
  assert.equal($('#feedbackTick').max, '215')
  assert.equal(frame, null)
  $('#feedbackTracePlay').click()
  frame(0)
  frame(80)
  assert.equal(+$('#feedbackTick').value, +$('#feedbackTick').min + 1)
  assert.equal($('#feedbackTick').max, '215')
  $('#feedbackTracePlay').click()
  assert.equal(frame, null)
  $('#feedbackTick').value = '215'
  $('#feedbackTick').oninput()
  // The event window is a view onto a longer recording. Following at
  // its right edge must reveal the next real sample on the full timeline.
  const edge = $('#feedbackDecision').textContent
  $('#feedbackFollow').click()
  assert.equal($('#feedbackTick').value, '216')
  assert.equal($('#feedbackTick').max, '600')
  assert.equal($('#feedbackApplied').textContent, edge)
  $('#feedbackWatch').click()
  frame(1000)
  frame(1880)
  assert.deepEqual(last, [101, true])
  assert.equal($('#feedbackTime').textContent, '2.02 s')
  assert.equal($('#feedbackDecision').textContent, '-29.8°')
  $('#feedbackFollow').click()
  assert.equal(frame, null)
  assert.deepEqual(last, [102, false])
  assert.equal($('#feedbackApplied').textContent, '-29.8°')
  assert.match($('#feedbackNote').textContent, /2\.02 s · -29\.8° requested → 2\.04 s · -29\.8° applied/)
  assert.ok($('[data-received] #feedbackApplied'))
  const probes = doc.querySelectorAll('.probeKey')
  const readout = () => [...doc.querySelectorAll('.probeChain b')].map((b) => b.textContent)
  assert.equal(probes.length, 4)
  assert.equal(doc.querySelectorAll('[data-servo]').length, 14)
  assert.deepEqual(readout(), ['-35.1°', '-0.337 N·m', '-3.5°'])
  assert.match($('#probeExplanation').textContent, /0.55 N·m/)
  assert.match($('#servoCount').textContent, /4 of 126 samples capped/)
  assert.equal($('#servoPeak').textContent, 'Peak demand · 4.22 s')
  const originalPlot = $('.feedbackPanel .chart svg').innerHTML
  for (const stage of probes) {
    stage.focus()
    stage.click()
    stage.click()
    assert.equal(doc.activeElement, stage)
    assert.equal(stage.getAttribute('aria-pressed'), 'true')
    assert.equal($('#probeTitle').textContent, stage.textContent + ' at 2.04 s')
    assert.equal($('.feedbackPanel .chart svg').innerHTML, originalPlot)
    assert.equal($('#feedbackPlotTitle').textContent, 'Target vs actual · Right hip roll (°)')
  }
  probes[0].click()
  $('#servoPeak').click()
  assert.equal(probes[3].getAttribute('aria-pressed'), 'true')
  assert.equal($('#servoDetails').open, true)
  assert.equal($('#feedbackTick').value, '211')
  assert.equal($('#servoMoment').textContent, '4.22 s · Torque capped')
  assert.equal(+$('.servoDot').getAttribute('cy'), 30)
  assert.match($('#servoStops').textContent, /-22° to 22°.*beyond/)
  $('#feedbackTick').value = '102'
  $('#feedbackTick').oninput()
  assert.match($('#servoMoment').textContent, /Proportional/)
  assert.ok(+$('.servoDot').getAttribute('cy') > 67)
  const shaft = $('.shaftAngle').getAttribute('transform')
  probes[0].click()
  assert.equal(readout()[2], '0 ms')
  probes[1].click()
  assert.equal(readout()[0], '20 cm/s')
  probes[2].click()
  assert.equal(readout()[2], '2.06 s')
  probes[3].click()
  $('#feedbackAll').open = true
  $('#feedbackAll').ontoggle()
  $('[data-servo="left_ankle"]').focus()
  $('[data-servo="left_ankle"]').click()
  assert.equal(doc.activeElement, $('[data-servo="left_ankle"]'))
  assert.equal($('[data-joint="left_ankle"]').getAttribute('aria-pressed'), 'true')
  assert.equal($('#feedbackJoint').value, 'left_ankle')
  assert.match($('#servoStops').textContent, /-90° to 90°/)
  assert.notEqual($('.shaftAngle').getAttribute('transform'), shaft)
  assert.equal($('#feedbackTick').value, '102')
  assert.equal(doc.querySelectorAll('.loopJoints button').length, 14)
  $('[data-joint="right_ankle"]').focus()
  $('[data-joint="right_ankle"]').click()
  assert.equal(doc.activeElement, $('[data-joint="right_ankle"]'))
  assert.equal($('[data-servo="right_ankle"]').getAttribute('aria-pressed'), 'true')
  assert.equal($('#feedbackPlotTitle').textContent, 'Target vs actual · Right ankle (°)')
  assert.equal($('#feedbackJoint').value, 'right_ankle')
  probes[0].click()
  $('#feedbackPlay').click()
  assert.equal($('#feedbackTick').max, '600')
  frame(2000)
  frame(12000)
  assert.equal(frame, null)
  assert.equal($('#feedbackApplied').textContent, '—')
  assert.equal(readout()[1], '—')
  assert.equal($('.servoDot').getAttribute('visibility'), 'hidden')
  assert.equal($('#servoMoment').textContent, 'Final pose · no command')
  assert.equal($('.shaftTarget').getAttribute('visibility'), 'hidden')
  assert.equal($('[data-joint="right_ankle"] b').textContent, '—')
  assert.equal($('#probeTitle').textContent, 'Final pose at 12.00 s')
  assert.deepEqual([...probes].map((key) => key.disabled), [true, true, true, false])
  assert.equal($('#feedbackLast').hidden, false)
  assert.equal($('#feedbackFollow').hidden, true)
  assert.match($('#feedbackNote').textContent, /11\.98 s/)
  $('#feedbackLast').focus()
  $('#feedbackLast').click()
  assert.equal($('#probeTitle').textContent, 'Encoder at 11.98 s')
  assert.equal(doc.activeElement, $('#feedbackPrev'))
  assert.equal($('#feedbackFollow').disabled, true)
  assert.equal($('#feedbackLast').hidden, true)
  assert.notEqual($('#feedbackApplied').textContent, '—')
  $('#feedbackNext').focus()
  $('#feedbackNext').click()
  assert.equal(doc.activeElement, $('#feedbackLast'))
  assert.equal($('#feedbackTick').value, '600')
  $('#feedbackPlay').click()
  $('dialog').close()
  assert.equal(frame, null)
  for (const moving of [true, false]) {
    openFeedback($('dialog'), { original, control }, 400, () => {}, null, moving)
    assert.equal($('#feedbackTick').value, moving ? '100' : '400')
    assert.equal($('#feedbackTick').max, moving ? '215' : '600')
    assert.equal(frame, null)
    $('dialog').close()
  }
  // Changing view or joint keeps the selected walk and sample. Check all
  // tiles against driven hinges, excluding the interleaved backlash joints.
  openFeedback($('dialog'), {original, control, alternative, first}, 215, () => {}, null, false, true)
  const bank = $('#motorBank')
  const tiles = [...bank.querySelectorAll('button')]
  assert.equal(bank.hidden, false)
  assert.equal(tiles.length, 14)
  for (const [k, tile] of tiles.entries()) {
    tile.focus()
    tile.click()
    const expected = (original.rows[215].qpos[7 + 2*k] * 180 / Math.PI).toFixed(1) + '°'
    assert.equal(tile.querySelector('b').textContent, expected)
    assert.equal(tile.querySelector('polyline').getAttribute('points').split(' ').length, 126)
    assert.equal($('#motorAngle').textContent, expected)
    assert.equal($('#motorTarget').textContent, $('#feedbackApplied').textContent)
    assert.equal($('#feedbackJoint').value, tile.dataset.motorTrace)
    assert.equal(tile.getAttribute('aria-pressed'), 'true')
    assert.equal(bank.querySelectorAll('[aria-pressed=true]').length, 1)
    assert.equal(doc.activeElement, tile)
  }
  const beforeLine = tiles[13].querySelector('polyline').getAttribute('points')
  $('#feedbackWalk').value = 'alternative'
  $('#feedbackWalk').onchange()
  assert.notEqual(tiles[13].querySelector('polyline').getAttribute('points'), beforeLine)
  $('#feedbackView').click()
  assert.equal(bank.hidden, true)
  assert.equal($('#feedbackJoint').value, 'right_ankle')
  assert.equal($('#feedbackWalk').value, 'alternative')
  assert.equal($('#feedbackTick').value, '215')
  const selectedRequest = $('#feedbackDecision').textContent
  $('#feedbackFollow').click()
  $('#feedbackView').click()
  assert.equal($('#feedbackTick').value, '216')
  assert.equal($('#motorTarget').textContent, selectedRequest)
  assert.equal(tiles[13].querySelector('polyline').getAttribute('points').split(' ').length, 601)
  $('#feedbackTick').value = '600'
  $('#feedbackTick').oninput()
  assert.equal($('#motorTarget').textContent, '—')
  assert.equal($('#motorAngle').textContent, $('#feedbackAngle').textContent)
  $('dialog').close()
  // A clean walk has no event. Home is the first applied target. The
  // previous request then reaches the queue exactly one interval later.
  // Synthetic clipping tests the focus choice, not viewport geometry.
  const rect = win.HTMLInputElement.prototype.getBoundingClientRect
  win.HTMLInputElement.prototype.getBoundingClientRect = () => ({ bottom: 900 })
  try {
    openFeedback($('dialog'), { original: alternative }, 0, () => {})
    assert.equal(doc.activeElement, $('#feedbackJoint'))
  } finally {
    win.HTMLInputElement.prototype.getBoundingClientRect = rect
  }
  assert.equal($('#feedbackAt'), null)
  assert.equal($('#feedbackPrev').disabled, true)
  assert.equal($('#feedbackApplied').nextElementSibling.textContent, 'Home pose')
  const request = $('#feedbackDecision').textContent
  $('#feedbackFollow').click()
  assert.equal($('#feedbackTime').textContent, '0.02 s')
  assert.equal($('#feedbackApplied').textContent, request)
  $('dialog').close()

  // Push 2 has its own window and the motor-response return must retain
  // the originating cell even after leaving the selected event.
  let returns = 0
  openFeedback($('dialog'), { original: trials.push.original }, 400, () => {}, {
    setting: '4 N', joint: 'left_knee', tick: 400, channel: 'Applied target', gap: 0,
    back: () => returns++
  })
  assert.equal($('#feedbackAt').getAttribute('aria-current'), 'time')
  assert.match($('#feedbackAt').textContent, /Push 2/)
  $('#feedbackNext').click()
  assert.equal($('#feedbackAt').hasAttribute('aria-current'), false)
  assert.ok(!$('[data-received]'))
  $('#feedbackAt').click()
  assert.equal($('#feedbackTick').value, '400')
  $('#feedbackReturn').click()
  assert.equal(returns, 1)
  assert.equal($('#feedback'), null)
  $('dialog').close()
  console.log('Verified clean, slick and push replays, four stages, 20 ms follow, joint focus, final command and return.')
} finally {
  await win.happyDOM.close()
}
