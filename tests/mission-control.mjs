// Optional source-level check using the same DOM adapter as live:dom.
// No measurements of layout, WebGL or wall-clock performance.
import assert from 'node:assert/strict'
import { fleetDesk } from '../frontend/fleet-view.js'

const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const window = new Window()
globalThis.document = window.document
const host = document.createElement('div')
document.body.append(host)
let replay
const teardown = fleetDesk()(host, {
  measure: (_, task) => task(),
  rememberFleet() {},
  openWalk: (walk) => {
    replay = walk
  }
})
const $ = (selector) => host.querySelector(selector)
const stages = () => [...host.querySelectorAll('.fc-rehearse li')].map((node) => node.textContent)
const primary = () => {
  const buttons = host.querySelectorAll('button.primary')
  assert.equal(buttons.length, 1)
  return buttons[0].id
}
try {
  assert.match($('.fc-heading').textContent, /Published speed test.*80 of 80/)
  assert.match($('.fc-reason').textContent, /Mission 22.*Sensor lag.*3.4 cm beyond the side limit/)
  assert.match($('#fleetInvestigate').textContent, /22/)
  assert.equal(primary(), 'fleetInvestigate')
  assert.deepEqual(stages(), ['4 missions Next', '20 missions Planned', '80 missions Planned'])
  $('#fleetAdvance').click()
  assert.equal(primary(), 'fleetAdvance')
  assert.equal($('#fleetInvestigate'), null)
  assert.deepEqual(stages(), ['4 missions Passed', '20 missions Next', '80 missions Planned'])
  $('#fleetAdvance').click()
  assert.deepEqual(stages(), ['4 missions Passed', '20 missions Stopped', '80 missions Skipped'])
  assert.equal(primary(), 'fleetInvestigate')
  assert.match($('.fc-summary').textContent, /Mission 08 stopped the test.*22.4 cm/)
  $('[data-finish=gain]').click()
  $('#fleetInvestigate').click()
  assert.deepEqual(replay, { key: 'combined', index: 48 })
  $('#fleetAdvance').click()
  $('#fleetAdvance').click()
  $('#fleetWithdraw').click()
  assert.deepEqual(stages(), [])
  assert.match($('.fc-summary').textContent, /ended the rehearsal/)
  $('#fleetStudy').value = 'followup'
  $('#fleetStudy').onchange()
  assert.deepEqual(stages(), ['3 missions Next', '15 missions Planned', '60 missions Planned'])
  $('#fleetAdvance').click()
  assert.deepEqual(stages(), ['3 missions Stopped', '15 missions Skipped', '60 missions Skipped'])
  console.log(
    'Mission control · release evidence, cumulative groups, pinned replay, withdrawal and follow-up passed'
  )
} finally {
  teardown()
  await window.happyDOM.close()
}
