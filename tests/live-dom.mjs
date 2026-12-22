import { warehousePath, factoryTwenty } from './warehouse-path.mjs'
import { eventPath } from './event-path.mjs'
import { walkPolicyPath } from './walk-policy-path.mjs'
import { combinationPath, faultPath } from './fault-path.mjs'
import { menuPath } from './menu-path.mjs'
// Run the trusted production UI and worker end to end in separate Node threads.
// This omits HTTP, browser isolation, layout and GPU rendering. Never use its
// timings as evidence about browser performance.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolveObjectURL } from 'node:buffer'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { compare } from '../frontend/lab-replay.js'
import playground from '../reports/playground-long.json' with { type: 'json' }
import slickReference from '../reports/slick-walk.json' with { type: 'json' }

if (!isMainThread) {
  // Exercise a second numerical implementation, without editing any record
  // or digest. This is a portability test, not a diagnosis of a specific browser.
  if (workerData.alternateAngle)
    Math.acos = (x) => Math.atan2(Math.sqrt((1 - x) * (1 + x)), x)
  Object.assign(globalThis, {
    self: globalThis,
    postMessage: (data) => parentPort.postMessage(data),
    fetch: async (path) => {
      assert.ok(['./mujoco.wasm', './tensors.json'].includes(path))
      return new Response(readFileSync('dist/' + path))
    }
  })
  await import('../dist/worker.js')
  parentPort.on('message', (data) => self.onmessage({ data }))
} else {
  await exercise()
}

