// Shared offline and production worker walkthrough. Full evidence travels
// across dialog boundaries. Assertions use artifacts a visitor can download.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { resolveObjectURL } from 'node:buffer'
import { readFileSync } from 'node:fs'

export async function engineeringPath(window, ready, recorded) {
  const $ = (s) => window.document.querySelector(s)
  const desk = (key) => $('[data-desk="' + key + '"]').click()
  const change = (id, value) => {
    $(id).value = String(value)
    $(id).dispatchEvent(new window.Event('change'))
  }
  const until = async (check, status, timeout = 60000) => {
    const limit = performance.now() + timeout
    while (!check()) {
      const message = $(status)?.textContent || ''
      assert.doesNotMatch(message, /withheld|Could not open/i)
      assert.ok(performance.now() < limit, 'Timed out ' + message)
      await pause(10)
    }
  }
  let download
  const proto = window.HTMLAnchorElement.prototype
  const click = proto.click
  proto.click = function () {
    download = resolveObjectURL(this.href)
  }
  const save = (id) => {
    download = null
    $(id).click()
    assert.ok(download, 'Expected download from ' + id)
    return download
  }
  try {
    $('#engineeringOpen').click()
    assert.ok($('#incidentTicket'))
    desk('fleet')
    assert.equal(window.document.querySelectorAll('#fleetLab [data-track]').length, 160)
    assert.match($('.fc-summary').textContent, /rescued 13.*missed 7/)
    assert.match($('.fc-scores').textContent, /41 of 80.*47 of 80/s)
    const count = (query) => window.document.querySelectorAll(query).length
    assert.equal(count('.eng-nav button span'), 4)
    assert.equal(count('.fc-cell'), 80)
    assert.match(
      $('[data-condition="combined"] .fc-count').textContent,
      /19 → 19 finishes.*1 flagged/s
    )
    assert.match($('#fleetAdvance').textContent, /Replay the first 4 missions/)
    assert.match($('.fc-current').textContent, /Mission 22.*Sensor lag/)
    assert.equal(count('.fc-cell[tabindex="0"]'), 4)
    const visited = new Set()
    $('[data-finish="loss"]').click()
    for (let i = 0; i < 7; i++) {
      assert.match($('.fc-current').textContent, /Lost walk/)
      visited.add($('#fleetMission').value)
      $('#fleetCycle').click()
    }
    assert.equal(visited.size, 7)
    assert.equal($('#fleetMission').value, '22')
    assert.equal(count('.fc-cell'), 80)
    const arrow = (key) =>
      $('.fc-cell[aria-pressed="true"]').dispatchEvent(new window.KeyboardEvent('keydown', { key }))
    arrow('ArrowDown')
    assert.equal($('#fleetMission').value, '23')
    assert.ok($('#fleetSubset').hidden)
    arrow('Home')
    assert.equal($('#fleetMission').value, '3')
    assert.match($('.fc-current').textContent, /Slick floor/)
    assert.equal(count('.fc-picked [data-track]'), 2)
    $('#fleetTime').value = '15'
    $('#fleetTime').dispatchEvent(new window.Event('input'))
    assert.equal($('#fleetClock').textContent, '1.5 s')
    $('dialog').close()
    $('#experiment').click()
    $('[data-kind="sticky"]').click()
    $('#fleetMode').click()
    assert.ok($('#oneSetup').hidden)
    assert.equal(count('#fleetLineup span'), 4)
    change('#fleetSet', 'followup')
    assert.equal(count('#fleetLineup span'), 3)
    assert.match($('#fleetPlan').textContent, /3 missions.*2.84 s.*15 missions/)
    change('#fleetSet', 'moderate')
    change('#planOrder', 'late')
    assert.match($('#fleetPlan').textContent, /2.74 s/)
    change('#planOrder', 'early')
    $('#oneMode').click()
    assert.ok($('#fleetSetup').hidden)
    assert.equal($('[data-kind="sticky"]').getAttribute('aria-pressed'), 'true')
    $('#fleetMode').click()
    assert.equal(!!$('#verifyFleet'), !recorded)
    if (!recorded) {
      $('#verifyFleet').click()
      assert.ok($('#fleetCancel'))
      await until(() => $('#fleetExport') || $('#fleetRetry'), '#fleetWorking')
      assert.equal($('#fleetRetry'), null, 'Live cohort failed verification')
      const confirmed = JSON.parse(await save('#fleetExport').text())
      assert.equal(confirmed.history.at(-1).source, 'verified')
      assert.deepEqual(confirmed.history.at(-1).verifiedAdded, [1, 2, 3, 4])
      $('#fleetAdvance').click()
      $('#fleetCancel').click()
      assert.equal(count('.fc-cell'), 4)
      $('#fleetAdvance').click()
      await until(() => $('#fleetExport') || $('#fleetRetry'), '#fleetWorking', 180000)
      assert.equal($('#fleetRetry'), null)
      const expanded = JSON.parse(await save('#fleetExport').text()).history.at(-1)
      assert.equal(expanded.source, 'verified')
      assert.deepEqual(expanded.verifiedAdded, expanded.missionNumbers.slice(4))
      assert.deepEqual(expanded.alerts, [8])
      assert.equal(expanded.active, 0)
      console.log(
        'Live fleet passed · 40 matching traces, cancelled expansion discarded, mission 08 blocked the switch'
      )
      $('dialog').close()
      $('#experiment').click()
      $('#fleetMode').click()
    }
    $('#tryFleet').click()
    assert.match($('.fc-heading').textContent, /Saved simulations.*4 of 80/)
    assert.equal($('#fleetDecision'), null)
    $('dialog').close()
    $('#engineeringOpen').click()
    assert.ok($('#fleetWithdraw'))
    assert.equal(count('.fc-cell[data-new]'), 4)
    assert.ok($('[data-finish=loss]').disabled)
    assert.equal(count('.fc-row'), 4)
    assert.equal(count('[data-track]'), 8)
    assert.match($('.fc-current').textContent, /Mission 03.*Slick floor.*Gain/)
    assert.match($('#fleetAdvance').textContent, /Replay 16 more missions/)
    $('#fleetAdvance').click()
    assert.match($('#fleetLab h2').textContent, /Keep the current controller/)
    assert.match($('.fc-summary').textContent, /Mission 08 stopped the test.*22.4 cm.*19.4 cm/)
    assert.match(
      $('.fc-scores').textContent,
      /7 of 20.*11 of 20.*Both 6.*Update only 5.*Current only 1.*Neither 8/s
    )
    assert.equal(count('.fc-cell'), 20)
    assert.equal(count('.fc-cell[data-new]'), 16)
    assert.equal(count('.fc-cell[data-result="loss"]'), 1)
    assert.match($('.fc-current').textContent, /Mission 08.*Combined.*1.38 s/)
    assert.equal(await save('#fleetPrint').text(), readFileSync('docs/mission-control.svg', 'utf8'))
    assert.match(await save('#fleetDecision').text(), /Rolled back · 20 of 80 tested · Mission 08/)
    const report = JSON.parse(await save('#fleetExport').text())
    assert.deepEqual(report.history.at(-1).alerts, [8])
    assert.equal(report.history.at(-1).active, 0)
    $('[data-finish=gain]').click()
    assert.match($('#fleetSubset').textContent, /1 of 5.*Slick floor/)
    assert.equal($('#fleetMission').value, '3')
    assert.match($('#fleetInvestigate').textContent, /08/)
    $('#fleetInvestigate').click()
    await ready()
    assert.match($('#finish [aria-pressed=true]').textContent, /Update.*22.4/)
    $('#openBlackBox').click()
    assert.match($('#incidentVerdict').textContent, /Update missed/)
    assert.match($('#incidentTicket').textContent, /1.38 s.*19.4 cm.*22.4 cm/s)
    const ticket = await save('#incidentSave').text()
    assert.equal(ticket, readFileSync('tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath', 'utf8'))
    $('#incidentKeep').click()
    assert.ok($('#incidentKeep').disabled)
    assert.match($('#incidentStatus').textContent, /Kept/)
    $('#incidentPolicy').click()
    assert.match($('.policyScope').textContent, /separate development walk/)
    assert.equal($('[data-policy-case="combined"]').getAttribute('aria-pressed'), 'true')
    $('#engReturn').click()
    assert.equal($('#fleetMission').value, '8')
    desk('incident')
    $('#incidentCheck').click()
    await until(() => !$('dialog').open, '#incidentStatus')
    await ready()
    $('#openBlackBox').click()
    $('#incidentShelf button').click()
    await until(() => !$('dialog').open, '#incidentStatus')
    await ready()
    assert.match($('#finish [aria-pressed=true]').textContent, /Update.*22.4/)
    $('#returnFleet').click()
    assert.match($('#fleetLab h2').textContent, /Keep the current controller/)
    $('#fleetSensitivity').open = true
    await until(() => !!$('[data-order="late"]'), '#fleetOrders')
    assert.match($('[data-order="spread"]').textContent, /80 of 80 missions/)
    $('[data-order="late"]').click()
    $('#fleetAdvance').click()
    $('#fleetAdvance').click()
    assert.match($('.fc-current').textContent, /Mission 61.*Side push/)
    change('#fleetOrder', 'spread')
    $('#fleetAdvance').click()
    $('#fleetAdvance').click()
    assert.match($('#fleetAdvance').textContent, /60 more missions/)
    $('#fleetAdvance').click()
    assert.match($('.fc-heading').textContent, /Test stopped.*80 of 80 missions/)
    change('#fleetOrder', 'early')
    change('#fleetStudy', 'followup')
    assert.equal(count('.fc-cell[data-both]'), 5)
    assert.equal($('[data-mission="26"]').textContent, '−×')
    assert.match($('[data-condition="delay"] .fc-count').textContent, /9 flagged/)
    assert.match($('#fleetAdvance').textContent, /Replay the first 3 missions/)
    $('#fleetAdvance').click()
    assert.match($('.fc-heading').textContent, /Test stopped.*3 of 60 missions/)
    assert.ok($('#fleetReplay'))
    desk('design')
    assert.equal($('#designPoint').value, '11')
    assert.equal(count('#designMatrix [data-design]'), 16)
    assert.match($('#designPick').textContent, /40 ms lag.*1 credit less/s)
    $('[data-design="15"]').click()
    assert.match($('#designSample').textContent, /4 credits more per walk for the same completion/)
    $('#designReturn').click()
    $('#designGuard').click()
    assert.equal(JSON.parse(await save('#designExport').text()).pick, 8)
    $('#designPolicy').click()
    assert.match($('.policyMargin').textContent, /4.43 mm/)
    $('[data-policy-case="slip"]').click()
    const early = JSON.parse(await save('#policyReport').text())
    assert.equal(early.evidence.outcome.candidate, 5)
    assert.equal(save('#policySample').size, 164)
    $('#policyRule').click()
    assert.equal($('[data-policy-case="slip"]').getAttribute('aria-pressed'), 'true')
    assert.equal(JSON.parse(await save('#policyReport').text()).evidence.outcome.candidate, 3)
    if (!recorded) {
      $('#policyCase').value = 'delay'
      $('#policyRun').click()
      await until(() => !!$('#policyReport'), '#policyStatus')
      const trial = JSON.parse(await save('#policyReport').text())
      assert.equal(trial.evidence.results.length, 1)
      assert.equal(trial.evidence.results[0].scenario, 'delay')
    }
    const modelInput = $('#policyFile')
    Object.defineProperty(modelInput, 'files', {
      value: [{ name: 'private-company.onnx', size: 9001 }]
    })
    await modelInput.onchange()
    assert.match($('#policyStatus').textContent, /File rejected/)
    const diagnosticText = await save('#engDiagnostics').text()
    assert.doesNotMatch(diagnosticText, /private-company|File rejected|Choose a |traceHash|\.onnx/)
    const diagnostics = JSON.parse(diagnosticText)
    assert.equal(diagnostics.source, recorded ? 'recorded' : 'worker')
    assert.ok(diagnostics.spans.some((s) => s.name === 'policy.import' && s.status === 'error'))
    assert.ok(diagnostics.spans.some((s) => s.name === 'design.rank' && s.status === 'ok'))
    if (!recorded)
      assert.ok(diagnostics.spans.some((s) => s.name === 'policy.benchmark' && s.status === 'ok'))
    desk('design')
    assert.equal($('#designPoint').value, '8')
    $('#designGuard').click()
    $('#designGripWalk').click()
    await ready()
    const scenario = JSON.parse(await save('#save').text()).original
    assert.equal(scenario.identity.at, recorded ? 100 : 65)
    assert.equal(scenario.identity.friction, 0.4)
    $('#engineeringOpen').click()
    desk('fleet')
    change('#fleetStudy', 'moderate')
    if (!recorded) {
      $('[data-condition="push"]').click()
      change('#fleetMission', 1)
      $('#fleetReplay').click()
      await ready()
      const mission = JSON.parse(await save('#save').text()).original
      assert.equal(mission.traceHash, report.missions[0].candidate.traceHash)
    } else $('dialog').close()
    $('#reset').click()
    await ready()
    change('#duration', 600)
    await ready()
    console.log(
      'Engineering passed · rollout, loss, fixture, follow-up, trade-off, ONNX, report and walk'
    )
  } finally {
    proto.click = click
  }
}
