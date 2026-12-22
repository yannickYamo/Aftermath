import assert from 'node:assert/strict'

// Count docks independently from the exported worker trials. This catches a
// correct-looking chart wired to the wrong experiment or stale results.
function checkRouteFleet(window, run) {
  const doc = window.document
  const $ = (s) => doc.querySelector(s)
  const count = run.before.length
  const tick = $('#warehouseScrub').value
  const active = $('#warehouse').dataset.view
  $('#routeOverview').click()
  assert.equal($('#fleetLab'), null)
  assert.ok($('#routeFleetDialog').open)
  assert.equal($('#rfAdvice').textContent, $('#pathVerdict').textContent)
  assert.equal($('#rfTitle').textContent, $('#warehouseResult').textContent)
  if (run.fleet)
    assert.ok($('#rfSource').textContent.includes('Includes the first ' + run.fleet.previousPairs))
  assert.equal(doc.querySelectorAll('.rf-strip button').length, count)
  assert.equal(doc.querySelectorAll('.rf-maps [data-trace]').length, 2 * count)
  assert.match(
    $('.rf-notes').textContent,
    new RegExp(2 * count + '/' + 2 * count + ' repeats matched')
  )
  const labels = run.trainedOn
    ? ['Reference', 'Challenge']
    : run.startingFault
      ? ['Saved', 'Retrained']
      : ['Starting', 'Trained']
  for (const [side, trials] of [run.before, run.after].entries()) {
    const plot = $('.rf-plot[data-side="' + side + '"]')
    assert.equal(plot.querySelector('strong').textContent, labels[side])
    const docks = trials.filter((t) => t.outcome === 'Docked').length
    assert.equal(plot.querySelector('b').textContent, docks + ' of ' + count + ' docked')
    assert.equal(
      plot.querySelector('i').getAttribute('style'),
      'width:' + (100 * docks) / count + '%'
    )
    if (run.trainedOn) {
      assert.doesNotMatch(plot.querySelector('.rf-config').textContent, /Steering gain/)
      if (!side && run.trainedOn === 'none')
        assert.equal(plot.querySelector('.rf-config').textContent, 'Clear floor')
    } else {
      assert.match(plot.querySelector('.rf-config').textContent, /Cruise .* cm.s · Steering gain/)
    }

    for (const [index, t] of trials.entries()) {
      const points = plot
        .querySelector('[data-trace="' + index + '"] polyline')
        .getAttribute('points')
      assert.equal(
        points,
        t.frames
          .map(({ x, y }) => Math.round((x + 0.12) * 500) + ',' + Math.round((0.36 - y) * 500))
          .join(' ')
      )
    }
  }
  for (const [i, t] of run.before.entries()) {
    const a = t.outcome === 'Docked',
      b = run.after[i].outcome === 'Docked'
    const kind = a ? (b ? 'both' : 'lost') : b ? 'gain' : 'neither'
    assert.equal($('[data-test="' + i + '"]').dataset.kind, run.verified ? kind : 'raw')
  }
  if (!run.verified) assert.doesNotMatch($('.rf-summary').textContent, /gained|lost|faster|slower/)
  $('.rf-strip button:last-child').click()
  assert.match($('#rfReading').textContent, new RegExp('Seed ' + run.after.at(-1).seed))
  assert.equal($('#rfWiden').hidden, count === 20)
  $('#rfBack').click()
  assert.equal(doc.activeElement, $('#routeOverview'))
  assert.equal($('#warehouseScrub').value, tick)
  assert.equal($('#warehouse').dataset.view, active)
}

// Reproduce the 10-pair Side push view and widen from inside its graph.
async function widenTimedPush(window, read) {
  const $ = (s) => window.document.querySelector(s)
  $('#fleetSize').value = '10'
  $('#fleetSize').oninput()
  await $('#warehouseTrain').onclick()
  const first = await read()
  checkRouteFleet(window, first)
  assert.equal(first.decision.promote, false)
  assert.equal(first.decision.practice, true)
  $('#routeOverview').click()
  assert.match($('#rfSource').textContent, /Live · Side push · 10 paired tests/)
  assert.match($('#rfAdvice').textContent, /Promising on 10 pairs/)
  assert.match($('#rfWiden').textContent, /Test more starts · 10 → 20 total/)
  console.log('10 pairs', $('#rfTitle').textContent, $('.rf-summary').textContent.trim())
  $('#rfWiden').click()
  assert.equal($('#routeFleetDialog'), null)
  assert.ok($('#warehouse').hasAttribute('data-running'))
  const limit = Date.now() + 240000
  while ($('#warehouse').hasAttribute('data-running') && Date.now() < limit)
    await new Promise((resolve) => setTimeout(resolve, 100))
  assert.ok(!$('#warehouse').hasAttribute('data-running'))
  const full = await read()
  assert.deepEqual(full.policy, first.policy)
  assert.equal(full.fleet.previousPairs, 10)
  for (const side of ['before', 'after']) {
    assert.deepEqual(
      full[side].slice(0, 10).map((t) => t.hash),
      first[side].map((t) => t.hash)
    )
  }
  return full
}

