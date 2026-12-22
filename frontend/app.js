import './portable-math.js'
import { labTools } from './lab-tools.js'
import { openWarehouse } from './warehouse-view.js'
import { draftFor, eventHandle, eventRequest, openEvent, eventHistory } from './event-editor.js'
import { offerSlick } from './slick-example.js'
import { contrast } from './contrast.js'
import { openBuilder } from './builder.js'
import { openExplore } from './explore.js'
import { readMix, branchMix } from './compound-trials.js'
import { mixLabels } from './mixes.js'
import { compoundInput, verifyCompoundOriginal } from './compound.js'
import { extendedOptions, referenceKey } from './push-schedule.js'
import { personalWalk } from './policy-lab-walk.js'
import { engineering } from './engineering.js'
import { verifiedMissionOptions } from './fleet.js'
import { replayIncident } from './incident.js'
import { workbench } from './workbench.js'
import { loopStrip, responseOrder } from './loop-strip.js'
import { openFeedback } from './feedback.js'
import { gait, releasePreview } from './signature.js'
import { openScope } from './scope.js'
import { balance, balanceStory, checkBalance, recovery, checkRecovery } from './balance.js'
import { LONG, horizon } from './horizon.js'
import { openControllerLab } from './controller-lab.js'
import { END, HZ, AT } from './contract.js'
import { graphFile, scopeFile } from './graph-file.js'
import { timeline } from './telemetry.js'
import { compare, verify } from './lab-replay.js'
import { sessionWalks } from './session-walks.js'
import { verifyRunOriginal } from './run-session.js'
import { livePreview } from './live-preview.js'
import { labWorkers } from './lab-workers.js'
import { investigationLog } from './run-log.js'
import { exportTrial, runDetails } from './run-details.js'
import { readRobot, recording, recordedBranch } from './archive.js'
import { responseEvidence, responseSummary } from './response.js'
import { offerRequestReview } from './request-review.js'
import { inspectSignals } from './inspector.js'
import { highlight } from './highlight.js'
import { traceLabels, names, renderEvidence } from './evidence.js'
import { showStudy } from './study.js'
import { trial, assertStudyTrace } from './studies.js'
import { matchedPair, renderPair } from './paired.js'
import { stepPicker } from './step.js'
import { atStep, levelFor, levels } from './levels.js'
import { overhead } from './overhead.js'
import { ruler } from './landmarks.js'
import { openPrint, printData, lengthLabel } from './motion-print.js'
import { scene } from './scene.js'
import { runMode } from './run-mode.js'
import { surfaceTrial, surfaceBranch, surfacePresets } from './surface-trials.js'
import { surfaceView, surfaceExport, surfaceLabel, isSurface } from './surface-view.js'
import { openSurface, surfaceActions } from './surface-lab.js'
import { runMap } from './run-map.js'
import { viewRail } from './range.js'

const $ = (q) => document.querySelector(q)
const box = $('#evidence')
const welcome = { title: $('#intro h1').textContent, prompt: $('#intro p').textContent }
const edits = eventHistory()
const updateRail = viewRail($('#stage'))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const archive = window.trials
const controls = document.querySelectorAll(
  'nav button,#labDesk button,#factoryShortcut,#engineeringOpen,#runToggle,#tools,#experiment,#explore,#traceLoop,#editTiming,#controlLoop,#expand,#loop,#duration,#watch,#scrub,#signal,#zoom,#play,#save,#saveGraph,#map,#changeView'
)
const graph = timeline($('.track'), seek, (i) => current.log.scrub(() => seek(i)), editableGraph)
let run
// A new walk opens its own evidence. A fleet test keeps its last completed
// group accessible even after the visitor closes the results dialog.
let engineeringHome = 'incident'
let lastPath, activePath
let current = null,
  draw,
  attempt,
  tick = 0,
  playing = false,
  playback,
  busy = false
let files, drawPath, clip, drawRuler, drawCue, drawGait, drawLoop
let duration = LONG
// One observer for the persistent Inspect figure across all walk resets.
if (typeof ResizeObserver !== 'undefined')
  new ResizeObserver(() => drawGait?.resize()).observe($('#gait'))
const lab = labTools({
  $,
  pause() {
    const state = playing && { ...playback, elapsed: performance.now() - playback.time }
    play(false)
    return state
  },
  resume(state) {
    if (busy || reduced.matches || document.hidden) return
    play(true)
    // Continue a slow-motion split at the same phase, without counting
    // time spent inspecting the evidence as simulated time.
    playback = { ...state, time: performance.now() - state.elapsed }
    if (state.clip) watchLabel(state.phase ?? 'walk')
  }
})

const loop = $('#loop')
loop.onclick = () => {
  loop.setAttribute('aria-pressed', loop.getAttribute('aria-pressed') !== 'true')
}
function looping() {
  return loop.getAttribute('aria-pressed') === 'true'
}
const watch = $('#watch')
function watchLabel(phase) {
  const label = phase === 'split' ? 'First split' : phase === 'slow' ? '¼ speed' : 'Pause'
  watch.textContent = phase ? 'Ⅱ ' + label : 'Watch split'
  watch.setAttribute('aria-label', phase ? 'Pause replay' : 'Watch split')
}
function watchSplit(auto = false) {
  graph.seekSignal('tilt', clip.start)
  play(true)
  playback.clip = clip
  playback.auto = auto
  watchLabel('walk')
}
watch.onclick = () => {
  lab.stayPaused()
  if (playing && playback.clip) play(false)
  else watchSplit()
}

function setView(top, unavailable = false) {
  $('#view').hidden = top
  $('#overhead').hidden = !top
  $('#no3d').hidden = !unavailable
  $('#changeView').hidden = unavailable
  $('#changeView').textContent = top ? '3D view' : 'Top view'
  if (run) run.redraw()
  else if (current) show(tick)
}
$('#changeView').onclick = () => setView($('#overhead').hidden)

