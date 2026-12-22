// Optional integration check. Use the same local Happy DOM as npm run live:dom.
// This exercises the actual MuJoCo simulator through the editable rule controls.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { setup } from '../experiments/local.js'
import { engineering } from '../frontend/engineering.js'
import { investigationLog } from '../frontend/run-log.js'
import { identify, exportSupervisor } from '../frontend/policy-lab-model.js'
import { decideFleet } from '../frontend/policy-lab-fleet.js'
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const w = new Window()
const doc = w.document
globalThis.document = doc
doc.body.innerHTML = '<dialog><article></article></dialog>'
const $ = (s) => doc.querySelector(s)
const { run } = await setup()
const original = await run('slip')
let saved, page,
  calls = 0
const log = investigationLog()
const gains = [1.15, 0.5, 0.02]
const model = await identify(exportSupervisor(gains))
const api = {
  current: { original },
  live: true,
  rememberFleet() {},
  log,
  simulate: (...args) => {
    calls++
    return run(...args)
  },
  download: (text, type) => {
    if (type === 'image/svg+xml') {
      page = text
      return
    }
    saved = JSON.parse(text)
  }
}
try {
  engineering($('dialog'), api, 'policy')
  $('#ruleEditor').open = true
  $('#ruleTilt').value = '7'
  await $('#applyRule').onclick()
  assert.match($('#policyStatus').textContent, /Settings unchanged/)
  for (const [i, id] of ['Bias', 'Tilt', 'Gyro'].entries()) $('#rule' + id).value = String(gains[i])
  await $('#applyRule').onclick()
  assert.ok($('#policyIdentity').textContent.includes(model.sha256.slice(0, 12)))
  await $('#policyRun').onclick()
  await $('#ruleMissions').onclick()
  assert.equal(calls, 23)
  $('#testRuleFleet').click()
  assert.ok($('#ruleCancel'))
  $('#ruleCancel').click()
  while ($('#ruleExpand').disabled) await pause(5)
  assert.match($('#ruleProgress').textContent, /Stopped/)
  assert.equal($('#ruleSave').hidden, true)
  const initial = calls
  const stages = process.argv.includes('--first-stage') ? [4] : [4, 20, 80]
  for (const n of stages) {
    await $('#ruleExpand').onclick()
    assert.equal($('#ruleProgress').textContent, '')
    $('#ruleSave').click()
    assert.equal(saved.source, 'live')
    assert.equal(saved.decision.n, n)
    assert.equal(calls, initial + 4 * n)
    assert.equal(saved.original.base.hash, original.traceHash)
    for (const r of [saved.original, saved.evidence, saved.examples])
      assert.deepEqual(r.model, model)
    assert.deepEqual(
      saved.decision,
      decideFleet(saved.evidence, model, saved.original, saved.examples)
    )
    assert.equal($('#ruleSelect').options.length, n)
    if (n === 4) {
      // Stop the next batch before starting another simulation. The
      // completed group must remain printable with its original counts.
      const expansion = $('#ruleExpand').onclick()
      $('#ruleCancel').click()
      await expansion
      assert.match($('#ruleProgress').textContent, /Stopped/)
      await $('#rulePrint').onclick()
      assert.ok(page?.includes(model.sha256))
      assert.equal(page.match(/data-current=/g).length, 4)
    }
    const { current, rule, gains, losses, action } = saved.decision
    console.log(
      n,
      'missions',
      current,
      rule,
      'gains',
      gains.length,
      'losses',
      losses.length,
      action
    )
  }
  const end = stages.at(-1)
  assert.equal($('#ruleExpand').hidden, end === 80)
  $('#ruleReturn').click()
  assert.match($('#ruleMissionVerdict').textContent, /3 of 5/)
  $('#testRuleFleet').click()
  assert.equal($('#ruleSelect').options.length, end)
  assert.equal(calls, initial + end * 4)
  $('#ruleReference').click()
  assert.match($('.fc-heading').textContent, /80 of 80/)
  assert.match($('.fc-scores').textContent, /41 of 80.*47 of 80/s)
  console.log(
    'Passed custom rule, cancellation, incremental scheduling, export, re-entry and separate release'
  )
} finally {
  await w.happyDOM.close()
}