// Optional long check. Exercise the full-size fleet through the production
// worker and its export instead of calling the optimizer directly.
export async function factoryTwenty(window, read) {
  const $ = (s) => window.document.querySelector(s)
  assert.match($('#factoryShortcut').textContent, /Draw a Factory route/)
  $('#factoryShortcut').click()
  assert.equal($('#warehouseTrain').textContent, 'Train controller →')
  $('[data-hazard="push"]').click()
  $('#pathTimed').click()
  $('#fleetSize').value = '20'
  $('#fleetSize').oninput()
  assert.match($('#routeSizeHelp').textContent, /80 simulations/)
  let run
  if (process.argv.includes('--from-ten')) run = await widenTimedPush(window, read)
  else {
    await $('#warehouseTrain').onclick()
    run = await read()
  }
  checkRouteFleet(window, run)
  assert.equal(run.epochs.length, 3)
  assert.equal(run.decision.promote, true)
  assert.match($('#pathVerdict').textContent, /Switch to the trained controller on this path/)
  assert.equal(run.after.length, 20)
  assert.equal(run.before.length, 20)
  assert.equal(run.hazards[0].kind, 'push')
  assert.equal(new Set(run.after.map((t) => t.seed)).size, 20)
  for (const [i, t] of run.after.entries()) {
    const other = run.before[i]
    assert.equal(other.seed, t.seed)
    assert.equal(other.prefix, t.prefix)
    assert.equal(t.at, other.at)
    assert.equal(t.hash, t.repeat)
    assert.equal(other.hash, other.repeat)
  }
  assert.match($('#routeGate').textContent, /40 of 40 repeats matched/)
  assert.ok($('#routeFleet').hidden)
  assert.equal($('#routeFleet').onclick, null)
  assert.equal($('#routeAll'), null)
  assert.equal($('#pathTests').hidden, false)
  assert.equal($('#fleetLab'), null)
  assert.equal($('#warehousePairs').querySelectorAll('button').length, 40)
  $('#warehousePairs').lastElementChild.lastElementChild.click()
  assert.match($('#warehouseSelected').textContent, /Test 20/)
  $('[data-pane="mission"]').click()
  assert.match($('#routeEvidence').textContent, new RegExp('Seed ' + run.after[19].seed))
  console.log(
    JSON.stringify({
      mode: 'live worker',
      hazards: run.hazards,
      route: run.route,
      training: run.epochs.length * 4,
      pairs: run.after.length,
      verified: run.verified,
      decision: run.decision,
      outcomes: run.after.map((t, i) => [t.seed, run.before[i].outcome, t.outcome])
    })
  )
}

async function comparePractice(window, read) {
  const $ = (s) => window.document.querySelector(s)
  const original = await read()
  $('#learningLink').click()
  assert.equal($('#warehouse').dataset.view, 'epochs')
  assert.match($('#moreTraining').textContent, /Try 5 rounds/)
  $('.whRoundStrip button').click()
  assert.match($('#warehouseSelected').textContent, /Epoch 1 · Trial 2/)
  assert.equal($('.whRoundStrip button').getAttribute('aria-pressed'), 'true')
  const run = $('#moreTraining').onclick()
  await $('#moreTraining').onclick()
  await run
  assert.ok($('.whContrast'), $('#whRunPlan').textContent)
  const extended = await read()
  assert.deepEqual(
    extended.budget.previousRuns.map((t) => t.hash),
    original.after.map((t) => t.hash)
  )
  assert.deepEqual(
    extended.before.map((t) => t.hash),
    original.before.map((t) => t.hash)
  )
  assert.equal(extended.budget.verified, true)
  assert.equal(extended.epochs.length, 5)
  assert.equal($('#trainingRounds').children.length, 5)
  assert.equal($('#moreTraining'), null)
  assert.match($('.whContrast').textContent, /Against 3 rounds.*0 gained.*0 lost.*faster/)
  assert.match($('.whContrast').textContent, /5 rounds with the starting settings/)
  assert.equal($('#warehouse').dataset.view, 'epochs')
  assert.equal($('#warehouseProgress').max, 32)
  assert.match($('#trainingComparison').textContent, /Starting 2.3.*Trained 3.3/)
  console.log('Practice comparison', $('.whContrast').textContent.trim().replace(/\s+/g, ' '))
  $('#undoTraining').click()
  assert.equal($('#warehouse').dataset.view, 'epochs')
  assert.match($('#warehouseSelected').textContent, /Epoch 1 · Trial 2/)
  assert.equal($('#routeEpochs').value, '3')
  assert.equal($('#undoTraining'), null)
  const restored = await read()
  assert.deepEqual(restored.policy, original.policy)
  assert.equal(restored.budget, undefined)
  assert.deepEqual(restored.log, original.log)
  assert.notEqual(extended.log.investigationId, original.log.investigationId)
  $('[data-pane=tests]').click()
  $('#routeDecisive').click()
}

