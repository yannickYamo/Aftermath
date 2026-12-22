// Optional DOM probe. Use the same HAPPY_DOM_PATH as npm run live:dom.
// This directly exercises the live model import, including cancellation.
const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
import assert from 'node:assert/strict'
import { setup } from '../experiments/local.js'
import { renderPolicy } from '../frontend/policy-lab.js'
import { exportSupervisor } from '../frontend/policy-lab-model.js'
import { investigationLog } from '../frontend/run-log.js'
const w = new Window()
const doc = w.document
globalThis.document = doc
doc.body.innerHTML = '<dialog><div></div></dialog>'
const $ = (s) => doc.querySelector(s)
$('dialog').showModal()
const { run } = await setup()
const original = await run('slip')
let saved,
  destination,
  calls = 0
const log = investigationLog()
renderPolicy($('div'), {
  current: { original },
  simulate: (...args) => {
    calls++
    return run(...args)
  },
  download: (text) => (saved = JSON.parse(text)),
  measure: log.measure,
  navigate: (...args) => (destination = args)
})
await $('#policyRun').onclick()
assert.ok($('#ruleMissions'), $('#policyStatus').textContent)
const title = $('#policyVerdict').textContent
await $('#ruleMissions').onclick()
assert.match($('#ruleMissionVerdict').textContent, /5 of 5/)
assert.equal($('#policyVerdict').textContent, title)
assert.equal(calls, 3)
$('#ruleMissionReport').click()
assert.equal(saved.evidence.results.length, 5)
const digest = saved.evidence.model.sha256
$('#policyReport').click()
assert.equal(saved.model.sha256, digest)
$('#ruleRollout').click()
assert.deepEqual(destination, ['fleet', undefined, true])
$('#policyRule').click()
assert.equal($('#ruleMissionVerdict'), null)
$('#policyCautious').click()
assert.match($('#ruleMissionVerdict').textContent, /5 of 5/)
console.log('Matched saved suite, download, navigation, invalidation, restoration')
const bytes = exportSupervisor([1.15, 0.5, 0.02])
const file = $('#policyFile')
Object.defineProperty(file, 'files', {
  value: [{ size: bytes.length, arrayBuffer: () => bytes.buffer }]
})
await file.onchange()
await $('#policyRun').onclick()
assert.ok($('#ruleMissions'), $('#policyStatus').textContent)
await $('#ruleMissions').onclick()
assert.ok($('#ruleMissionVerdict'), $('.ruleMissions').textContent)
assert.equal(calls, 26)
$('#ruleMissionReport').click()
assert.deepEqual(saved.evidence.model.gains, [1.15, 0.5, 0.02])
console.log('Live imported suite', $('#ruleMissionVerdict').textContent)
await $('#policyRun').onclick()
let promise = $('#ruleMissions').onclick()
$('dialog').close()
await promise
assert.equal($('#ruleMissionVerdict'), null)
assert.equal(calls, 29)
console.log('Cancel passed')
await w.happyDOM.close()