// Physics and rendering warm up independently. Announce the worker's actual
// stage at the disabled controls, including on phones with no evidence rail.
const workState = $('#workState')
function progress(message) {
  lab.progress(message)
  workState.querySelector('span').textContent = message
}
function status(message) {
  progress(message)
  $('#mobileFleet')?.remove()
  $('.responseOrder')?.remove()
  $('#viewRail').hidden = true
  $('#stage').removeAttribute('data-fork')
  $('#intro').removeAttribute('data-welcome')
  $('#offsets').hidden = true
  $('#gait').hidden = true
  $('#cue').hidden = true
  $('#split').hidden = true
  $('#intro small').textContent = archive ? 'RECORDED TRIALS' : 'LIVE SIMULATION'
  $('#intro h1').textContent = 'Aftermath'
  $('#intro p').textContent = ''
  const h = document.createElement('h2')
  h.textContent = message
  box.replaceChildren(h)
}
function offerReplay() {
  const link = document.createElement('a')
  // The compact demo fetches later episodes over HTTP. Direct file opens
  // need the self-contained archive, including the recorded control runs.
  const full = archive || location.protocol === 'file:'
  link.href = full ? './index.html' : './demo.html'
  link.textContent = full ? 'Open full offline edition' : 'Open recorded trials'
  box.append(link)
}
function explainLocalServer() {
  status('Open the live lab')
  $('#label').textContent = 'Local server required'
  $('#mode').textContent = 'Offline'
  $('#intro p').textContent = 'Choose a recorded trial or start the simulation locally.'
  $('#loading').textContent = 'Live physics is offline'
  const help = document.createElement('p')
  help.textContent = 'Live physics needs an isolated page. From the Aftermath folder, run'
  const command = document.createElement('code')
  command.textContent = 'python3 -B backend/serve.py --open'
  box.append(help, command)
  offerReplay()
}
function play(on) {
  if (playing && playback.clip) watchLabel()
  playing = on
  if (on) playback = { ...graph.playback(), from: tick, time: performance.now() }
  $('#play').textContent = on ? 'Ⅱ' : '▶'
  $('#play').ariaLabel = on ? 'Pause' : 'Play'
  const local = $('#gaitPlay')
  if (local) local.textContent = on ? 'Pause' : 'Play'
}
function seek(i) {
  lab.stayPaused()
  play(false)
  show(i)
}
function show(i) {
  tick = i
  const a = current.original.rows[i],
    b = current.alternative?.rows[i]
  const in3d = $('#overhead').hidden
  if (in3d) {
    try {
      current.log.render('webgl', () => draw(a, b, current))
    } catch (error) {
      console.warn(error)
      // A draw failure must not kill the animation loop or stop scrubbing.
      return setView(true, true)
    }
  } else {
    current.log.render('overhead', () => {
      drawPath ??= overhead($('#overhead'), current)
      drawPath(i)
    })
  }
  graph.show(i)
  lab.clock()
  updateRail(a, b, current.first, in3d)
  drawRuler?.(i)
  drawGait?.(i)
  drawLoop?.(a)
  drawCue?.(i)
  for (const el of document.querySelectorAll('#evidence [data-tick], #intro .responseOrder [data-tick]')) {
    if (Number(el.dataset.tick) === i) el.setAttribute('aria-current', 'time')
    else if (el.hasAttribute('aria-current')) el.removeAttribute('aria-current')
  }
}

function strengthPicker(key, at) {
  const { scenario, label, group: study } = levelFor(key)
  const group = document.createElement('div')
  group.id = 'strength'
  group.role = 'group'
  group.dataset.label = label
  group.setAttribute('aria-label', label)
  for (const level of levels.filter((item) => item.scenario === scenario)) {
    const button = document.createElement('button')
    button.textContent = level.text
    button.type = 'button'
    button.dataset.setting = level.key
    button.setAttribute('aria-pressed', level.key === key)
    button.onclick = () => task(() => launch(level.key, null, at))
    group.append(button)
  }
  box.querySelector('.moments, #test').after(group)
  if (!archive) {
    stepPicker(group, at, (chosen) => task(() => launch(key, null, chosen)), scenario === 'push' && duration === LONG)
    const onset = $('#onset')
    $('#timing label').firstChild.textContent = 'Start · ' + (onset.min / HZ) + '–' + (onset.max / HZ) + ' s '
  }
  const context = document.createElement('p')
  context.className = 'note'
  context.id = 'timings'
  context.textContent =
    'In the six-second timing study, Microduck completed ' +
    study.success +
    ' of ' +
    study.n +
    ' walks at this strength.'
  box.append(context)
  if (scenario === 'push') {
    const pilot = document.createElement('button')
    pilot.id = 'pilot'
    pilot.textContent = 'Explore a walk that regained balance →'
    pilot.onclick = () => task(() => launch(balance.key))
    box.append(pilot)
  }
}

// The cue refers to the original tape only. Do not paint a shared
// environment onto two branches or label a recorded study as a new test.
function cueFor({ original, levelKey, alternative, first }, print) {
  const cue = $('#cue')
  cue.hidden = true
  if (!levelKey && !isSurface(original.scenario) && original.scenario !== 'compound') return
  const { at: start, secondAt, forceN, lagTicks, friction } = original.identity
  const label = isSurface(original.scenario) ? surfaceLabel(original.identity.event) : {
    push: forceN + ' N side push',
    compound: traceLabels(original)[0],
    delay: (lagTicks * 1000) / HZ + ' ms sensor lag',
    slip: 'Slick floor · friction ' + friction
  }[original.scenario]
  if (alternative) {
    cue.toggleAttribute('data-active', true)
    const { lead } = print
    cue.textContent = lead.label + ' gap · ' + lengthLabel(lead.mm)
    return (i) => {
      cue.hidden = i !== first
    }
  }
  return (i) => {
    const repeat = secondAt != null && i >= secondAt - HZ
    const at = repeat ? secondAt : start
    const before = i < at
    cue.hidden = i > at + HZ
    if (cue.hidden) return
    cue.toggleAttribute('data-active', !before)
    cue.textContent = before
      ? (repeat ? 'Second push' : label) + ' in ' + ((at - i) / HZ).toFixed(2) + ' s'
      : (repeat ? 'Second push · ' + forceN + ' N' : label) + ' at ' + (at / HZ).toFixed(2) + ' s'
  }
}

function setLegend(original) {
  const [baseline, reference] = traceLabels(original)
  $('#originalName').textContent = baseline
  $('#alternativeName').textContent = reference
}

// The intro rail disappears on a phone. Move the same controls so that
// screen readers and keyboard users encounter only one response sequence.
function placeResponse() {
  const block = document.querySelector('#intro .responseOrder, #evidence .responseOrder')
  if (!block) return
  if (window.innerWidth <= 850) {
    if (block.parentNode !== box) (box.querySelector('#nextDecision') ?? box.querySelector('.moments')).after(block)
  } else if (block.parentNode !== $('#intro')) $('#offsets').before(block)
}
window.addEventListener('resize', placeResponse)