// The longer retrain can beat the shorter retrain while losing a
// delivery against the saved controller. Keep the two comparisons distinct.
async function slickPractice(window, read) {
  const $ = (s) => window.document.querySelector(s)
  $('#factoryShortcut').click()
  $('#warehouseExample').click()
  const original = await read()
  $('#pathNext').click()
  $('[data-hazard="slip"]').click()
  $('#pathTimed').click()
  assert.match($('#whRunPlan').textContent, /Keep settings fixed · 12 simulations/)
  assert.match($('#routeSizeHelp').textContent, /3 starts × 2 conditions × 2 runs/)
  await $('#warehouseRetest').onclick()
  const challenge = await read()
  assert.deepEqual(challenge.policy, original.policy)
  assert.match(challenge.decision.totals, /3 of 3 → 1 of 3/)
  await $('#pathNext').onclick()
  const short = await read()
  assert.deepEqual(short.initial, original.policy)
  assert.match(short.decision.totals, /1 of 3 → 0 of 3/)
  $('#learningLink').click()
  await $('#moreTraining').onclick()
  const longer = await read()
  assert.equal(longer.epochs.length, 5, $('#whRunPlan').textContent)
  assert.deepEqual(longer.initial, short.initial)
  assert.equal(longer.startingFault, short.startingFault)
  assert.equal(longer.budget.verified, true)
  assert.match(
    $('.whContrast').textContent,
    /Against 3 rounds.*1 gained · 0 lost · 1 new safety failure/
  )
  assert.match($('.whContrast').textContent, /5 rounds with the saved settings/)
  assert.match(longer.decision.totals, /1 of 3 → 1 of 3/)
  assert.equal(longer.decision.regression, true)
  assert.equal(longer.decision.promote, false)
  assert.equal(longer.decision.verdict, 'Keep the saved controller')
  assert.equal(longer.before[1].outcome, 'Docked')
  assert.equal(longer.after[1].outcome, 'Timeout')
  $('#undoTraining').click()
  const undo = await read()
  assert.deepEqual(undo.log, short.log)
  assert.deepEqual(undo.policy, short.policy)
  console.log('Slick floor passed · challenge, two budgets, saved delivery lost, undo')
}

