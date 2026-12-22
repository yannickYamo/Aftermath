// End-to-end on the worked walk. Run with the same optional Happy DOM
// installation as live:dom. Only GPU drawing is substituted.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
import { engineering } from '../frontend/engineering.js'
import { investigationLog } from '../frontend/run-log.js'
import { longSetup } from '../experiments/long-local.js'

const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const win = new Window()
const doc = win.document
globalThis.document = doc
win.matchMedia = () => ({ matches: true })
doc.body.innerHTML = '<dialog><article></article></dialog>'
const $ = (s) => doc.querySelector(s)
let calls = 0,
  borrowed = 0,
  frame,
  saved
const long = await longSetup()
const original = await long('slip', { at: 100, friction: 0.05 })
const api = {
  current: { original },
  live: true,
  log: investigationLog(),
  download: (text) => {
    saved = text
  },
  cinema: () => {
    borrowed++
    const draw = (a, b) => {
      assert.equal(a.tick, b.tick)
      frame = a.tick
    }
    draw.dispose = () => borrowed--
    return draw
  },
  simulate: (...args) => {
    calls++
    return long(...args)
  }
}
try {
  engineering($('dialog'), api, 'policy')
  await $('#policyRun').onclick()
  assert.match($('#policyVerdict').textContent, /Both fell/)
  assert.match($('#ruleRetry').textContent, /4 → 0.25/)
  await $('#ruleRetry').onclick()
  assert.match($('#policyVerdict').textContent, /avoided the fall and finished/)
  assert.equal(calls, 6)
  assert.equal(borrowed, 1)
  $('#ruleCinemaFall').click()
  assert.equal(frame, 215)
  $('#ruleCinemaEnd').click()
  assert.equal(frame, 600)
  await $('#ruleMissions').onclick()
  $('#testRuleFleet').click()
  const deadline = performance.now() + 10000
  while (!$('#ruleSelect') && performance.now() < deadline) await pause(10)
  assert.equal(borrowed, 0)
  assert.equal(calls, 6)
  assert.match($('#ruleScore').textContent, /Low tilt gain finished 33/)
  assert.match($('#ruleScore').textContent, /0 of 20 slick floor/)
  await $('#rulePrint').onclick()
  assert.equal(saved, readFileSync('docs/slick-decision.svg', 'utf8'))
  $('#ruleAdjust').click()
  assert.equal($('#policyEvidence').hidden, true)
  assert.equal($('#testRuleFleet').disabled, true)
  assert.equal($('#policyRun').disabled, true)
  assert.equal($('#policySample').disabled, true)
  $('#discardRule').click()
  assert.equal($('#ruleTilt').value, '0.25')
  assert.equal($('#testRuleFleet').disabled, false)
  assert.equal($('#policyEvidence').hidden, false)
  $('#ruleEditor').open = true
  $('#ruleTilt').value = '4'
  $('#ruleTilt').dispatchEvent(new win.Event('input'))
  assert.match($('#rulePreview').textContent, /10.6 cm/)
  assert.equal($('#policyRun').disabled, true)
  $('dialog').close()
  // An unavailable recorded block must leave a working retry.
  engineering($('dialog'), { ...api, live: false, simulate: null, archive: { runs: {} } }, 'policy')
  await $('#trySlickRule').onclick()
  assert.match($('#policyStatus').textContent, /Results withheld/)
  assert.equal($('#slickLesson').hidden, false)
  assert.equal($('#trySlickRule').disabled, false)
  console.log(
    'Walk, bounded retry, verified 601-pose pair, fleet, one-page evidence, draft and offline error passed'
  )
} finally {
  $('dialog').close()
  await win.happyDOM.close()
}