// Change the visible episode only after all required records have passed.
function display(next, from) {
  $('.responseOrder')?.remove()
  $('#mobileFleet')?.remove()
  $('#viewRail').hidden = false
  if (!archive) $('#mode').textContent =
    !next.alternative && next.log.report().spans.some((s) => s.name === 'session.replay')
      ? 'Session replay' : 'Live simulation'
  current = next
  engineeringHome = 'incident'
  investigationLabel('walk')
  drawPath = null
  const { original, alternative, pair } = next
  const fixed = !!next.selected || [balance.key, recovery.key].includes(next.levelKey)
  $('#duration').hidden = fixed || !!next.surface || !!next.compound
  if (!fixed && !next.surface && !next.compound) duration = horizon(original)
  $('#duration').value = String(horizon(original))
  $('#intro').scrollTop = 0
  const s = original.scenario
  const response = alternative ? responseEvidence(next) : null
  drawLoop = loopStrip($('#controlLoop'), next, response)
  const printInfo = alternative ? printData(next) : null
  drawGait = gait($('#gait'), next, (i) => next.log.scrub(() => seek(i)), (joint) => {
    drawLoop = loopStrip($('#controlLoop'), next, joint ? { joint } : response)
    drawLoop(original.rows[tick])
  })
  if ($('#gaitPlay')) $('#gaitPlay').onclick = () => $('#play').click()
  drawRuler = ruler($('#offsets'), next, printInfo)
  drawCue = cueFor(next, printInfo)
  for (const el of document.querySelectorAll('[data-case]'))
    el.setAttribute('aria-pressed', el.dataset.case === s)
  const label = next.levelKey ? levelFor(next.levelKey).label : names[s]
  $('#split').hidden = !alternative
  if (alternative) setLegend(original)
  $('main').toggleAttribute('data-review', fixed)
  $('#label').textContent = pair
    ? pair.label + ' ' + pair.number + ' of ' + pair.count + ' · ' + label
    : fixed
      ? label
      : names[s]
  $('#intro small').textContent = pair
    ? '04 / POLICY REVIEW'
    : alternative
      ? '03 / REPLAY'
      : next.selected
        ? '04 / POLICY REVIEW'
        : s === 'clean'
          ? '01 / MICRODUCK'
          : '02 / INVESTIGATE'
  $('#intro').toggleAttribute('data-welcome', s === 'clean' && !next.selected)
  $('#intro h1').textContent = alternative
    ? response && response.motion !== response.target
      ? response.motion < response.target ? 'Motion changed first.' : 'The motor target changed first.'
      : 'Two futures.'
    : next.selected
      ? 'Study replay.'
      : s === 'clean'
        ? welcome.title
        : 'What changed?'
  const repeated = original.identity.secondAt != null
  const intro = $('#intro p')
  if (next.selected) intro.textContent = 'One study condition. Follow the walk from the same starting pose.'
  else if (s === 'clean') intro.textContent = welcome.prompt
  else {
    const kind = next.compound?.remove ?? s
    const comparison = contrast(kind, original.identity, repeated)
    if (next.compound) $('#label').textContent = mixLabels(next.compound)[0]
    intro.textContent = alternative
      ? 'Same start. Same controller. Only ' + comparison.variable + ' changed.'
      : (kind === 'push' && repeated ? 'Two pushes, six seconds apart. ' : '') + comparison.watch
  }
  let pauseAt = next.log.measure('investigation', () =>
    renderEvidence(
      box,
      { ...next, recorded: !!archive },
      seek,
      () => task(branch),
      (i) => graph.seekSignal('tilt', i)
    )
  )
  if (next.surface) {
    surfaceActions(box, next, () => adjustSurface(next), (i) => graph.seekSignal('side', i))
  } else if (next.levelKey === balance.key || next.levelKey === recovery.key) {
    const stableAt = balanceStory(box, next.original, graph.seekSignal)
    if (!alternative) {
      pauseAt = stableAt
      $('#intro h1').textContent =
        next.levelKey === recovery.key ? 'After the fall.' : 'Back in balance.'
      $('#intro p').textContent =
        next.levelKey === recovery.key
          ? 'It steadied itself. Was that enough to finish?'
          : 'It kept its footing. Did it get where it was going?'
    }
  } else if (next.levelKey) strengthPicker(next.levelKey, original.identity.at)
  const editable = next.compound?.events.length === 1 ? next.compound.remove : s
  if (!archive && !fixed && !alternative && ['push','delay'].includes(editable)) {
    const aim = document.createElement('button')
    aim.id = 'aimFault'
    aim.textContent = editable === 'push' ? 'Aim the push · Direction and force ↗' : 'Choose which sensor to delay ↗'
    aim.setAttribute('aria-haspopup','dialog')
    aim.onclick = () => $('#experiment').click()
    box.querySelector('#test').after(aim)
  }
  if (pair) {
    $('#intro h1').textContent = 'Why hold it?'
    $('#intro p').textContent =
      'Current finished on course. Update missed the goal. Switch between them at the same instant.'
    renderPair(
      box,
      next,
      () => {
        const { cell } = trial(next.selected.partner)
        const instant = tick
        task(() => display({ ...next, original: pair[cell.policy], selected: cell }, instant))
      },
      () => {
        const following = pair.next
        task(() => launch(following.scenario, following.index + 1))
      },
      graph.seekSignal
    )
    offerRequestReview(box, pair, $('dialog'), () => play(false))
  }
  if (alternative) {
    const divergence = box.querySelector('#divergence')
    const { lead } = printInfo
    const separation = document.createElement('b')
    separation.textContent = lengthLabel(lead.mm)
    divergence.querySelector('span').append(' · ', separation)
    divergence.setAttribute(
      'aria-description',
      lead.label + ' separation between the two walks at the first physical difference.'
    )
    function inspectButton(id, label, response = null) {
      const button = document.createElement('button')
      button.id = id
      button.setAttribute('aria-haspopup', 'dialog')
      button.textContent = label + ' ↗'
      button.onclick = () => {
        if (response) seek(response.input)
        else play(false)
        const snapshot = graph.snapshot()
        const view = response ? 'response' : 'motion'
        inspectSignals(
          $('dialog'),
          snapshot,
          (i) => current.log.scrub(() => seek(i)),
          (i) =>
            download(graphFile({ ...snapshot, tick: i }, view), 'image/svg+xml', 'svg', '-' + view),
          response
        )
      }
      return button
    }
    const details = box.querySelector('.investigation')
    const print = document.createElement('button')
    print.id = 'print'
    print.setAttribute('aria-haspopup', 'dialog')
    print.textContent = 'Motion print ↗'
    print.onclick = () => {
      play(false)
      openPrint(
        $('dialog'),
        next,
        (i) => graph.seekSignal('tilt', i),
        (svg) => download(svg, 'image/svg+xml', 'svg', '-motion-print')
      )
    }
    const compareTools = document.createElement('div')
    compareTools.className = 'compareTools'
    compareTools.append(print, inspectButton('signals', 'Compare all signals'))
    details.before(compareTools)
    // Keep both the explanation and the fall time within reach on short
    // displays. Opening the explanation restores the whole text column.
    const fall = box.querySelector('.fallJump')
    if (fall) {
      const notes = document.createElement('div')
      notes.className = 'replayNotes'
      details.before(notes)
      notes.append(details, fall)
    }
    if (response) {
      const steps = responseOrder(next, response, (i) => {
        seek(i)
        inspectFeedback()
      })
      const { order, samples } = responseSummary(response)
      const finding = document.createElement('p')
      finding.className = 'sequence'
      finding.textContent = order + ' ' + samples
      details.querySelector('summary').after(finding)
      const readings = document.createElement('details')
      readings.className = 'responseReadings'
      const summary = document.createElement('summary')
      summary.textContent = 'Sensor and motor readings'
      readings.append(summary, ...Array.from(steps.children).slice(2),
        inspectButton('traceJoint', 'Compare signal traces', response))
      steps.append(readings)
      compareTools.before(steps)
      placeResponse()
    }
  }
  // The release study is deliberately separate from a personal controller.
  // Enter its full result, even after a previous, partially completed rehearsal.
  const verdict = () => openEngineering('fleet', { study: 'moderate', order: 'early', full: true })
  if (s === 'clean' && !next.selected) releasePreview(box, $('#intro'), verdict)
  const slickLesson = offerSlick(original, !archive)
  if (s !== 'clean' && personalWalk(next) && (!archive || alternative || slickLesson)) {
    const actions = document.createElement('section')
    actions.id = 'nextDecision'
    actions.setAttribute('aria-label','Continue the investigation')
    function step(id, scope, action, open) {
      const button = document.createElement('button')
      button.id = id
      button.setAttribute('aria-haspopup','dialog')
      const label = document.createElement('small')
      label.textContent = scope
      button.append(label, action + ' →')
      button.onclick = open
      actions.append(button)
    }
    if (slickLesson) {
      actions.className = 'slickDecision'
      step('testWalkRule', 'Same slick floor', 'Can it finish?', () => openEngineering('policy'))
    } else if (!archive) step('testWalkRule', 'This walk', 'Test a speed rule', () => openEngineering('policy'))
    if (alternative) step('reviewFleet', 'Fleet · 80 missions', 'Would you ship it?', verdict)
    if (alternative) step('trainRoute', 'Factory route', archive ? 'Replay delivery' : 'Train controller', () => pathTraining())
    const anchor = box.querySelector('.moments, #test')
    if (anchor) anchor.after(actions)
    else box.append(actions)
  }
  if (next.selected || next.alternative) {
    const portable = document.createElement('button')
    portable.id = 'openBlackBox'
    portable.textContent = 'Black box · Save or check this walk ↗'
    portable.setAttribute('aria-haspopup','dialog')
    portable.onclick = () => openEngineering('incident')
    if (pair) {
      portable.textContent = 'Keep or verify this failure · Black box →'
      const back = document.createElement('button')
      back.id = 'returnFleet'
      back.textContent = 'Return to Mission control'
      back.onclick = () => openEngineering('fleet')
      box.querySelector('#finish').after(portable, back)
    } else if (alternative) {
      portable.textContent = 'Black box ↗'
      portable.title = 'Save or check this walk'
      portable.setAttribute('aria-description', portable.title)
      box.querySelector('#print').after(portable)
    } else box.append(portable)
  }
  runDetails(box, next, seek)
  edits.show(box, next, restoreEdit)
  const panel = $('aside')
  panel.scrollTop = 0
  // On a short phone the visitor may have scrolled past the finding to
  // reach the disturbance buttons. Reveal the new result without animation.
  if (!next.selected && s !== 'clean' && window.scrollY > 0 && panel.getBoundingClientRect().top < 0)
    panel.scrollIntoView({ block: 'start', behavior: 'instant' })
  $('#traceLoop').hidden = s === 'clean'
  $('#editTiming').hidden = !!archive || s === 'clean' || !personalWalk(next)
  graph.load(next)
  lab.changed(next)
  clip = alternative
    ? highlight(original.identity.at, next.first, pauseAt, horizon(original))
    : null
  if (pair) return seek(from)
  if (!$('#labDesk').hidden) return seek(pauseAt ?? from)
  if (clip && !reduced.matches && !$('dialog').open) return watchSplit(true)
  show(reduced.matches && pauseAt != null ? pauseAt : from)
  play(!reduced.matches && !$('dialog').open)
}