// Run against the bundled page. The live branch goes through the actual
// worker, including an edited route, transfer check and retraining.
export async function warehousePath(window, read) {
  if (read && process.argv.includes('--training-challenge')) return slickPractice(window, read)
  const $ = (s) => window.document.querySelector(s)
  const pausedWalk = [$('#clock').textContent, $('#evidence h2').textContent]
  const visitStudy = (back) => {
    const route = $('#warehouse')
    const previousPane = route.dataset.view
    const opener = $('#routeReference')
    assert.match(opener.textContent, /80 published walks/)
    assert.match(opener.textContent, /Other study · 80 published walks/)
    assert.match(opener.getAttribute('aria-label'), /Separate study/)
    assert.doesNotMatch(opener.textContent, /Fleet test/)
    assert.ok(!opener.closest('[hidden]'))
    opener.focus()
    opener.click()
    const overlay = $('#fleetLab').closest('dialog')
    assert.ok(overlay.open)
    assert.equal(window.document.activeElement, $('#fleetPath'))
    assert.equal($('#engineering [data-desk]'), null)
    assert.equal($('#fleetDesign'), null)
    assert.equal(window.document.querySelectorAll('#fleetLab [data-track]').length, 160)
    assert.match($('#fleetPath').textContent, /Back to your route/)
    // Inspecting a flagged walk in this study used to destroy the route.
    $('[data-mission="3"]').click()
    $('#fleetInvestigate').click()
    assert.equal($('#fleetMission').value, '22')
    assert.equal($('#fleetReplay'), null)
    $('#fleetAdvance').click()
    assert.equal(window.document.querySelectorAll('.fc-cell').length, 4)
    if (back) $('#fleetPath').click()
    else overlay.close()
    assert.equal(window.document.querySelectorAll('dialog').length, 1)
    assert.equal(window.document.activeElement, opener)
    assert.equal($('#warehouse'), route)
    assert.equal(route.dataset.view, previousPane)
    assert.deepEqual([$('#clock').textContent, $('#evidence h2').textContent], pausedWalk)
  }
  assert.equal($('#engineeringOpen').getAttribute('aria-label'), 'Investigate walk')
  $('#experiment').click()
  $('#warehouseMode').click()
  const recorded = !read
  if (!recorded) {
    assert.ok($('dialog[open] #warehouse'))
    assert.equal($('main #warehouse'), null)
    $('#fleetRecipe').open = true
    $('#routeSpeed').value = '22'
    $('#routeSpeed').oninput()
    $('#fleetSize').value = '20'
    $('#fleetSize').oninput()
    assert.match($('#routeSizeHelp').textContent, /80 simulations/)
    assert.match($('#whRunPlan').textContent, /12 attempts.*80 checks.*92 simulations/)
    visitStudy(true)
    assert.ok($('dialog[open] #warehouse'))
    assert.equal($('#routeSpeed').value, '22')
    assert.equal($('#fleetSize').value, '20')
    assert.ok($('#fleetRecipe').open)
    $('#routeDefaults').click()
    $('#fleetRecipe').open = false
    $('#warehouseExample').click()
    await comparePractice(window, read)
  }
  const assertMain = () => {
    assert.ok($('main[data-factory] > #warehouse'))
    assert.equal($('dialog').open, false)
    assert.equal($('#walkContext').hidden, false)
    assert.equal(window.document.querySelectorAll('#warehouse').length, 1)
  }
  assertMain()
  assert.equal($('#engineeringOpen').getAttribute('aria-label'), 'Investigate run')
  assert.match($('#pathTotals').textContent, /2 of 3 → 3 of 3/)
  const pane = (name) => $('[data-pane="' + name + '"]').click()
  assert.match($('#warehouseResult').textContent, /One more delivery finished/)
  assert.match($('#pathVerdict').textContent, /Promising on 3 pairs/)
  assert.doesNotMatch($('#pathVerdict').textContent, /Switch to/)
  if (recorded) assert.match($('#pathVerdict').textContent, /live lab/)
  assert.equal($('#warehouse').dataset.view, 'tests')
  $('#warehousePairs button').click()
  $('#warehouseScrub').value = '141'
  $('#warehouseScrub').oninput()
  pane('sensors')
  $('.psSelect select').value = '10'
  $('.psSelect select').onchange()
  $('#engineeringOpen').click()
  assertMain()
  assert.equal($('#fleetLab'), null)
  assert.equal($('#warehouse').dataset.view, 'mission')
  assert.equal($('.psSelect select').value, '10')
  assert.match($('#routeEvidence').textContent, /Test 1 · Starting/)
  assert.equal($('#warehouseScrub').value, '141')
  for (const name of ['epochs', 'design', 'tests', 'mission']) {
    pane(name)
    assertMain()
    assert.equal($('#warehouse').dataset.view, name)
    assert.equal($('#warehouseScrub').value, '141')
    assert.match($('#warehouseSelected').textContent, /Test 1 · Starting/)
    assert.equal($('.psSelect select').value, '10')
    assert.equal($('#fleetLab'), null)
  }
  assert.match($('#routeGate').textContent, /6 of 6 repeats matched/)
  assert.match($('#routeLearning').textContent, /12 practice runs/)
  pane('design')
  assert.match($('.whCostChart').textContent, /20\.82 s .*7\.25 s/s)
  $('#routeRecovery').value = '0'
  $('#routeRecovery').oninput()
  assert.match($('.whCostChart').textContent, /15\.82 s/)
  if (!recorded) {
    pane('setup')
    $('#routeDiscard').click()
    assert.equal($('#warehouse').dataset.view, 'design')
    assert.equal($('#routeRecovery').value, '0')
    assert.match($('.whCostChart').textContent, /15\.82 s/)
  }
  $('.whCostReplay').click()
  assert.equal($('#warehouse').dataset.view, 'mission')
  assert.match($('#routeEvidence').textContent, /Test 1 · Starting/)
  $('#warehouseScrub').value = '141'
  $('#warehouseScrub').oninput()
  $('#routeSignal').value = 'speed'
  $('#routeSignal').onchange()
  visitStudy(true)
  visitStudy(false)
  assertMain()
  assert.equal($('#routeSignal').value, 'speed')
  assert.equal($('[data-camera="map"]').getAttribute('aria-pressed'), 'true')
  assert.equal($('#warehouse').dataset.view, 'mission')
  assert.equal($('.psSelect select').value, '10')
  pane('tests')
  assert.equal($('#warehouseScrub').value, '141')
  assert.match($('#warehouseSelected').textContent, /Test 1 · Starting/)
  assert.match($('#pathTotals').textContent, /2 of 3 → 3 of 3/)
  assert.match($('#warehouseFaster').textContent, /2.58 s faster/)
  assert.equal($('#warehouseEpochs').querySelectorAll('button').length, 12)
  $('#warehousePairs button').click()
  assert.match($('#warehouseSelected').textContent, /Timeout/)
  assert.match($('#warehouseCommands').textContent, /0.36 s of 0.50 s/)
  assert.equal($('#warehouseSteering').querySelectorAll('polyline').length, 2)
  const scrub = $('#warehouseScrub')
  scrub.value = '100'
  scrub.oninput()
  assert.match($('#warehouseCommands').textContent, /rad\/s/)
  pane('sensors')
  assert.ok($('.pathSensors details').open)
  assert.equal(scrub.value, '100')
  assert.match($('[data-ps=gyro]').textContent, /rad\/s/)
  assert.match($('[data-ps=request]').textContent, /°/)
  const motor = $('.psSelect select')
  assert.equal(motor.options.length, 14)
  assert.equal(window.document.querySelectorAll('.psPlot polyline').length, 2)
  const kneePath = $('.psPlot polyline').getAttribute('points')
  assert.ok(!motor.disabled)
  motor.value = '13'
  motor.onchange()
  assert.notEqual($('.psPlot polyline').getAttribute('points'), kneePath)
  assert.match($('[data-ps=request]').textContent, /°/)
  assert.match($('[data-ps=age]').textContent, /2.00 s/)
  assert.ok(!$('.psDrive').hidden)
  assert.match($('[data-ps=torque]').textContent, /N·m/)
  scrub.value = scrub.max
  scrub.oninput()
  assert.match($('[data-ps=torque]').textContent, /End of run/)
  assert.ok($('.psScale i').hidden)
  assert.equal($('#warehouseEpochs').querySelectorAll('[data-best=true]').length, 3)
  assert.match($('#whMethod').textContent, /cross-entropy search/i)
  assert.equal($('.whTracks').children.length, 2)
  pane('epochs')
  $('#warehouseEpochs button').click()
  assert.equal(window.document.querySelectorAll('#pathSearch [data-candidate]').length, 12)
  assert.equal($('#pathSearch [data-chosen]').getAttribute('visibility'), 'visible')
  assert.equal($('.whTracks').children.length, 4)
  assert.match($('#pathLearning').textContent, /Round 1 · Trial 1/)
  assert.equal($('#routeTune').hidden, recorded)
  pane('tests')
  assert.equal($('.whTracks').children.length, 2)
  if (recorded) {
    assert.ok($('.whSetup').hidden)
    assert.equal($('.whEdit'), null)
    assert.ok($('#routeFleet').hidden)
    assert.equal($('#routeAll'), null)
    $('#routeDecisive').click()
    assert.equal($('#fleetLab'), null)
    assert.equal(window.document.activeElement, scrub)
    assert.equal(scrub.value, '363')
    assert.match(
      $('#warehousePairs [aria-pressed=true]').getAttribute('aria-label'),
      /^Test 1, Trained, Docked · \d+\.\d{2} s$/
    )
  } else {
    pane('epochs')
    $('#warehouseEpochs').querySelectorAll('button')[2].click()
    $('#routeTune').click()
    assert.equal($('#warehouse').dataset.view, 'setup')
    assert.equal(+$('#routeSpeed').value, 22.4)
    assert.equal(+$('#routeGain').value, 2.297)
    $('#routeDiscard').click()
    assert.equal($('#warehouse').dataset.view, 'epochs')
    $('#warehouseEpochs button').click()
    scrub.value = '102'
    scrub.oninput()
    pane('setup')
    $('[data-hazard="push"]').click()
    $('#pathTimed').click()
    $('#engineeringOpen').click()
    assert.match($('#routeEvidence').textContent, /Epoch 1 · Trial 1/)
    assert.equal(scrub.value, '102')
    assert.equal($('[data-pane="setup"]').textContent, 'Resume edits')
    pane('setup')
    assert.equal($('[data-hazard="push"]').getAttribute('aria-pressed'), 'true')
    assert.match($('#pathLocation').textContent, /Timed/)
    $('#routeDiscard').click()
    assert.match($('#routeEvidence').textContent, /Epoch 1 · Trial 1/)
    assert.equal(scrub.value, '102')
    pane('tests')
    const svg = $('#warehouseMap svg')
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 360 })
    const event = (clientX, clientY, target = svg) => ({
      clientX,
      clientY,
      button: 0,
      pointerId: 1,
      target
    })
    const hazard = (kind) => $('[data-hazard="' + kind + '"]').click()
    // Editing a hazard alone must not pick the preliminary winner.
    pane('setup')
    hazard('delay')
    assert.match($('#warehouseRetest').textContent, /Test saved policy · 20 cm/)
    $('#routeDiscard').click()
    assert.match($('#pathNext').textContent, /Challenge trained settings/)
    $('#pathNext').click()
    assert.equal($('#warehouse').dataset.view, 'setup')
    assert.match($('#warehouseRetest').textContent, /Test trained settings · 25 cm/)
    hazard('delay')
    assert.ok($('#warehouseRetest').disabled)
    visitStudy(false)
    assert.ok(!$('.whSetup').hidden)
    assert.equal($('[data-hazard=delay]').getAttribute('aria-pressed'), 'true')
    assert.ok($('#warehouseRetest').disabled)
    assert.equal($('#warehouseRetest').getAttribute('aria-describedby'), 'warehouseStatus')
    assert.match($('#warehouseStatus').textContent, /Sensor lag.*Use timing/)
    svg.onpointerdown(event(205, 100))
    svg.onpointerup(event(205, 100))
    assert.equal($('.whTrigger').getAttribute('transform'), 'translate(205,100)')
    assert.ok(!$('#warehouseRetest').disabled)
    assert.ok(!$('#warehouseRetest').hasAttribute('aria-describedby'))
    assert.doesNotMatch($('#warehouseStatus').textContent, /Use timing/)
    const handle = $('.whHandle')
    svg.onpointerdown(event(205, 37, handle))
    svg.onpointermove(event(355, 37))
    svg.onpointerup(event(355, 37))
    assert.equal($('.whTrigger').getAttribute('transform'), 'translate(355,100)')
    visitStudy(true)
    assert.equal($('.whTrigger').getAttribute('transform'), 'translate(355,100)')
    const challenge = $('#warehouseRetest').onclick()
    await $('#warehouseRetest').onclick()
    await challenge
    const placed = await read()
    assert.ok(placed.verified)
    assert.equal(placed.policy.speed, 0.25)
    assert.ok(Math.hypot(placed.position[0] - 0.59, placed.position[1] - 0.16) < 1e-10)
    assert.equal(placed.log.spans.filter((s) => s.name === 'warehouse.trial').length, 12)
    for (const duck of placed.after) {
      assert.ok(Math.hypot(duck.hit[0] - 0.59, duck.hit[1] - 0.16) <= 0.07)
      const input = duck.frames.find((f) => f.tick === duck.at).sensors
      assert.equal(input.lag, 2)
    }
    assert.ok(new Set(placed.after.map((t) => t.at)).size > 1)
    $('#pathOnset').click()
    assert.equal($('#scopeEvent').hidden, false)
    assert.equal($('#scopeEvent').textContent, 'Sensor lag · ' + $('#warehouseTime').textContent)
    assert.match($('[data-ps=age]').textContent, /40 ms lag/)
    assert.equal($('svg .whHit').getAttribute('visibility'), 'visible')
    // The starting trial has no hazard. Setup draws the placed lag, then
    // the selected trace must immediately regain its own marker state.
    $('#warehousePairs button').click()
    assert.equal($('.whTrigger').getAttribute('visibility'), 'hidden')
    pane('setup')
    assert.equal($('.whTrigger').getAttribute('visibility'), 'visible')
    pane('tests')
    assert.equal($('.whTrigger').getAttribute('visibility'), 'hidden')
    pane('setup')
    $('#pathMove').click()
    svg.onkeydown(new window.KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    svg.onkeydown(new window.KeyboardEvent('keydown', { key: 'Enter' }))
    assert.equal($('.whTrigger').getAttribute('transform'), 'translate(330,100)')
    $('#pathClear').click()
    // Losing the only slick-floor finish must keep the clear-floor
    // policy for the next test. Inspect the rejected retrain first.
    pane('setup')
    hazard('slip')
    $('#pathTimed').click()
    await $('#warehouseRetest').onclick()
    assert.match($('#pathTotals').textContent, /3 of 3 → 1 of 3/)
    await $('#pathNext').onclick()
    const rejected = await read()
    checkRouteFleet(window, rejected)
    assert.equal(rejected.decision.promote, false)
    assert.match($('#pathTotals').textContent, /1 of 3 → 0 of 3/)
    assert.match($('#pathVerdict').textContent, /Keep the saved controller/)
    assert.match($('#pathNext').textContent, /Challenge the saved controller/)
    assert.notDeepEqual(rejected.initial, rejected.policy)
    $('#pathNext').click()
    $('#warehouseRestore').click()
    assert.match($('#pathTotals').textContent, /2 of 3 → 3 of 3/)
    $('#pathNext').click()
    hazard('push')
    $('#pathTimed').click()
    assert.ok($('#warehouseScore').hidden)
    assert.ok($('#warehouseRetest').classList.contains('whPrimary'))
    await $('#warehouseRetest').onclick()
    assert.match($('#pathTotals').textContent, /3 of 3 → 2 of 3/, $('#warehouseStatus').textContent)
    assert.match($('#warehouseSource').textContent, /Same policy/)
    const transfer = await read()
    checkRouteFleet(window, transfer)
    assert.equal(transfer.epochs.length, 0)
    assert.equal($('#moreTraining'), null)
    assert.match($('#learningHint').textContent, /Retrain under the same hazards/)
    assert.equal(transfer.after[0].outcome, 'Off map')
    assert.deepEqual(transfer.initial, transfer.policy)
    assert.deepEqual(transfer.initial, rejected.initial)
    assert.equal(transfer.trainedOn, 'none')
    assert.match($('#warehouseTrain').textContent, /Retrain/)
    assert.match($('#pathVerdict').textContent, /Challenge failed/)
    assert.equal(transfer.decision.headline, 'One delivery lost')
    pane('epochs')
    assert.match($('#routeLearning').textContent, /No training ran/)
    assert.equal($('#warehouseTraining').hidden, true)
    assert.equal($('#routeTune').hidden, true)
    pane('design')
    assert.match($('.whCostGate').textContent, /Same controller/)
    await $('#pathNext').onclick()
    const retrained = await read()
    assert.ok(retrained.verified)
    assert.deepEqual(retrained.initial, transfer.policy)
    assert.deepEqual(
      retrained.before.map((t) => t.hash),
      transfer.after.map((t) => t.hash)
    )
    assert.match($('#pathTotals').textContent, /2 of 3 → 3 of 3/)
    assert.match($('#warehousePairs').textContent, /SavedRetrained/)
    assert.equal(retrained.decision.promote, false)
    assert.equal(retrained.decision.practice, true)
    $('#pathNext').click()
    hazard('slip')
    $('#routeDiscard').click()
    pane('setup')
    assert.equal($('[data-hazard=push]').getAttribute('aria-pressed'), 'true')
    $('#pathClear').click()
    $('.whEdit button:nth-child(2)').click()
    assert.match($('.whStatus').textContent, /keep-out/)
    assert.ok($('#warehouseSave').hidden)
    assert.ok($('#warehouseRetest').hidden)
    svg.onpointerdown(event(60, 180))
    svg.onpointermove(event(190, 95))
    svg.onpointermove(event(350, 100))
    svg.onpointerup(event(500, 180))
    assert.equal($('.whPlan').querySelectorAll('circle').length, 2)
    assert.equal($('.whStatus').textContent, '')
    svg.onpointerdown(event(190, 95))
    svg.onpointerup(event(200, 70))
    assert.equal($('.whPlan g').getAttribute('transform'), 'translate(200,70)')
    $('.whEdit button').click()
    $('.whEdit button').click()
    assert.equal($('.whPlan').querySelectorAll('circle').length, 0)
    svg.onkeydown(new window.KeyboardEvent('keydown', { key: 'Enter' }))
    assert.equal($('.whPlan').querySelectorAll('circle').length, 1)
    $('#pathClear').click()
    for (const [id, value] of [
      ['routeSpeed', '24'],
      ['routeGain', '1.3'],
      ['routeEpochs', '1']
    ]) {
      const input = $('#' + id)
      input.value = value
      input.oninput()
    }
    assert.match($('#recipeSummary').textContent, /4 attempts · 24 cm/)
    assert.match($('#routeTurn').textContent, /0.68 rad/)
    const job = $('#warehouseTrain').onclick()
    assertMain()
    assert.ok($('#engineeringOpen').disabled)
    await job
    assert.ok(!$('#engineeringOpen').disabled)
    assert.equal($('#trainingBoard').hidden, true)
    assert.equal($('#trainingRounds').querySelectorAll('[data-best]').length, 1)
    assert.equal($('#trainingRounds').querySelectorAll('[data-docked]').length, 4)
    assert.equal($('#trainingPairs').querySelectorAll('[data-complete]').length, 3)
    const edited = await read()
    assert.equal(edited.route.length, 3)
    assert.equal(edited.epochs.length, 1)
    assert.deepEqual(edited.initial, { speed: 0.24, gain: 1.3 })
    assert.equal(edited.epochs[0].trials[0].policy.speed, 0.24)
    assert.equal(edited.after.length, 3)
    $('#routeDefaults').click()
    assert.deepEqual(edited.route[1], [0.54, 0.16])
    assert.ok(edited.before.every((t) => t.frames.length > 1))
    pane('setup')
    const cancel = $('#warehouseTrain').onclick()
    $('#warehouseStop').click()
    await cancel
    assert.match($('#warehouseStatus').textContent, /Stopped/)
    assert.ok(!$('#warehouseTrain').disabled)
    // The walkthrough in docs/product-evidence.md links all four rooms.
    // Reproduce it from the UI, including three distinct sensor clocks and
    // a misleading cost saving caused partly by failing earlier.
    $('#warehouseExample').click()
    $('#pathNext').click()
    hazard('delay')
    $('#pathTimed').click()
    await $('#warehouseRetest').onclick()
    await $('#pathNext').onclick()
    assertMain()
    assert.match($('#pathVerdict').textContent, /Keep the saved controller/)
    assert.match($('#warehouseSelected').textContent, /Test 3 · Retrained · Keep out at 9.78 s/)
    pane('epochs')
    assert.match($('#routeLearning').textContent, /12 practice runs/)
    pane('design')
    assert.match($('.whCostChart').textContent, /22\.04 s .*20\.06 s/s)
    assert.match($('.whCostGate').textContent, /Early failures/)
    $('.whCostReplay').click()
    assert.match($('#routeEvidence').textContent, /Test 3 · Retrained/)
    $('#routeEvidence [data-moment]').click()
    pane('sensors')
    assert.equal($('#scopeEvent').hidden, false)
    assert.match($('#scopeEvent').textContent, /Sensor lag · 1\.86 s/)
    assert.match($('[data-ps=age]').textContent, /40 ms lag · 1\.86 s/)
    assert.match($('[data-ps=sample]').textContent, /Encoder 1\.82 s/)
    assert.match($('[data-ps=position]').textContent, /at 1\.84 s/)
    const delay = await read()
    assert.equal(delay.inspection.hash, delay.after[2].hash)
    assert.equal(delay.inspection.tick, 93)
    assert.equal(delay.inspection.pane, 'sensors')
    assert.equal(delay.inspection.assumedResetSeconds, 10)
    assert.equal(delay.decision.promote, false)
    pane('setup')
    // Use the recorded clear reference. Add four timed hazards and tune
    // each control, preserving the same route for the transfer test.
    $('#warehouseExample').click()
    $('#pathNext').click()
    const change = (selector, value) => {
      const el = $('#hazardFields ' + selector)
      el.value = String(value)
      if (el.oninput) el.oninput()
      else el.onchange()
    }
    for (const [kind, strength] of [
      ['push', 2.5],
      ['sticky', 1.5],
      ['slip', 0.4],
      ['delay', 3]
    ]) {
      hazard(kind)
      change('[data-magnitude]', strength)
      if (kind === 'push') change('[data-angle]', 270)
      if (kind === 'delay') change('[data-sensor]', 'gyro')
      $('#pathTimed').click()
    }
    hazard('push')
    $('#pathMove').click()
    hazard('slip')
    assert.equal(
      window.document.querySelectorAll('#warehouseFault [aria-pressed="true"]').length,
      4
    )
    await $('#warehouseRetest').onclick()
    const stress = await read()
    checkRouteFleet(window, stress)
    assert.equal(stress.program, true)
    assert.equal(stress.verified, false)
    assert.equal(stress.decision.promote, false)
    assert.deepEqual(
      stress.hazards.map((h) => h.kind),
      ['push', 'sticky', 'slip', 'delay']
    )
    assert.equal(stress.hazards[0].fromDeg, 270)
    assert.equal(stress.hazards[0].forceN, 2.5)
    assert.equal(stress.hazards[1].adhesionN, 1.5)
    assert.equal(stress.hazards[2].friction, 0.4)
    assert.equal(stress.hazards[3].sensor, 'gyro')
    assert.equal(stress.hazards[3].lagTicks, 3)
    assert.match($('#pathVerdict').textContent, /no single cause/)
    pane('mission')
    assert.equal(window.document.querySelectorAll('#routeEvidence [data-moment]').length, 6)
    $('#routeEvidence [data-moment]').click()
    assert.equal(+$('#warehouseScrub').value, stress.after[0].hazards[0].at)
    await $('#pathNext').onclick()
    const combined = await read()
    assert.equal(combined.epochs.length, 3)
    assert.deepEqual(combined.hazards, stress.hazards)
    assert.deepEqual(
      combined.before.map((t) => t.hash),
      stress.after.map((t) => t.hash)
    )
    assert.deepEqual(combined.initial, stress.policy)
    assert.match($('#routeFleet').textContent, /Test more starts · 3 → 10 total/)
    pane('design')
    $('#routeRecovery').value = '0'
    $('#routeRecovery').oninput?.()
    const widen = $('#routeFleet').onclick()
    assert.ok($('#warehouse').hasAttribute('data-running'))
    await $('#routeFleet').onclick()
    assert.equal($('#trainingRounds').children.length, 0)
    assert.equal($('#trainingPairs').children.length, 10)
    await widen
    assert.equal($('#trainingPairs').querySelectorAll('[data-complete]').length, 10)
    const fleet = await read()
    checkRouteFleet(window, fleet)
    if (
      fleet.decision.regression &&
      ![...fleet.before, ...fleet.after].some((t) => t.outcome === 'Docked')
    )
      assert.match($('#pathAdvice').textContent, /No deliveries finished/)
    assert.equal(fleet.inspection.assumedResetSeconds, 0)
    assert.equal($('#routeRecovery').value, '0')
    if ($('#routeRecovery').oninput) assert.match($('.whCostInput output').textContent, /^0 s/)
    assert.deepEqual(fleet.route, combined.route)
    assert.deepEqual(fleet.hazards, combined.hazards)
    assert.deepEqual(fleet.initial, combined.initial)
    assert.deepEqual(fleet.policy, combined.policy)
    assert.deepEqual(fleet.epochs, combined.epochs)
    assert.equal(fleet.fleet.previousPairs, 3)
    assert.equal(fleet.after.length, 10)
    assert.equal(new Set(fleet.fleet.seeds).size, 10)
    for (const key of ['before', 'after']) {
      assert.deepEqual(
        fleet[key].map((t) => t.seed),
        fleet.fleet.seeds
      )
      assert.deepEqual(
        fleet[key].slice(0, 3).map((t) => t.hash),
        combined[key].map((t) => t.hash)
      )
      assert.ok(fleet[key].every((t) => t.hash === t.repeat))
    }
    assert.match($('#routeGate').textContent, /20 of 20 repeats matched/)
    assert.equal($('#warehousePairs').lastElementChild.firstElementChild.textContent, '10')
    assert.equal($('#fleetLab'), null)
    $('#warehousePairs').lastElementChild.querySelector('button').click()
    scrub.value = '30'
    scrub.oninput()
    const stopped = $('#routeFleet').onclick()
    $('#warehouseStop').click()
    await stopped
    assert.match($('#whRunPlan').textContent, /stopped.*Kept 10 pairs/)
    assert.equal($('#routeRecovery').value, '0')
    assert.equal(scrub.value, '30')
    assert.match($('#warehouseSelected').textContent, /Test 10/)
    visitStudy(true)
    console.log(
      'Factory fleet · four hazards · 10 pairs ·',
      $('#pathTotals').textContent,
      $('#pathVerdict').textContent
    )
    pane('setup')
    hazard('push')
    $('#pathMove').click()
    svg.onpointerdown(event(205, 100))
    svg.onpointerup(event(205, 100))
    hazard('sticky')
    $('#pathMove').click()
    svg.onpointerdown(event(355, 100))
    svg.onpointerup(event(355, 100))
    assert.ok($('[data-site=push]'))
    assert.equal($('.whTrigger').getAttribute('transform'), 'translate(355,100)')
  }
  assertMain()
  $('#engineeringOpen').click()
  assert.equal($('#warehouse').dataset.view, 'mission')
  assert.match($('#routeEvidence').textContent, /Seed/)
  const previous = $('#warehouse')
  $('#experiment').click()
  if (!recorded) {
    $('#fleetMode').click()
    $('#fleetFactory').click()
    assert.ok($('dialog[open] #warehouse'))
  }
  $('dialog').close()
  assertMain()
  assert.equal(previous, $('#warehouse'))
  $('#walkContext').click()
  assert.equal($('#warehouse'), null)
  assert.equal($('main').hasAttribute('data-factory'), false)
  assert.ok($('#walkContext').hidden)
  assert.equal($('#engineeringOpen').getAttribute('aria-label'), 'Investigate walk')
  assert.deepEqual([$('#clock').textContent, $('#evidence h2').textContent], pausedWalk)
  // Visiting the published reference from the factory must not redirect
  // the paused walk's investigation into Mission control on return.
  $('#engineeringOpen').click()
  assert.ok($('#incidentTicket'))
  assert.equal($('#fleetLab'), null)
  $('dialog').close()
  console.log(
    'Warehouse passed · ' +
      (recorded ? 'offline recording' : 'live transfer, retraining, route edit, cancellation')
  )
}