async function exercise() {
  let animate
  const workers = new Set()
  class SimulationWorker {
    constructor(path, options) {
      assert.equal(path, './worker.js')
      assert.equal(options.type, 'module')
      this.thread = new Worker(new URL(import.meta.url), {
        workerData: { alternateAngle: process.argv.includes('--slick-lesson') }
      })
      workers.add(this.thread)
      this.thread.on('message', (data) => this.onmessage({ data }))
      this.thread.on('error', (error) => this.onerror(error))
    }
    postMessage(data) {
      this.thread.postMessage(data)
    }
    terminate() {
      this.thread.terminate()
    }
  }
  const { Window } = await import(process.env.HAPPY_DOM_PATH || 'happy-dom')
  const [markup, script] = readFileSync('dist/live.html', 'utf8').split('<script>')
  // A direct file and a generic HTTP server both lack the isolation headers.
  // Neither should start expensive initialization or invite an endless retry.
  for (const [url, target] of [
    ['file:///lab/live.html', './index.html'],
    ['http://127.0.0.1:8765/live.html', './demo.html']
  ]) {
    const blocked = new Window({ url })
    const doc = blocked.document
    doc.write(markup + '</html>')
    Object.defineProperty(blocked, 'crossOriginIsolated', { value: false })
    Object.assign(globalThis, {
      window: blocked, document: doc, location: blocked.location,
      DOMParser: blocked.DOMParser, Worker: SimulationWorker,
      requestAnimationFrame: () => 0, matchMedia: () => ({ matches: true })
    })
    new Function(script.split('</script>')[0])()
    await pause(0)
    assert.equal(doc.querySelector('#evidence a').getAttribute('href'), target)
    assert.equal(doc.querySelector('#evidence code').textContent, 'python3 -B backend/serve.py --open')
    assert.equal(doc.querySelector('#evidence button'), null)
    assert.equal(doc.querySelector('#mode').textContent, 'Offline')
    assert.ok(doc.querySelector('#runToggle').disabled)
    assert.equal(workers.size, 0)
    await blocked.happyDOM.close()
  }
  console.log('Unisolated launch passed · direct file and HTTP, no worker or futile retry')
  const motion = { matches: true }
  const window = new Window()
  const { document } = window
  document.write(markup + '</html>')
  Object.defineProperty(window, 'crossOriginIsolated', { value: true })
  Object.defineProperties(window.navigator, {
    hardwareConcurrency: { value: 8 },
    deviceMemory: { value: 8 }
  })
  Object.assign(globalThis, {
    window,
    document,
    DOMParser: window.DOMParser,
    location: window.location,
    Worker: SimulationWorker,
    requestAnimationFrame: (callback) => { animate = callback },
    matchMedia: () => motion
  })
  const $ = (s) => document.querySelector(s)
  let download
  window.HTMLAnchorElement.prototype.click = function () {
    download = resolveObjectURL(this.href)
  }
  async function ready() {
    const limit = performance.now() + 90000
    while (
      $('#save').disabled &&
      performance.now() < limit &&
      !$('#restoreTrial') &&
      !['Simulation unavailable', 'Experiment withheld'].includes($('#evidence h2')?.textContent)
    )
      await pause(10)
    assert.equal($('#save').disabled, false, $('#evidence').textContent)
  }
  async function takeTrace() {
    download = null
    const section = $('main').dataset.tools
    if (!section) $('#tools').click()
    $('[data-lab=export]').click()
    $('#save').click()
    assert.ok(download)
    if (section) $('[data-lab=' + section + ']').click()
    else $('#labBackWalk').click()
    return JSON.parse(await download.text())
  }
  try {
    new Function(script.split('</script>')[0])()
    assert.equal($('#evidence a').getAttribute('href'), './demo.html')
    assert.equal($('#workState').hidden, false)
    await ready()
    assert.equal($('#workState').hidden, true)
    if (process.argv.includes('--inspect-walk')) {
      $('#tools').click()
      assert.equal($('main').dataset.tools, 'inspect')
      assert.ok($('aside #instruments #gait'))
      assert.equal($('#intro #gait'), null)
      const plot = $('#gaitTick')
      plot.value = '236'
      plot.oninput()
      assert.equal($('#clock').textContent, '4.72 s')
      assert.equal($('#scrub').value, '236')
      const values = () => [...document.querySelectorAll('#gait output')].map((o) => o.textContent)
      assert.deepEqual(values(), ['28.7', '20.1'])
      $('#gaitZoom').click()
      assert.deepEqual([plot.min, plot.max], ['211', '261'])
      $('#gaitSignal').value = 'left_knee'
      $('#gaitSignal').onchange()
      assert.deepEqual(values(), ['32.9°', '-3.6°'])
      $('#controlLoop').click()
      assert.equal($('#feedbackTime').textContent, '4.72 s')
      assert.equal($('#feedbackJoint').value, 'left_knee')
      $('#feedbackNext').click()
      assert.deepEqual(values(), [$('#feedbackApplied').textContent, $('#feedbackAngle').textContent])
      $('dialog').close()
      assert.equal(plot.value, '237')
      assert.equal($('#clock').textContent, '4.74 s')
      $('#scrub').value = '600'
      $('#scrub').oninput()
      assert.equal(plot.value, '600')
      assert.equal(values()[0], '—')
      console.log('Live worker · Inspect · 4.72 s · ankle heights 28.7/20.1 mm · left knee 32.9°/−3.6° · shared clock and final pose passed')
      return
    }
    // A short production-worker check for changes to the fault editor.
    const faults = (walk = faultPath) => walk(window, ready, takeTrace, async () => {
      $('#saveGraph').click()
      return download.text()
    })
    const currentPolicy = () => walkPolicyPath(window,ready,takeTrace,async selector=>{
      download = null
      $(selector).click()
      return download.text()
    })
    if (process.argv.includes('--policy-walk')) return await currentPolicy()
    const path = process.argv.includes('--factory-fleet') ? factoryTwenty : warehousePath
    if (process.argv.includes('--warehouse') || path === factoryTwenty) return await path(window,async () => {
      assert.ok(!$('#warehouseSave').hidden,$('#warehouseStatus').textContent)
      $('#warehouseSave').click()
      return JSON.parse(await download.text())
    })
    if (process.argv.includes('--events')) return await eventPath(window, ready, takeTrace)
    if (process.argv.includes('--slick-lesson')) {
      $('[data-case="slip"]').click()
      await ready()
      $('#tools').click()
      const { original } = await takeTrace()
      $('#labBackWalk').click()
      assert.notEqual(original.traceHash, slickReference.base.hash)
      assert.match($('#testWalkRule').textContent, /Can it finish\?/)
      $('#testWalkRule').click()
      await $('#trySlickRule').onclick()
      assert.match($('#policyVerdict')?.textContent || $('#policyStatus').textContent, /avoided the fall and finished/)
      assert.match($('.policyReason').textContent, /separate reference run/)
      $('#policyReport').click()
      const result = JSON.parse(await download.text())
      assert.equal(result.base.hash, original.traceHash)
      assert.equal(result.base.hash, result.base.repeat)
      assert.equal(result.candidate.hash, result.candidate.repeat)
      assert.notEqual(result.candidate.hash, slickReference.candidate.hash)
      await $('#ruleMissions').onclick()
      $('#testRuleFleet').click()
      const deadline = performance.now() + 15000
      while (!$('#ruleSelect') && performance.now() < deadline) await pause(10)
      assert.equal($('#ruleSelect')?.options.length, 80, $('#ruleProgress').textContent)
      assert.match($('#ruleScore').textContent, /The rule saved your walk.*0 of 20 slick floor/s)
      $('dialog').close()
      $('#test').click()
      await ready()
      assert.match($('#testWalkRule').textContent, /Can it finish\?/)
      console.log('Live slick lesson · alternate angle calculation · verified repeats',
        result.base.hash.slice(0,12), result.candidate.hash.slice(0,12),
        '· finish (m)', result.candidate.x, '· development fleet held')
      return
    }
    if (process.argv.includes('--faults')) return await faults()
    if (process.argv.includes('--combinations')) return await faults(combinationPath)
    assert.ok($('#instruments').hidden)
    $('#tools').click()
    assert.equal($('#instruments').hidden, false)
    const opening = await takeTrace()
    const beforeRun = $('#clock').textContent
    $('#runToggle').click()
    let stamp = performance.now()
    async function waitForRun(predicate, advance = false) {
      const deadline = performance.now() + 45000
      while (!predicate()) {
        assert.ok(performance.now() < deadline && $('#runExit').hidden, $('#runOutcome').textContent)
        if (advance) animate(stamp += 100)
        await pause(5)
      }
    }
    await waitForRun(() => !$('#runPause').disabled)
    assert.equal($('#runPause').textContent, 'Play')
    assert.equal($('header #no3d').hidden, false)
    $('#runPause').click()
    await waitForRun(() => $('#runLap').textContent === 'Lap 2', true)
    $('#runPause').click()
    $('[data-run-kind="platform"]').click()
    function setRun(key, n) {
      $(key).value = String(n)
      $(key).dispatchEvent(new window.Event('input'))
    }
    setRun('#runY', 0)
    setRun('#runZ', 0)
    assert.ok($('#runApply').disabled)
    setRun('#runZ', -20)
    $('#runApply').click()
    await waitForRun(() => !$('#runReview').hidden, true)
    assert.match($('#runOutcome').textContent, /Z -20 mm/)
    assert.equal($('#runReview .comparePair').textContent, 'Moving vs still platform')
    $('#runReview').click()
    await waitForRun(() => !$('#runSeek').hidden)
    assert.equal($('#runPlot').querySelectorAll('polyline').length, 2)
    $('#runAt').click()
    assert.equal($('#stage').hasAttribute('data-fork'), false)
    $('#runFirst').click()
    assert.equal($('#stage').hasAttribute('data-fork'), true)
    $('#runSave').click()
    const proof = JSON.parse(await download.text())
    assert.equal(proof.original.traceHash, proof.control.traceHash)
    assert.equal(proof.original.identity.event.zMm, -20)
    assert.equal(proof.original.identity.event.yMm, 0)
    assert.equal(proof.first, Number($('#runSeek').value))
    $('#runResume').click()
    await waitForRun(() => !$('#runPause').disabled)
    $('[data-run-kind="sticky"]').click()
    setRun('#runAdhesion', 5.5)
    $('#runApply').click()
    await waitForRun(() => !$('#runReview').hidden && /5.5 N/.test($('#runOutcome').textContent), true)
    $('#runAlign').click()
    await waitForRun(() => $('#runClock').textContent === '2.00 s' && !$('#runPause').disabled)
    assert.equal($('#runPause').textContent, 'Play')
    $('[data-run-kind="sticky"]').click()
    setRun('#runAdhesion', 4)
    $('#runApply').click()
    animate(stamp += 5000)
    await waitForRun(() => /Applied at 2.00 s/.test($('#runOutcome').textContent))
    assert.equal($('#runClock').textContent, '2.00 s')
    await waitForRun(() => !$('#runReview').hidden, true)
    $('#runReview').click()
    await waitForRun(() => !$('#runSeek').hidden)
    assert.match($('#runOutcome').textContent, /19.8 cm farther off center/)
    assert.equal($('#runResponse').hidden, false)
    $('#runResponse').open = true
    const motor = $('#runResponse button[data-tick="102"]')
    assert.match(motor.textContent, /Motor target/)
    motor.click()
    assert.equal($('#runClock').textContent, '2.04 s')
    $('#runSave').click()
    const matched = JSON.parse(await download.text())
    const reference = JSON.parse(readFileSync('reports/run-pairs.json')).pairs
      .find(pair => pair.event.adhesionN === 4)
    writeFileSync('.artifacts/run-comparison.json', JSON.stringify(matched))
    assert.equal(matched.original.traceHash, reference.traceHash)
    assert.equal(matched.alternative.traceHash, reference.without.traceHash)
    $('#runResume').click()
    await waitForRun(() => !$('#runPause').disabled)
    $('#runAlign').click()
    await waitForRun(() => $('#runClock').textContent === '2.00 s' && !$('#runPause').disabled)
    $('[data-run-kind="delay"]').click()
    setRun('#runFault [data-magnitude=delay]', 3)
    $('#runRandom').click()
    await waitForRun(() => !$('#runReview').hidden && /3 sensors/.test($('#runOutcome').textContent), true)
    $('#runReview').click()
    await waitForRun(() => !$('#runSeek').hidden)
    const jumps = [...document.querySelectorAll('#runSequence [data-run-at]')]
    assert.deepEqual(jumps.map(btn => +btn.dataset.runAt), [100, 250, 400])
    jumps[2].click()
    assert.equal($('#runClock').textContent, '8.00 s')
    $('#runSave').click()
    const delayed = JSON.parse(await download.text())
    assert.equal(delayed.original.traceHash, delayed.control.traceHash)
    assert.equal(delayed.original.identity.event.lagTicks, 3)
    assert.equal(new Set(jumps.map(btn => delayed.original.rows[btn.dataset.runAt].sensor)).size, 3)
    console.log('Run sensor program passed · seeded delays, replay jumps, proof export')
    $('#runToggle').click()
    assert.equal($('#runDeck'), null)
    assert.equal($('#console footer #no3d').hidden, false)
    assert.equal($('#clock').textContent, beforeRun)
    console.log('Run mode passed · lap reset, signed platform pulse, paired replay, seek, export, sticky lap, matched 2.00 s reference, return')
    $('#labBackWalk').click()
    assert.deepEqual(
      opening.diagnostics.spans
        .filter((s) => s.name.startsWith('worker.') && s.status === 'ok')
        .map((s) => s.name),
      ['worker.init', 'worker.start', 'worker.assets', 'worker.wasm', 'worker.compile']
    )
    assert.equal(opening.original.traceHash, playground.clean.traceHash)
    assert.equal($('#mode').textContent, 'Live simulation')
    assert.equal($('#no3d').hidden, false)
    assert.equal(window.trials, null)
    await menuPath(window, ready, false)
    await faults()
    $('#reset').click()
    await ready()
    await faults(combinationPath)
    await currentPolicy()
    $('[data-case="slip"]').click()
    await ready()
    assert.ok($('#instruments').hidden)
    $('#tools').click()
    const single = await takeTrace()
    $('#labBackWalk').click()
    assert.equal(single.original.scenario, 'slip')
    assert.match($('#testWalkRule').textContent, /Can it finish\?/)
    assert.equal($('.mobileChange'), null)
    assert.equal(single.diagnostics.runs.original.inferenceMs.n, 600)
    assert.ok(single.diagnostics.totalRenders.overhead > 0)
    assert.equal($('#clock').textContent, '4.30 s')
    $('#test').click()
    await ready()
    assert.equal($('.result .mobileChange').textContent.trim(), 'Same start. Only grip changed.')
    assert.equal($('#clock').textContent, '10.70 s')
    assert.equal($('#tools').getAttribute('aria-expanded'), 'false')
    $('#tools').click()
    assert.equal($('#clock').textContent, '10.70 s')
    $('#signals').click()
    $('#saveSignals').click()
    const svg = await download.text()
    assert.match(svg, /Local simulation/)
    assert.equal(svg.split('class="cursor"').length, 4)
    $('dialog').close()
    $('#scrub').value = '101'
    $('#scrub').dispatchEvent(new window.Event('input'))
    const trace = await takeTrace()
    const { diagnostics: d, original, control, alternative } = trace
    assert.equal(d.source, 'worker')
    assert.equal(d.version, 2)
    assert.equal(d.response.joint, 'right_hip_roll')
    assert.equal(d.response.motion, 101)
    assert.equal(d.response.target, 102)
    $('#traceJoint').click()
    $('#targetTick').click()
    $('#saveSignals').click()
    const responseSVG = await download.text()
    assert.match(responseSVG, /Controller response · right hip roll/)
    assert.equal(responseSVG.split('class="cursor"').length, 5)
    $('dialog').close()
    assert.equal(d.investigationId, single.diagnostics.investigationId)
    $('#expand').click()
    $('#scopeIn').click()
    $('#scopeSave').click()
    const scope = await download.text()
    assert.match(scope, /LIVE SIMULATION · 50 Hz · 0.00 s – 6.00 s/)
    assert.equal($('#scopeTime').textContent, '2.04 s')
    assert.match(scope, /Cursor · 2.04 s/)
    assert.ok(scope.includes(original.traceHash) && scope.includes(alternative.traceHash))
    $('dialog').close()
    assert.equal(d.totalScrubs, 1)
    assert.equal(d.scrubHandlerMs.n, 1)
    for (const name of [
      'trial',
      'simulation.slip',
      'null.replay',
      'simulation.clean',
      'comparison',
      'investigation'
    ]) {
      assert.ok(
        d.spans.some((s) => s.name === name && s.status === 'ok' && s.durationMs >= 0),
        name
      )
    }
    assert.equal(await compare(original, control, alternative), 101)
    assert.deepEqual(d.runs.original.motion, playground.trials.find((t) => t.key === 'slip').motion)
    assert.deepEqual(d.runs.alternative.motion, playground.clean.motion)
    assert.equal(workers.size, 2)
    writeFileSync('.artifacts/live-comparison.json', JSON.stringify(trace))
    $('#reset').click()
    await ready()
    assert.notEqual((await takeTrace()).diagnostics.investigationId, d.investigationId)
    // Exercise the actual worker with animation enabled. Until verification
    // only preview samples are visible and the old tape cannot be exported.
    motion.matches = false
    const clickStart = performance.now()
    $('[data-case="push"]').click()
    let firstDraw
    while ($('#save').disabled && performance.now() - clickStart < 30000) {
      animate(performance.now())
      if ($('.liveTrace polyline')?.getAttribute('points') && firstDraw == null) {
        firstDraw = performance.now() - clickStart
        assert.ok($('#save').disabled && $('#scrub').disabled)
        assert.equal($('#test'), null)
        assert.equal($('#cue').hidden, false)
      }
      await pause(10)
    }
    await ready()
    assert.ok(firstDraw != null, 'Expected real poses before completion')
    assert.equal($('.liveTrace'), null)
    const resolved = performance.now() - clickStart
    const live = await takeTrace()
    assert.equal(live.original.traceHash, playground.trials.find(t => t.key === 'push').original)
    assert.ok(live.diagnostics.spans.some(s => s.name === 'preview.firstDraw' && s.status === 'ok'))
    motion.matches = true
    const repeatStart = performance.now()
    $('[data-case="push"]').click()
    await ready()
    const cachedMs = performance.now() - repeatStart
    assert.equal($('#mode').textContent, 'Session replay')
    const cached = await takeTrace()
    assert.equal(cached.original.traceHash, live.original.traceHash)
    assert.ok(cached.diagnostics.spans.some(s => s.name === 'session.replay'))
    assert.ok(!cached.diagnostics.spans.some(s => s.name === 'simulation.push'))
    console.log('Push DOM timing (ms)', { firstDraw, resolved, cachedMs })
    assert.equal($('#runStep').disabled, true)
    $('#onset').value = '119'
    $('#onset').dispatchEvent(new window.Event('input'))
    assert.equal($('#onset').getAttribute('aria-valuetext'), '2.38 s')
    assert.equal((await takeTrace()).original.identity.at, 100)
    assert.equal($('main').dataset.tools, 'adjust')
    assert.match($('#labDraft').textContent, /Draft start 2.38 s.*2.00 s/)
    $('#labBackWalk').click()
    assert.ok($('#tools').hasAttribute('data-draft'))
    $('#tools').click()
    assert.equal($('#onset').value, '119')
    assert.equal($('#labTime').textContent, $('#clock').textContent)
    $('#runStep').click()
    await ready()
    assert.equal((await takeTrace()).original.identity.at, 119)
    assert.ok($('#labDraft').hidden)
    $('[data-setting="push-4"]').click()
    await ready()
    assert.equal($('#onset').value, '119')
    $('#test').click()
    await ready()
    const timed = await takeTrace()
    writeFileSync('.artifacts/timed-comparison.json', JSON.stringify(timed))
    assert.equal(timed.original.identity.forceN, 4)
    assert.equal(timed.original.rows[118].force, 0)
    assert.equal(timed.original.rows[119].force, 4)
    assert.equal(timed.original.identity.secondAt, 419)
    assert.deepEqual(timed.original.rows.filter(r => r.force).map(r => r.tick),
      [119,120,121,122,123,419,420,421,422,423])
    assert.ok(timed.alternative.rows.every(row => row.force === 0))
    assert.equal(await compare(timed.original, timed.control, timed.alternative), 120)
    $('#print').click()
    $('#savePrint').click()
    assert.match(await download.text(), /LOCAL SIMULATION/)
    $('[data-frame="120"]').click()
    assert.equal($('#clock').textContent, '2.40 s')
    $('[data-case="push"]').click()
    await ready()
    assert.equal($('#onset').value, '100')
    $('#pilot').click()
    await ready()
    $('#test').click()
    await ready()
    const pilot = await takeTrace()
    assert.equal(pilot.first, 148)
    assert.equal(pilot.diagnostics.runs.original.motion.stabilizationS, 0.82)
    assert.equal(pilot.diagnostics.runs.original.motion.fallRecoveryS, null)
    $('#map').click()
    $('.returnLink').click()
    await ready()
    $('#test').click()
    await ready()
    const recovery = await takeTrace()
    assert.equal(recovery.first, 167)
    assert.equal(recovery.diagnostics.runs.original.motion.fallRecoveryS, 1.52)
    $('#map').click()
    $('#followupFall').click()
    await ready()
    assert.equal($('#clock').textContent, '5.14 s')
    $('#zeroRequest').click()
    assert.equal($('#clock').textContent, '4.98 s')
    $('#saveGraph').click()
    const requestGraph = await download.text()
    assert.match(requestGraph, /Local simulation · Follow-up study/)
    assert.match(requestGraph, /Update · 0.0 cm.s/)
    $('#partner').click()
    await ready()
    assert.equal($('#clock').textContent, '4.98 s')
    assert.equal($('#evidence h2').textContent, 'Walk completed')
    $('#testRequest').click()
    assert.match($('#inspector small').textContent, /Recorded simulations/)
    assert.match($('#inspectTick').getAttribute('aria-valuetext'), /Original 74.1°.*Override 72.6°/)
    $('#splitTick').click()
    assert.equal($('#instant').textContent, '5.02 s')
    $('dialog').close()
    assert.equal($('#clock').textContent, '4.98 s')
    assert.equal($('#lean').textContent, '20.0 cm/s')
    const base = await takeTrace()
    assert.ok(base.diagnostics.spans.some((s) => s.name === 'policy.match' && s.status === 'ok'))
    assert.equal(base.selected.study, 'followup')
    assert.equal(base.selected.policy, 'base')
    assert.equal(base.alternative, undefined)
    $('#map').click()
    $('#studyData').open = true
    $('#outcome').value = 'loss'
    $('#outcome').dispatchEvent(new window.Event('change', { bubbles: true }))
    $('#exportTrials').click()
    const csv = (await download.text()).trim().split('\r\n')
    assert.equal(csv.length, 8)
    assert.ok(csv.slice(1).every((line) => line.includes(',loss,')))
    $('#exploreController').click()
    $('#labRun').click()
    const until = performance.now() + 90000
    while ($('#labRun').disabled && performance.now() < until) await pause(20)
    assert.ok($('#labResults table'), $('.controller-lab [role=status]').textContent)
    $('#labResults select').value = 'tilt'
    $('#labResults select').dispatchEvent(new window.Event('change'))
    $('#labResults input').value = '174'
    $('#labResults input').dispatchEvent(new window.Event('input'))
    assert.equal($('#labResults [data-time]').textContent, '3.48 s')
    $('#labSave').click()
    const lab = JSON.parse(await download.text())
    assert.equal(lab.runs.length, 2)
    assert.equal(lab.options.at, 78)
    assert.equal(lab.runs[0].requestedMps.length, 300)
    for (const [i, output] of document.querySelectorAll('.lab-values b').entries()) {
      assert.equal(output.textContent, (lab.runs[i].tiltRad[174] * 180 / Math.PI).toFixed(1) + '°')
    }
    $('#labBack').click()
    assert.ok($('#studyData'))
    $('dialog').close()
    $('#reset').click()
    await ready()
    $('#duration').value = '300'
    $('#duration').dispatchEvent(new window.Event('change'))
    await ready()
    assert.equal((await takeTrace()).original.rows.length, 301)
    $('#map').click()
    $('#exploreController').click()
    $('#labRun').click()
    $('dialog').close()
    $('[data-case="push"]').click()
    await ready()
    $('[data-setting="push-4"]').click()
    await ready()
    $('#duration').value = '600'
    $('#duration').dispatchEvent(new window.Event('change'))
    await ready()
    assert.match($('#checkpoint').textContent, /on target.*off target/)
    $('#checkpoint').click()
    assert.equal($('#clock').textContent, '6.00 s')
    assert.equal((await takeTrace()).original.rows.length, 601)
    $('#experiment').click()
    $('#openSweep').click()
    assert.equal($('#sweepTick').disabled, false)
    $('#sweepLength').value = '300'
    $('#sweepTick').value = '119'
    $('#sweepTick').dispatchEvent(new window.Event('input'))
    assert.equal($('#sweepOnset').textContent, '2.38 s')
    $('#sweepRun').click()
    const deadline = performance.now() + 120000
    while (!$('#sweepCSV') && $('#sweepSetup').hidden && performance.now() < deadline) await pause(20)
    assert.ok($('#sweepCSV'), $('#sweepStatus').textContent)
    $('#sweepCSV').click()
    const sweep = (await download.text()).trim().split('\r\n')
    assert.equal(sweep.length, 5)
    assert.ok(sweep[2].startsWith('worker,push,4 N,2.38,6,false,'))
    $('[data-inspect="push-4"]').click()
    await ready()
    const inspected = await takeTrace()
    assert.equal(inspected.first, 120)
    assert.equal($('#clock').textContent, '2.40 s')
    assert.equal(inspected.original.traceHash, sweep[2].split(',').at(-3))
    assert.equal(inspected.original.traceHash, inspected.control.traceHash)
    assert.equal(inspected.alternative.traceHash, sweep[2].split(',').at(-1))
    assert.ok(Math.abs(inspected.diagnostics.runs.original.motion.forwardM - 0.304) < 0.001)
    $('#controlLoop').click()
    assert.equal($('#feedbackTime').textContent, '2.40 s')
    const requested = $('#feedbackDecision').textContent
    $('#feedbackFollow').click()
    assert.equal($('#feedbackApplied').textContent, requested)
    assert.equal($('#clock').textContent, '2.42 s')
    $('dialog').close()
    $('#backSweep').click()
    assert.equal(document.querySelectorAll('[data-inspect]').length, 4)
    $('#viewMotors').click()
    assert.equal($('#motorTime').textContent, '2.42 s · +40 ms')
    const hip = $('.motorSheet button[aria-label^="4 N, right hip roll,"]')
    assert.equal(hip.textContent, '−7.9')
    $('#motorPrev').click()
    assert.equal($('#motorTime').textContent, '2.40 s · +20 ms')
    assert.equal(hip.textContent, '0')
    $('#motorChannel').value = 'actual'
    $('#motorChannel').dispatchEvent(new window.Event('change'))
    assert.equal(hip.textContent, '−0.4')
    $('#motorNext').click()
    $('#motorChannel').value = 'applied'
    $('#motorChannel').dispatchEvent(new window.Event('change'))
    assert.equal(hip.textContent, '−7.9')
    $('#motorSave').click()
    const plot = await download.text()
    assert.ok(plot.includes('LIVE SIMULATION'))
    for (const line of sweep.slice(1))
      for (const hash of line.split(',').slice(-3)) assert.ok(plot.includes(hash))
    $('.motorSheet button[aria-label^="4 N, right ankle,"]').click()
    await ready()
    assert.equal($('#feedbackJoint').value, 'right_ankle')
    assert.match($('#feedbackOrigin').textContent, /2.42 s · 4 N · Right ankle · Applied target/)
    assert.equal($('#feedbackTime').textContent, '2.42 s')
    assert.equal(
      $('#feedbackApplied').textContent,
      ((inspected.original.rows[121].ctrl[13] * 180) / Math.PI).toFixed(1) + '°'
    )
    $('#feedbackReturn').click()
    assert.equal($('#viewMotors').getAttribute('aria-pressed'), 'true')
    $('#sweepEdit').click()
    assert.equal($('#sweepTick').value, '119')
    $('dialog').close()
    assert.equal(workers.size, 2)
    console.log(
      'Live UI + Node worker passed · clean, slip, control, normal traction, trace export, 4 N push at 2.38 s, print, reset, follow-up pair, four-level sweep, CSV and inspected request'
    )
  } finally {
    await Promise.all([...workers].map((worker) => worker.terminate()))
    await window.happyDOM.close()
  }
}