async function task(fn) {
  if (busy) return
  leaveFactory()
  const keyboard = document.activeElement?.matches(':focus-visible') && fn !== boot
  busy = true
  progress(archive ? 'Checking the recording…' : 'Preparing the walk…')
  workState.hidden = false
  $('#labActions nav').setAttribute('aria-busy', 'true')
  attempt = current?.log
  const previous = current
  const previousTick = tick
  let failed = false
  play(false)
  for (const el of controls) el.disabled = true
  $('#gait').inert = true
  try {
    await fn()
  } catch (error) {
    failed = true
    if (preview) {
      stopPreview()
      drawPath = null
      if (previous) {
        for (const button of document.querySelectorAll('[data-case]'))
          button.setAttribute('aria-pressed', button.dataset.case === previous.original.scenario)
        show(previousTick)
      }
    }
    current = previous
    console.error(error)
    lab.stayPaused()
    lab.show(false, false)
    status(current ? 'Experiment withheld' : 'Simulation unavailable')
    const detail = document.createElement('p')
    detail.textContent = error.message
    const retry = document.createElement('button')
    retry.textContent = 'Retry'
    retry.onclick = () => task(fn)
    box.append(detail, retry)
    if (attempt) {
      const failure = attempt.failure(archive ? 'recorded' : 'worker')
      const report = document.createElement('button')
      report.id = 'saveFailure'
      report.textContent = 'Save failure log'
      report.onclick = () =>
        download(JSON.stringify(failure), 'application/json', 'json', '-failure', 'lab')
      box.append(report)
    }
    if (previous) {
      $('#label').textContent = 'Previous walk paused'
      const resume = document.createElement('button')
      resume.id = 'restoreTrial'
      resume.textContent = 'Return to previous walk'
      resume.onclick = () =>
        task(() => {
          display(previous, previousTick)
          seek(previousTick)
        })
      box.append(resume)
    }
    if (!archive || archive.onDemand) offerReplay()
  } finally {
    attempt = null
    busy = false
    $('#gait').inert = failed || !current
    workState.hidden = true
    $('#labActions nav').setAttribute('aria-busy', 'false')
    for (const el of controls) {
      // A rejected trial must never leave an export looking like its result.
      const canNavigate = el.matches('nav button,#map')
      el.disabled = !current || (failed && !canNavigate)
    }
    if (keyboard && !$('dialog').open) {
      const next =
        (!$('#labDesk').hidden && !$('#test, #gap') && $('#labDesk [aria-pressed=true]')) ||
        (box.querySelector('#releasePreview') && $('[data-case="slip"]')) ||
        box.querySelector('#partner') ||
        box.querySelector('button.primary') ||
        box.querySelector('button') ||
        $('#play')
      if (next.getClientRects().length) next.focus()
      else $('[data-case]').focus()
    }
  }
}

