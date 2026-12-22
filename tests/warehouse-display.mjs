// Dispatch the real recorded route into a probe in place of WebGL. Geometry
// and physical model tests live separately so this cannot certify pixels.
import assert from 'node:assert/strict'
import { showFleet } from '../frontend/warehouse-fleet.js'
import { openWarehouse } from '../frontend/warehouse-view.js'
import { warehouseMap, project } from '../frontend/warehouse-map.js'
import { showResult } from '../frontend/warehouse-results.js'
import { pathDecision } from '../frontend/warehouse-decision.js'
import { DEFAULT_ROUTE, routeSeeds } from '../frontend/warehouse.js'

const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
const win = new Window()
const doc = win.document
globalThis.document = doc
globalThis.window = win
globalThis.matchMedia = () => ({ matches: true })
doc.body.innerHTML = '<main></main><dialog><article></article></dialog><div id="floor"></div>'
const $ = (selector) => doc.querySelector(selector)
const dialog = $('dialog')
let frame,
  session,
  exported,
  disposed = 0
const cinema = () =>
  Object.assign(
    (a, b, context) => {
      frame = context
    },
    {
      dispose() {
        disposed++
      }
    }
  )
try {
  openWarehouse(dialog, {
    recorded: true,
    cinema,
    save: (s) => (exported = s),
    release: (s) => (session = s)
  })
  assert.equal(frame.view, 'wide')
  assert.equal(frame.trials.length, 2)
  assert.equal(frame.trials[frame.index].frames[0].xquat.length, 64)
  // Instrument changes keep the selected trial and the same simulation tick.
  const signal = $('#routeSignal')
  const graph = $('#warehouseSteering')
  const scrub = $('#warehouseScrub')
  const chosen = frame.trials[frame.index]
  assert.equal(signal.value, 'yaw')
  assert.match($('.whLegend').textContent, /Trained.*Starting/)
  assert.equal(frame.tick, 363)
  assert.equal(scrub.max, '600')
  assert.match(
    $('#warehouseFinding').textContent,
    /Delivery 01 .*Starting timed out at 12.00 s.*Trained docked at 7.26 s/
  )
  // The Factory header must inspect this report even when a separate
  // published study is available. Previewing a pair must not move the clock.
  assert.equal(doc.querySelectorAll('#routeLearning tbody tr').length, 3)
  assert.match($('#routeLearning').textContent, /reinforcement learning/)
  assert.match($('#routeLearning').textContent, /No images or depth readings/)
  const overview = $('#routeOverview')
  assert.equal(overview.hidden, false)
  assert.equal($('#routeReference').parentNode.id, 'routeLinks')
  overview.click()
  assert.ok($('#routeFleetDialog').open)
  assert.equal(session, undefined)
  assert.equal($('#rfTitle').textContent, $('#warehouseResult').textContent)
  assert.equal($('#rfAdvice').textContent, $('#pathVerdict').textContent)
  assert.match($('#rfSource').textContent, /Recorded · Clear floor · 3 paired tests/)
  assert.ok($('#rfWiden').hidden)
  assert.match($('.rf-rates').textContent, /Starting 2\/3 .*67%.*Trained 3\/3 .*100%/)
  assert.match(
    $('#rfReading').textContent,
    /Starting timed out at 12.00 s.*Trained docked at 7.26 s/
  )
  assert.equal($('.rf-misses'), null)
  assert.equal($('[data-side="1"] i').getAttribute('style'), 'width:100%')
  assert.match($('[data-inspect="1"]').textContent, /Inspect Trained · Docked at 7.26 s/)
  assert.match($('[data-side="1"] .rf-config').textContent, /Cruise 25 cm.s · Steering gain/)
  assert.equal(doc.querySelectorAll('[id="whGrid"]').length, 1)
  assert.equal(doc.querySelectorAll('[id="rf1Grid"]').length, 1)
  assert.deepEqual(
    [...doc.querySelectorAll('.rf-score b')].map((e) => e.textContent),
    ['2 of 3 docked', '3 of 3 docked']
  )
  assert.match(
    $('.rf-summary').textContent,
    /1 Trained only.*0 Starting only.*2 both docked.*0 both failed/
  )
  const plotted = $('[data-side="1"] [data-active] polyline')
  assert.equal(
    plotted.getAttribute('points'),
    chosen.frames.map(({ x, y }) => project([x, y])).join(' ')
  )
  $('[data-test="2"]').click()
  assert.equal(doc.querySelectorAll('[data-trace="2"][data-active]').length, 2)
  $('#rfSave').click()
  assert.equal(exported.after.length, 3)
  assert.equal(exported.inspection.hash, chosen.hash)
  assert.equal(exported.inspection.tick, frame.tick)
  assert.equal(exported.decision.headline, $('#rfTitle').textContent)
  assert.equal(frame.tick, 363)
  $('#rfBack').click()
  assert.equal($('#routeFleetDialog'), null)
  assert.equal(doc.activeElement, overview)
  // A stale decision must not survive incomplete repeat evidence, even if
  // both trajectories and their original verdict are still available.
  const incomplete = {
    ...exported,
    after: exported.after.map((t, i) => (i ? t : { ...t, repeat: null }))
  }
  showFleet(overview, incomplete, {
    labels: ['Starting', 'Trained'],
    selected: 1,
    decision: exported.decision,
    source: 'Recorded',
    headline: exported.decision.headline,
    verdict: exported.decision.verdict
  })
  assert.equal($('#rfTitle').textContent, 'Comparison withheld')
  assert.equal($('#rfAdvice').textContent, 'No decision')
  assert.equal(doc.querySelectorAll('.rf-strip [data-kind="raw"]').length, 3)
  assert.equal($('#rfTiming').textContent, '')
  $('#rfBack').click()
  overview.click()
  assert.equal($('[data-test="0"]').getAttribute('aria-pressed'), 'true')
  $('[data-test="1"]').click()
  $('[data-inspect="0"]').click()
  assert.equal($('#scopePair').value, '2')
  assert.equal(doc.activeElement, scrub)
  assert.equal(frame.tick, frame.trials[0].tick)
  $('#routeDecisive').click()
  assert.equal(frame.tick, 363)
  const reason = $('#warehouseFinding').textContent
  assert.equal(
    $('#scopeSpan').textContent,
    'Trained ends at 7.26 s · Starting continues to 12.00 s'
  )
  assert.equal($('#scopeEnd').style.left, '60.5%')
  assert.equal($('.whLegend b').textContent, '0.00 rad/s')
  scrub.value = scrub.max
  scrub.oninput()
  assert.equal($('.whLegend b').textContent, 'Ended')
  assert.equal($('.whLegend time').textContent, 'at 7.26 s')
  assert.ok($('.whPoints i').hidden)
  assert.equal(frame.tick, 600)
  $('#scopePair').value = '0'
  $('#scopePair').onchange()
  assert.equal(frame.tick, 600)
  assert.equal($('#scopeEnd').hasAttribute('data-peer'), true)
  assert.equal($('#warehouseFinding').textContent, reason)
  $('#scopePair').value = '5'
  $('#scopePair').onchange()
  assert.match($('#warehouseSelected').textContent, /Test 3 · Trained/)
  assert.equal($('#routeAll'), null)
  assert.equal($('#routeFleet').hidden, true)
  assert.equal($('#routeFleet').onclick, null)
  assert.equal($('#routeOverview').textContent, 'Route fleet · Compare paths')
  assert.equal($('#routeDecisive').textContent, 'Inspect delivery 01 →')
  assert.match($('#warehouseScore').textContent, /2.58 s faster.*2 shared finishes/)
  assert.match(
    $('#warehousePairs [aria-pressed=true]').getAttribute('aria-label'),
    /^Test 3, Trained, Docked · \d+\.\d{2} s$/
  )
  $('#routeDecisive').click()
  assert.equal(doc.activeElement, scrub)
  assert.equal(frame.tick, 363)
  assert.equal(frame.trials[frame.index], chosen)
  $('#warehouseSelected').click()
  assert.equal(frame.tick, chosen.tick)
  assert.equal($('#warehousePlay').textContent, 'Play')
  assert.match($('#scopeGuide').textContent, /Left .* Right/)
  scrub.value = '362'
  scrub.oninput()
  signal.value = 'joint'
  signal.onchange()
  assert.deepEqual(
    [...doc.querySelectorAll('.whLegend time')].map((el) => el.textContent),
    ['7.20 s', '7.24 s']
  )
  assert.match($('[data-ps=clock]').textContent, /Held pose 7\.20 s · Command 7\.20 s/)
  signal.value = 'yaw'
  signal.onchange()
  scrub.value = '140'
  scrub.oninput()
  const yaw = graph.querySelector('polyline').getAttribute('points')
  for (const name of ['speed', 'tilt', 'joint']) {
    signal.value = name
    signal.onchange()
    assert.notEqual(graph.querySelector('polyline').getAttribute('points'), yaw)
    assert.equal(frame.tick, 140)
    assert.equal(frame.trials[frame.index], chosen)
  }
  const firstJoint = graph.querySelector('polyline').getAttribute('points')
  $('#scopeMotor').value = '12'
  $('#scopeMotor').onchange()
  assert.equal($('.psSelect select').value, '12')
  assert.notEqual(graph.querySelector('polyline').getAttribute('points'), firstJoint)
  signal.value = 'yaw'
  signal.onchange()
  scrub.getBoundingClientRect = () => ({ width: 600, left: 20 })
  scrub.onpointermove({ pointerType: 'mouse', buttons: 0, clientX: 320 })
  assert.match($('.whPeek').textContent, /6\.00 s/)
  assert.equal(frame.tick, 140)
  scrub.onpointerleave()
  assert.ok($('.whPeek').hidden)
  $('#scopeExpand').click()
  assert.ok($('#warehouse').hasAttribute('data-wide-plot'))
  $('#scopeExpand').dispatchEvent(
    new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  )
  assert.ok(!$('#warehouse').hasAttribute('data-wide-plot'))
  // The compact result action must open the current trace, without
  // seeking to the decision pair or building a second playback surface.
  const shortcut = $('#routeGraph')
  const pair = $('#scopePair').value
  shortcut.click()
  assert.equal(doc.activeElement, $('#scopeExpand'))
  assert.equal($('#scopeExpand').getAttribute('aria-pressed'), 'true')
  assert.equal($('#warehouseScrub'), scrub)
  assert.equal(frame.tick, 140)
  assert.equal($('#scopePair').value, pair)
  $('#scopeExpand').click()
  assert.equal(doc.activeElement, shortcut)
  assert.equal(frame.tick, 140)
  $('[data-camera="follow"]').click()
  assert.equal(frame.view, 'follow')
  $('[data-pane="epochs"]').click()
  $('#learningLink').click()
  assert.equal($('#warehouse').dataset.view, 'epochs')
  assert.equal($('#moreTraining'), null)
  assert.equal($('#attemptHistory').open, false)
  assert.match($('#attemptHistory summary').textContent, /all 12 attempts/)
  assert.equal($('#warehouseFaster').closest('.whOutcome'), $('.whOutcome'))
  assert.match($('.whRoundStrip button').getAttribute('aria-label'), /4 of 4 docked/)
  $('.whRoundStrip button').click()
  assert.match($('#warehouseSelected').textContent, /Epoch 1 · Trial 2/)
  assert.equal($('#attemptHistory').open, false)
  assert.match($('#pathLearning').textContent, /Round 1/)
  const zoom = $('#searchZoom')
  // Exercise the contents separately from native popover rendering.
  zoom.onbeforetoggle({ newState: 'open' })
  assert.equal($('#rounds').children.length, 3)
  $('#rounds button').click()
  assert.equal($('#zoomTrials').children.length, 4)
  const replay = $('#zoomTrials button')
  replay.onfocus()
  assert.equal($('#zoomPlot [data-chosen]').getAttribute('visibility'), 'visible')
  let closed = false
  zoom.hidePopover = () => {
    closed = true
  }
  replay.click()
  assert.ok(closed)
  assert.match($('#warehouseSelected').textContent, /Epoch 1 · Trial 1/)
  assert.equal($('.whLegend').children.length, 1)
  assert.equal(frame.trials.length, 4)
  $('#warehouseScrub').value = '102'
  $('#warehouseScrub').oninput()
  assert.equal(frame.tick, 102)
  $('[data-pane="sensors"]').click()
  $('.psSelect select').value = '10'
  $('.psSelect select').onchange()
  $('#plotJoint').click()
  assert.equal(signal.value, 'joint')
  assert.equal($('#scopeMotor').value, '10')
  assert.equal(frame.tick, 102)
  $('#scopeExpand').click()
  assert.equal(doc.activeElement, $('#plotJoint'))
  $('#pathRelease').click()
  assert.match($('#routeEvidence').textContent, /Epoch 1/)
  $('#scopeExpand').click()
  $('#routeReference').click()
  assert.equal(disposed, 0)
  assert.equal($('#warehouseScrub').value, '102')
  // Presentation-only fixture. No recorded paths or synthetic motion.
  const outcomes = (trained) =>
    routeSeeds(20).map((seed, i) => ({
      seed,
      prefix: String(seed),
      hash: 'fixture',
      repeat: 'fixture',
      outcome: trained && [0, 1, 2, 13].includes(i) ? 'Docked' : 'Timeout',
      tick: 600
    }))
  const fixture = {
    route: DEFAULT_ROUTE,
    hazards: [],
    epochs: [],
    verified: true,
    before: outcomes(false),
    after: outcomes(true),
    initial: { speed: 0.2, gain: 0.6 },
    policy: { speed: 0.25, gain: 1 }
  }
  const decision = pathDecision(fixture)
  assert.equal(decision.promote, false)
  const result = showResult($, fixture, decision, ['Starting', 'Trained'], {
    source: 'Test fixture'
  })
  assert.equal(result.headline, 'Trained docked 4 of 20 times')
  assert.match(result.verdict, /Keep the starting controller.*4 more deliveries.*16 still failed/)
  dialog.close()
  assert.equal(disposed, 1)
  openWarehouse(dialog, { recorded: true, cinema, resume: session })
  assert.equal(frame.view, 'follow')
  assert.equal($('#routeSignal').value, 'joint')
  assert.equal($('#scopeMotor').value, '10')
  assert.equal($('#scopeExpand').getAttribute('aria-pressed'), 'true')
  assert.equal(frame.tick, 102)
  assert.equal(frame.trials.length, 4)
  assert.equal($('.psSelect select').value, '10')
  assert.equal($('#warehouse').dataset.view, 'mission')
  $('[data-camera="map"]').click()
  assert.equal(disposed, 2)
  dialog.close()
  // Stop an extended search before any trial completes. The original
  // replay, sample and action should be ready for another attempt.
  {
    let release
    openWarehouse(dialog, {
      recorded: false,
      run: () =>
        new Promise((resolve) => {
          release = resolve
        })
    })
    assert.match($('#whRunPlan').textContent, /12 attempts.*24 simulations/)
    $('#warehouseExample').click()
    const completedPlan = $('#whRunPlan').textContent
    assert.match(completedPlan, /3 rounds of training.*3 paired tests/)
    $('[data-pane="setup"]').click()
    $('#fleetSize').value = '20'
    $('#fleetSize').oninput()
    assert.match($('#whRunPlan').textContent, /92 simulations/)
    $('#pathRelease').click()
    assert.equal($('#whRunPlan').textContent, completedPlan)
    $('[data-pane="tests"]').click()
    $('#learningLink').click()
    $('.whRoundStrip button').click()
    $('#warehouseScrub').value = '107'
    $('#warehouseScrub').oninput()
    const pending = $('#moreTraining').onclick()
    $('#warehouseStop').click()
    release({ runtime: { integration: 'probe' } })
    await pending
    assert.equal($('#warehouse').dataset.view, 'epochs')
    assert.match($('#warehouseSelected').textContent, /Epoch 1 · Trial 2/)
    assert.equal($('#warehouseScrub').value, '107')
    assert.match($('#whRunPlan').textContent, /Kept 3 rounds/)
    assert.equal(doc.activeElement, $('#moreTraining'))
    dialog.close()
  }
  // Inspect the actual request on both paths. Stop before the worker
  // returns, so these probes cannot invent a successful comparison.
  for (const practice of [false, true]) {
    let requested, release
    openWarehouse(dialog, {
      recorded: false,
      run(request) {
        requested = request.policy
        return new Promise((resolve) => {
          release = resolve
        })
      }
    })
    $('#warehouseExample').click()
    assert.ok($('#routeFleet').classList.contains('whPrimary'))
    assert.equal($('#pathNext').classList.contains('whPrimary'), false)
    $(practice ? '#pathNext' : '[data-pane="setup"]').click()
    $('[data-hazard="push"]').click()
    $('#pathTimed').click()
    const probe = $('#warehouseRetest').onclick()
    assert.deepEqual(requested, practice ? { speed: 0.25, gain: 4.047 } : { speed: 0.2, gain: 0.6 })
    $('#warehouseStop').click()
    release({ runtime: { integration: 'probe' } })
    await probe
    $('#routeDiscard').click()
    $('[data-pane="setup"]').click()
    $('[data-hazard="push"]').click()
    assert.match($('#warehouseRetest').textContent, /Test saved policy · 20 cm/)
    dialog.close()
  }
  // A first live launch must leave the setup modal immediately. Stop
  // between worker replies and confirm it offers another run on this plan.
  let active, finish, received
  openWarehouse(dialog, {
    recorded: false,
    activate(session) {
      active = session
      $('main').append(session.root)
    },
    run(request) {
      received = request
      return new Promise((resolve) => {
        finish = resolve
      })
    }
  })
  assert.ok(dialog.open)
  $('[data-hazard="push"]').click()
  assert.ok($('#warehouseTrain').disabled)
  assert.equal($('#warehouseTrain').getAttribute('aria-describedby'), 'warehouseStatus')
  assert.match($('#warehouseStatus').textContent, /Side push.*point on the path.*Use timing/)
  $('#pathTimed').click()
  assert.equal($('#warehouseTrain').disabled, false)
  assert.ok(!$('#warehouseTrain').hasAttribute('aria-describedby'))
  assert.doesNotMatch($('#warehouseStatus').textContent, /Use timing/)
  $('#pathMove').click()
  assert.ok($('#warehouseTrain').disabled)
  $('#pathClear').click()
  assert.equal($('#warehouseTrain').disabled, false)
  assert.doesNotMatch($('#warehouseStatus').textContent, /Use timing/)
  $('#routeEpochs').value = '5'
  $('#routeSpeed').value = '28'
  $('#routeGain').value = '3'
  $('#routeGain').oninput()
  assert.match($('#routeTurn').textContent, /1.20 rad.*turn limit/)
  assert.match($('#trainingBudget').textContent, /5 epochs/)
  const firstRun = $('#warehouseTrain').onclick()
  assert.ok($('main > #warehouse[data-running]'))
  assert.equal(dialog.open, false)
  assert.deepEqual(received.policy, { speed: 0.28, gain: 3 })
  assert.match($('#whRunPlan').textContent, /20 attempts/)
  assert.equal($('#trainingBoard').hidden, false)
  assert.equal($('#trainingRounds').querySelectorAll('b').length, 20)
  assert.equal($('#trainingPairs').children.length, 3)
  assert.equal(doc.activeElement, $('#warehouseStop'))
  $('#warehouseStop').click()
  finish({ runtime: { integration: 'probe' } })
  await firstRun
  assert.equal($('#trainingBoard').hidden, true)
  assert.match($('#warehouseStatus').textContent, /Stopped/)
  assert.equal($('#warehouseTrain').disabled, false)
  assert.equal($('#routeSpeed').value, '28')
  active.dispose()
  assert.equal($('#warehouse'), null)
  const map = warehouseMap($('#floor'), DEFAULT_ROUTE, null, null)
  const h = (at, kind, position) => ({ kind, at, hit: position, position })
  const trials = [
    {
      frames: [{ x: 0, y: 0, tick: 0, heading: 0 }],
      hazards: [h(70, 'push', [0.59, 0.16]), h(30, 'delay', [0.29, 0.16])]
    }
  ]
  const hit = $('#floor .whHit')
  for (const [tick, position] of [
    [35, '205,100'],
    [80, '355,100'],
    [60, '205,100']
  ]) {
    map.show(trials, 0, tick)
    assert.equal(hit.getAttribute('transform'), 'translate(' + position + ')')
  }
  map.show(trials, 0, 0)
  assert.equal(hit.getAttribute('visibility'), 'hidden')
  console.log(
    'Route display passed · 3D dispatch, follow, epoch, selected joint, resume, multi-site backward scrub'
  )
} finally {
  await win.happyDOM.close()
}