const sendToLab = labWorkers(
  () => {
    if (!window.crossOriginIsolated)
      throw Error('Live simulation requires an isolated localhost session.')
    return new Worker('./worker.js', { type: 'module' })
  },
  (message) => {
    if (!current) {
      progress(message + '…')
      box.querySelector('h2').textContent = message + '…'
    }
  },
  // Avoid a second resident WASM heap on memory-constrained devices.
  window.navigator.hardwareConcurrency >= 4 && (window.navigator.deviceMemory ?? 4) >= 8
)
function simulate(log, scenario, options, poses) {
  return sendToLab(log, files, scenario, options, poses)
}
async function loadRecord(log, s, key, options, poses) {
  return log.measure(archive ? 'replay' : 'trial', async () => {
    const record = archive
      ? await recording(archive, key)
      : await verify(await simulate(log, s, options, poses))
    const { identity } = record
    if (
      record.scenario !== s ||
      horizon(record) !== (options?.horizon ?? END) ||
      JSON.stringify(identity.weights) !== JSON.stringify(options?.weights ?? null) ||
      Object.entries(options ?? {}).some(
        ([field, value]) => field !== 'weights' && identity[field] !== value
      )
    ) {
      throw Error('Trial does not match the requested scenario')
    }
    return record
  })
}
// Keep the existing verified trial intact until the worker returns the
// complete tape. A failed run can then restore the last known-good frame.
let preview
function startPreview(log, scenario, identity, end, from) {
  if (archive || reduced.matches || document.hidden) return
  const stream = livePreview(scenario, identity, end, Math.max(0, from))
  const first = log.begin('preview.firstDraw')
  $('#mode').textContent = 'Live simulation'
  const panel = document.createElement('div')
  panel.className = 'liveTrace'
  panel.innerHTML = `<span></span><svg aria-hidden="true" viewBox="0 0 ${end} 184" preserveAspectRatio="none"><polyline/></svg>`
  const label = panel.querySelector('span')
  const line = panel.querySelector('polyline')
  const points = []
  const rows = stream.context.original.rows
  const cue = $('#cue')
  let map, painted = false
  $('.track').append(panel)
  $('main').setAttribute('data-preview', '')
  $('#label').textContent = names[scenario]
  for (const button of document.querySelectorAll('[data-case]'))
    button.setAttribute('aria-pressed', button.dataset.case === scenario)
  preview = {
    frame(now) {
      if (reduced.matches || document.hidden || $('dialog').open) return
      const row = stream.sample(now)
      if (!row) return
      if ($('#overhead').hidden) {
        try {
          log.render('webgl', () => draw(row, null, stream.context))
        } catch (error) {
          console.warn(error)
          setView(true, true)
        }
      }
      if (!$('#overhead').hidden) {
        map ??= runMap($('#overhead'))
        log.render('overhead', () => map(row, null, stream.context))
      }
      while (points.length <= row.tick) {
        const i = points.length
        points.push(i + ',' + (182 - rows[i].tilt * 180 / Math.PI).toFixed(2))
      }
      line.setAttribute('points', points.join(' '))
      const time = (row.tick / HZ).toFixed(2) + ' s'
      label.textContent = 'Trunk tilt · ' + (row.tilt * 180 / Math.PI).toFixed(1) + '°   /   ' + time
      cue.hidden = false
      cue.toggleAttribute('data-active', row.tick >= identity.at)
      cue.textContent = names[scenario] + ' · ' + time
      if (!painted) first('ok')
      painted = true
    },
    close() {
      if (!painted) first('skipped')
      cue.hidden = true
      panel.remove()
      $('main').removeAttribute('data-preview')
      return stream.tick
    }
  }
  return stream.append
}
function stopPreview() {
  const position = preview?.close()
  preview = null
  return position
}

function restoreEdit(source, position) {
  return task(() => {
    display(source, position)
    seek(position)
  })
}
function editableGraph(rail, data, width, left, right) {
  const source = current
  if (archive || !personalWalk(source)) return
  function available() {
    return source === current && !busy && !run && !$('#scrub').disabled
  }
  function apply(draft) {
    if (!available()) return
    const rememberEdit = edits.capture(source, tick)
    const { surface, mix, key, at, length } = eventRequest(draft)
    task(async () => {
      if (mix) await launchCompound(mix)
      else if (surface) await launchSurface(surface, at)
      else await launch(key, null, at, length)
      rememberEdit(current)
      edits.show(box, current, restoreEdit)
    })
  }
  function edit() {
    if (!available() || $('dialog').open) return
    play(false)
    openEvent($('dialog'), source, apply)
  }
  $('#editTiming').onclick = edit
  eventHandle(rail, data, width, left, right, {
    pause() { if (available()) play(false) },
    edit,
    move(at) { apply({ ...draftFor(source), at }) }
  })
}

function adjustSurface(context) {
  play(false)
  openSurface($('dialog'), context.original.identity.event, !!archive,
    (input, at) => task(() => launchSurface(input, at)))
}

const remember = sessionWalks()
function menuWalk(log, scenario, options, key, end, from) {
  const fresh = () => loadRecord(log, scenario, key, options,
    startPreview(log, scenario, { at: AT, ...options }, end, from))
  return archive ? fresh() : remember(log, scenario, options, fresh, verify)
}

async function launchSurface(input, at = AT) {
  const log = investigationLog()
  attempt = log
  status((archive ? 'Opening ' : 'Simulating ') + names[input.kind].toLowerCase() + '…')
  const fresh = () => log.measure(archive ? 'replay' : 'trial', () => {
    const poses = startPreview(log, input.kind, { ...input, at }, END, at - 45)
    return surfaceTrial(archive, (message) => simulate(log, 'run', message, poses), input, at)
  })
  const original = await (archive ? fresh() : remember(log, input.kind, { ...input, at }, fresh, verifyRunOriginal))
  display(surfaceView({ original }, log, archive ? 'recorded' : 'worker'), stopPreview() ?? at - 45)
}

async function launchCompound(settings) {
  const input = compoundInput(settings)
  const at = input.at ?? AT
  const log = investigationLog()
  attempt = log
  status(archive ? 'Checking recorded pair…' : 'Simulating the walk…')
  const fresh = () => log.measure(archive ? 'replay' : 'trial', async () => {
    const identity = Object.assign({ at }, ...input.events)
    const end = input.horizon ?? LONG
    if (identity.forceN && end === LONG) identity.secondAt = at + END
    const poses = startPreview(log, 'compound', identity, end, at - 45)
    return readMix(archive, request => simulate(log, 'run', request, poses), input)
  })
  const original = await (archive ? fresh() : remember(log, 'compound', input, fresh, verifyCompoundOriginal))
  display({ original, compound: input, log, source: archive ? 'recorded' : 'worker' }, stopPreview() ?? at - 45)
}

async function launch(key, index = null, at = AT, length = duration) {
  if (isSurface(key)) return launchSurface(surfacePresets.find((item) => item.key === key).input)
  const level = index === null && key !== 'clean' ? levelFor(key) : null
  const s = level?.scenario ?? key
  const { cell, options: settings } =
    index === null ? { options: at === AT ? level?.options : atStep(key, at) } : trial(index)
  const extended = index === null && length === LONG && level !== balance && level !== recovery
  const options = extended ? extendedOptions(s, settings) : settings
  if (archive && at !== AT) throw Error('Changing the timing requires live simulation.')
  status((archive ? 'Opening ' : 'Simulating ') + names[s].toLowerCase() + '…')
  const log = investigationLog()
  attempt = log
  const from = s === 'clean' ? 0 : at - 45
  const recordingKey = cell ? 'cell' + index : extended ? 'long-' + key : key
  const original = await (cell || level === balance || level === recovery
    ? loadRecord(log, s, recordingKey, options)
    : menuWalk(log, s, options, recordingKey, extended ? LONG : END, from))
  log.measure('evidence.identity', () => {
    if (level === balance) checkBalance({ original })
    if (level === recovery) checkRecovery({ original })
    if (cell && cell.partner == null) assertStudyTrace(index, original)
  })
  let pair
  if (cell?.partner != null) {
    const partner = trial(cell.partner)
    status('Checking both controllers…')
    const other = await loadRecord(log, s, 'cell' + cell.partner, partner.options)
    const records = { [cell.policy]: original, [partner.cell.policy]: other }
    pair = log.measure('policy.match', () => matchedPair(index, records.base, records.candidate))
  }
  display(
    {
      original,
      log,
      pair,
      levelKey: level?.key,
      selected: cell,
      source: archive ? 'recorded' : 'worker'
    },
    pair ? pair.start : stopPreview() ?? (s === 'clean' ? 0 : original.identity.at - 45)
  )
}
// Playground and sweeps use exactly the same replay gates. The active check
// lets a dismissed experiment stop at the next safe worker boundary.
async function verifiedBranch(context, active = () => true, poses) {
  const { original, levelKey, log } = context
  const { scenario, identity } = original
  const { cleanKey } = levelFor(levelKey)
  if (archive) {
    const prefix = horizon(original) === LONG ? 'long-' : ''
    const proof = await log.measure('comparison', () =>
      recordedBranch(archive, original, prefix + levelKey, prefix + referenceKey(levelKey, cleanKey, !!prefix))
    )
    return { ...context, ...proof }
  }
  const control = await log.measure('null.replay', async () => {
    const repeat = await verify(await simulate(log, scenario, identity, poses))
    if (original.traceHash !== repeat.traceHash) throw Error('Unchanged replay failed')
    return repeat
  })
  if (!active()) return
  if (active() && busy) progress('Simulating the comparison…')
  const alternative = await simulate(log, 'clean', identity)
  const first = await log.measure('comparison', () => compare(original, control, alternative))
  return { ...context, control, alternative, first }
}

async function branch() {
  status('Checking unchanged replay…')
  let poses
  if (!archive) {
    const { original, log } = current
    poses = startPreview(log, original.scenario, original.identity, horizon(original), original.identity.at - 45)
  }
  if (current.compound) {
    const { original, log } = current
    const proof = await log.measure('comparison', () =>
      branchMix(archive, request => simulate(log, 'run', request, poses), original))
    stopPreview()
    return display({ ...current, ...proof }, original.identity.at - 25)
  }
  if (current.surface) {
    const { log, surface, source } = current
    const tape = await log.measure('comparison', () =>
      surfaceBranch(archive, (message) => simulate(log, 'run', message, poses), surface.original))
    stopPreview()
    return display(surfaceView(tape, log, source), current.original.identity.at - 25)
  }
  const proof = await verifiedBranch(current, undefined, poses)
  stopPreview()
  if (proof.levelKey === balance.key) checkBalance(proof)
  if (proof.levelKey === recovery.key) checkRecovery(proof)
  display(proof, proof.original.identity.at - 25)
}

function controllerEditor(back, label) {
  const log = investigationLog()
  openControllerLab($('dialog'), {
    recorded: !!archive,
    simulate: (scenario, options) => simulate(log, scenario, options),
    back
  })
  $('#labBack').textContent = label
}

const experiment = workbench($('dialog'), {
  recorded: !!archive,
  async verifiedPair({ key, scenario, options }, active) {
    const log = investigationLog()
    const prefix = options.horizon === LONG ? 'long-' : ''
    const original = await loadRecord(log, scenario, prefix + key, options)
    if (!active()) return
    return verifiedBranch({
      original, levelKey: key, log, source: archive ? 'recorded' : 'worker'
    }, active)
  },
  editController: (back) => controllerEditor(back, '← Experiment setup'),
  inspect: (proof, sample) => task(() => {
    display(proof, proof.first)
    const back = document.createElement('button')
    back.id = 'backSweep'
    back.textContent = '← All four settings'
    back.setAttribute('aria-haspopup', 'dialog')
    back.onclick = () => {
      play(false)
      experiment(proof.original.scenario, duration, proof.original.identity.at, true)
    }
    box.querySelector('.responseOrder, .compareTools').before(back)
    seek(sample?.tick ?? proof.first)
    if (sample) inspectFeedback(sample)
    else $('#divergence').focus()
  }),
  download
})
function investigationLabel(noun) {
  const open = $('#engineeringOpen')
  open.setAttribute('aria-label', 'Investigate ' + noun)
  open.querySelector('.contextNoun').textContent = ' ' + noun
  open.toggleAttribute('data-route', noun === 'run')
}
// The factory owns the main stage until the visitor explicitly leaves it.
// Keep the paused walk intact so returning never runs a new simulation.
function leaveFactory() {
  if (!activePath) return
  activePath.dispose()
  activePath = null
  $('main').removeAttribute('data-factory')
  $('#walkContext').hidden = true
  const open = $('#engineeringOpen')
  investigationLabel(engineeringHome === 'fleet' ? 'fleet' : 'walk')
  open.setAttribute('aria-haspopup', 'dialog')
  open.title = 'Engineering · Explore walk results, fleet tests, speed rules and design choices'
  open.setAttribute('aria-description', 'Explore walk results, fleet tests, speed rules and design choices')
  open.disabled = $('#experiment').disabled = false
}
$('#walkContext').onclick = () => {
  leaveFactory()
  $('#experiment').focus()
  show(tick)
}
function pathTraining(resume) {
  play(false)
  const dialog = $('dialog')
  const log = resume?.log ?? investigationLog()
  const previous = activePath
  // Opening a second draft is reversible. Park the previous artifact
  // outside the document to keep IDs unique, including the SVG symbols.
  if (previous) {
    previous.pause()
    previous.root.remove()
    dialog.addEventListener('close', () => {
      if (previous === activePath) $('main').append(previous.root)
    }, { once: true })
  }
  openWarehouse(dialog, {
    recorded: !!archive,
    cinema: draw?.borrow,
    remember: state => { lastPath = { ...state, log, home: engineeringHome } },
    resume,
    activate(session) {
      leaveFactory()
      activePath = session
      $('main').setAttribute('data-factory', '')
      $('main').append(session.root)
      $('#walkContext').hidden = false
      const open = $('#engineeringOpen')
      open.disabled = false
      investigationLabel('run')
      open.removeAttribute('aria-haspopup')
      open.title = 'Inspect the selected factory run'
      open.setAttribute('aria-description', open.title)
    },
    running(pending, hasResult) {
      $('#experiment').disabled = pending
      $('#engineeringOpen').disabled = pending || !hasResult
    },
    run: (request, trialLog) => simulate(trialLog, 'run', request),
    save: result => download(JSON.stringify({ ...result, log: result.log ?? log.report() }), 'application/json', 'json', '-v3', 'path-training'),
    release: () => openEngineering('fleet',
      { study: 'moderate', order: 'early', full: true }, $('#routeReference'))
  })
}
const factoryShortcut = $('#factoryShortcut')
factoryShortcut.textContent = archive ? 'Replay Factory route ↗' : 'Draw a Factory route ↗'
if (!archive) factoryShortcut.setAttribute('aria-haspopup', 'dialog')
factoryShortcut.onclick = () => pathTraining()
$('#experiment').onclick = () => {
  play(false)
  activePath?.pause()
  openBuilder($('dialog'), current, duration, !!archive, {
    single: ({ key, input }, length) => task(() => isSurface(input.kind)
      ? launchSurface(input) : launch(key, null, AT, length)),
    mix: input => task(() => launchCompound(input)),
    fleet: plan => openEngineering('fleet', plan),
    warehouse: () => pathTraining(),
    sweep: experiment
  })
}
$('#explore').onclick = () => {
  play(false)
  openExplore($('dialog'), current, graph.snapshot(), seek, graph.seekSignal)
}
function inspectFeedback(sample, motorsFirst = false) {
  const moving = playing
  play(false)
  const joint = $('main').dataset.tools === 'inspect' && $('#gaitSignal')?.value
  openFeedback($('dialog'), current, tick, (i, replaying) => replaying ? seek(i) : current.log.scrub(() => seek(i)), sample, moving, motorsFirst, joint || undefined)
}
$('#labMotors').onclick = () => inspectFeedback(null, true)
$('#labLoop').onclick = $('#traceLoop').onclick = $('#controlLoop').onclick = () => inspectFeedback()
function frame(now) {
  if (preview) preview.frame(now)
  else if (run) run.frame(now)
  else if (playing) {
    // Slow inspection changes the presentation clock only. Both bodies
    // still address exactly the same integer simulation sample.
    const elapsed = Math.max(0, now - playback.time)
    if (playback.clip) {
      const step = playback.clip.frame(elapsed)
      if (step.phase === 'stop') {
        const resume = playback.auto && looping()
        play(false)
        show(step.tick)
        if (resume) play(true)
      } else if (step.phase !== playback.phase) {
        playback.phase = step.phase
        watchLabel(step.phase)
      }
      if (step.tick !== tick) show(step.tick)
    } else {
      let i = playback.from + Math.floor((elapsed * HZ * playback.rate) / 1000)
      if (i >= playback.end) {
        if (looping() && playback.rate === 1) {
          // Rewind on exact cycle boundaries. Never append a reset to the trace.
          i %= playback.end
          playback.from = i
          playback.time = now
        } else {
          i = playback.end
          play(false)
        }
      }
      if (i !== tick) show(i)
    }
  }
  requestAnimationFrame(frame)
}
reduced.addEventListener?.('change', (e) => {
  if (e.matches) { lab.stayPaused(); play(false); run?.suspend(); activePath?.pause() }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { lab.stayPaused(); play(false); run?.suspend(); activePath?.pause() }
})
$('#play').onclick = () => {
  lab.stayPaused()
  const { start, end } = graph.playback()
  if (tick === end) show(start)
  play(!playing)
}
$('#duration').onchange = () => {
  const length = Number($('#duration').value)
  const { original, levelKey } = current
  $('#duration').value = String(horizon(original))
  task(() => launch(levelKey ?? 'clean', null, original.identity.at, length))
}
$('#reset').onclick = () => task(() => launch('clean'))
for (const el of document.querySelectorAll('[data-case]'))
  el.onclick = () => task(() => launch(el.dataset.case))
function download(content, type, extension, suffix = '', label = current.original.scenario) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = 'aftermath-' + label + suffix + '.' + extension
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
$('#save').onclick = () => {
  // A matched controller pair is two distinct tasks. Export only the visible trial.
  download(JSON.stringify(current.surface ? surfaceExport(current) : exportTrial(current)), 'application/json', 'json')
}
$('#expand').onclick = () => {
  play(false)
  openScope(
    $('dialog'),
    graph.snapshot(),
    (i) => current.log.scrub(() => seek(i)),
    (snapshot) => download(scopeFile(snapshot), 'image/svg+xml', 'svg', '-expanded')
  )
}
$('#saveGraph').onclick = () => download(graphFile(graph.snapshot()), 'image/svg+xml', 'svg')
$('#about').onclick = () => {
  play(false)
  $('article').replaceChildren($('#notes').content.cloneNode(true))
  if (current && !busy)
    runDetails($('article'), current, (i) => {
      $('dialog').close()
      seek(i)
    })
  $('dialog').showModal()
}
$('#map').onclick = () => {
  play(false)
  const dialog = $('dialog')
  function editController() {
    const article = dialog.querySelector('article')
    const study = article.querySelector('.policy-study')
    const scroll = dialog.scrollTop
    controllerEditor(() => {
      article.replaceChildren(study)
      dialog.scrollTop = scroll
      $('#exploreController').focus({ preventScroll: true })
    }, '← Policy studies')
  }
  showStudy(dialog, (s, i) => task(async () => {
    await launch(s, i, AT, END)
    // A strength selected from the study should be visible in the playground.
    if (i == null) lab.show(true, false)
  }), editController, (report) => download(JSON.stringify(report, null, 2) + '\n', 'application/json', 'json', '-v1', 'release-decision'))
}
// Route setup may already own the lab dialog. Leave its DOM, unsent
// inputs and borrowed camera mounted while browsing the published data.
function fleetReference(opener) {
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-label', 'Published study · 80 walks')
  dialog.append($('dialog > form').cloneNode(true), document.createElement('article'))
  dialog.addEventListener('close', () => {
    dialog.remove()
    opener.focus({ preventScroll: true })
  }, { once: true })
  document.body.append(dialog)
  return dialog
}
function openEngineering(first, plan, opener) {
  play(false)
  const dialog = opener ? fleetReference(opener) : $('dialog')
  const referenceOnly = !!(opener || activePath)
  const log = investigationLog()
  const closeAndRun = (fn) => {
    dialog.close()
    return task(fn)
  }
  engineering(dialog, {
    referenceOnly,
    current, live: !archive, recorded: !!archive, download, log, archive, cinema: draw?.borrow,
    pathTraining: () => {
      if (referenceOnly) {
        dialog.close()
        return
      }
      if (lastPath) engineeringHome = lastPath.home
      pathTraining(lastPath)
    }, hasPath: !!(activePath || lastPath),
    // The factory's reference study must not change the paused walk's
    // investigation destination, including when the study is dismissed.
    plan, rememberFleet: () => {
      if (referenceOnly) return
      engineeringHome = 'fleet'
      investigationLabel('fleet')
    },
    fleetWalk: archive ? null : (scenario, options) => loadRecord(log,scenario,null,options),
    simulate: archive ? null : (scenario, options) => simulate(log,scenario,options),
    notes: () => { dialog.close(); $('#about').click() },
    openWalk: ({key,index,at,length}) => closeAndRun(() => launch(key,index,at,length)),
    openMission: (study, {scenario, at, policy}) => closeAndRun(async () => {
      attempt = log
      const selected = {study,scenario,at,policy}
      const {options,expectedHash} = verifiedMissionOptions(selected)
      status('Checking mission against its study…')
      const original = await loadRecord(log,scenario,null,options)
      if (original.traceHash !== expectedHash) throw Error('This walk differs from the study.')
      display({original, selected, log, source:'worker'}, at - 45)
    }),
    async restore(text,active) {
      if (!active()) return
      const checked = (log,scenario,options) => {
        if (!active()) throw Error('Import cancelled')
        return simulate(log,scenario,options)
      }
      const {context,tick} = await replayIncident(text,{archive, log, simulate:checked})
      if (active()) await closeAndRun(() => {
        display(context,tick)
        seek(tick)
      })
    }
  }, first)
}
$('#engineeringOpen').onclick = () => activePath
  ? activePath.investigate()
  : openEngineering(engineeringHome)
const runButton = $('#runToggle')
if (archive) {
  runButton.textContent = 'Live setup'
  runButton.removeAttribute('aria-pressed')
  runButton.setAttribute('aria-haspopup', 'dialog')
}
runButton.onclick = () => {
  if (run) {
    run.destroy()
    run = null
    $('#console footer').append($('#changeView'), $('#no3d'))
    runButton.textContent = 'Run mode'
    runButton.setAttribute('aria-pressed', 'false')
    $('main').removeAttribute('data-run')
    $('#split').hidden = !current.alternative
    if (current.alternative) setLegend(current.original)
    drawPath = null
    show(tick)
    runButton.focus()
    return
  }
  play(false)
  if (archive) {
    const note = document.createElement('section')
    note.id = 'liveNote'
    note.innerHTML = `<h2>Run mode needs live physics</h2>
      <p>This edition plays verified recordings. Try Sticky floor or Moving platform from the main menu. Continuous walking and custom settings need the local MuJoCo worker.</p>
      <p>From a built Aftermath checkout, start the live lab and choose Run mode.</p>
      <code>python3 -B backend/serve.py --open</code>`
    if (window.crossOriginIsolated && /^https?:$/.test(location.protocol))
      note.insertAdjacentHTML('beforeend', '<a href="./live.html">Open live lab →</a>')
    $('article').replaceChildren(note)
    $('dialog').showModal()
    return
  }
  runButton.before($('#changeView'), $('#no3d'))
  runButton.textContent = 'Exit run'
  runButton.setAttribute('aria-pressed', 'true')
  $('main').setAttribute('data-run', '')
  $('#split').hidden = $('#cue').hidden = true
  $('#stage').removeAttribute('data-fork')
  let map
  run = runMode($('main'), {
    reduced,
    send: (log, message) => simulate(log, 'run', message),
    draw(a, b, context, log) {
      $('#split').hidden = !b
      if (b) {
        setLegend(context.original)
      }
      if ($('#overhead').hidden) {
        try {
          log.render('webgl', () => draw(a, b, context))
        } catch (e) {
          console.warn(e)
          return setView(true, true)
        }
      } else {
        map ??= runMap($('#overhead'))
        log.render('overhead', () => map(a, b, context))
      }
      updateRail(a, b, context.first, $('#overhead').hidden)
      if (!b && context.original.scenario === 'platform')
        $('#position').textContent = 'Deck Y ' + Math.round(a.platform[0] * 1000) +
          '  Z ' + Math.round(a.platform[1] * 1000) + ' mm'
    },
    save: (proof) => download(JSON.stringify(proof), 'application/json', 'json', '-proof', 'run'),
    exit: () => runButton.click()
  })
}

async function boot() {
  // A retry cannot add cross-origin isolation to the current document.
  // Give the visitor a working route before decoding meshes or starting WASM.
  if (!archive && !window.crossOriginIsolated) return explainLocalServer()
  status('Loading Microduck…')
  if (!archive) offerReplay()
  if (archive) progress('Opening the recorded walk…')
  $('#label').textContent = archive ? 'Recorded trials' : 'Live simulation'
  const log = investigationLog()
  attempt = log
  if (!files) files = await log.measure('assets.init', () => readRobot(window.robotFiles))
  delete window.robotFiles
  // Decode the first recording or initialize the worker while Three builds the scene.
  const firstWalk = archive
    ? loadRecord(log, 'clean', 'long-clean', { horizon: LONG })
    : remember(log, 'clean', { horizon: LONG },
      () => loadRecord(log, 'clean', 'long-clean', { horizon: LONG }), verify)
  if (!draw) {
    try {
      draw = log.measure('scene.init', () =>
        scene(
          $('#view'),
          new TextDecoder().decode(files.get('robot_allcollisions_backlash.xml')),
          files
        )
      )
      const canvas = $('#view canvas')
      canvas.addEventListener('webglcontextlost', () => setView(true, true))
      canvas.addEventListener('webglcontextrestored', () => setView(true))
    } catch (error) {
      console.warn(error)
      setView(true, true)
    }
  }
  $('#mode').textContent = archive ? 'Recorded trials' : 'Live simulation'
  display({ log, original: await firstWalk, source: archive ? 'recorded' : 'worker' }, 0)
  // The standalone replay never starts a physics worker. The scene owns its geometry.
  if (archive) files = null
}
requestAnimationFrame(frame)
task(boot)
