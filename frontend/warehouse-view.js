import { trainingPlan, trainingContrast, roundName } from './warehouse-learning.js'
import { showLearningLink, showPractice } from './warehouse-coach.js'
import { routeLayout } from './warehouse-layout.js'
import { player } from './warehouse-player.js'
import { seconds, speed, settings, outcomes } from './warehouse-format.js'
import { docked, pairLabels } from './warehouse-pairs.js'
import { showResult, renderPairs, runPlan } from './warehouse-results.js'
import { showFleet, fleetNavigation } from './warehouse-fleet.js'
import { trainingProgress } from './warehouse-progress.js'
import { roundReading } from './warehouse-workspace.js'
import { designSpace } from './warehouse-cost.js'
import { pathDecision } from './warehouse-decision.js'
import { hazardEditor, hazardNames } from './warehouse-editor.js'
import { hazardChanges, sameHazards } from './warehouse-hazards.js'
import { trainingPlot, inspectSearch } from './warehouse-story.js'
import { withDetail } from './warehouse-detail.js'
import detail from '../reports/warehouse-detail.json' with { type: 'json' }
import baseReport from '../reports/warehouse.json' with { type: 'json' }
import { HZ } from './contract.js'
import { investigationLog } from './run-log.js'
import { warehouseMap } from './warehouse-map.js'
import {
  DEFAULT_ROUTE,
  fleetSizes,
  testRouteFleet,
  trainFleet,
  startingPolicy
} from './warehouse.js'

// Unpack the optional recorded poses only when the recording is opened.
let example
export function openWarehouse(dialog, options) {
  const workspace = new RouteWorkspace(dialog, options)
  workspace.open()
}

// Each open workspace owns its editor, the last completed report and one
// cancellable job. Views borrow that state and never create a second worker.
class RouteWorkspace {
  constructor(dialog, options) {
    this.dialog = dialog
    const { run, recorded, save, release, resume, cinema, remember, activate, running } = options
    Object.assign(this, {
      run,
      recorded,
      save,
      release,
      resume,
      cinema,
      remember,
      activate,
      running
    })
    this.dispose = this.dispose.bind(this)
    this.recipe = this.recipe.bind(this)
  }
  open() {
    this.host = this.dialog.querySelector('article')
    this.host.innerHTML = routeLayout(this.recorded, this.release)
    this.root = this.host.querySelector('#warehouse')
    this.get = (s) => this.root.querySelector(s)
    this.viewBar = this.get('#pathViews')
    this.panes = Array.from(this.viewBar.querySelectorAll('[data-pane]'))
    this.nextStep = this.get('#pathNext')
    this.showTests = this.get('#pathTests')
    this.train = this.get('#warehouseTrain')
    this.retest = this.get('#warehouseRetest')
    this.cancel = this.get('#warehouseStop')
    this.status = this.get('#warehouseStatus')
    this.progress = this.get('#warehouseProgress')
    this.load = this.get('#warehouseExample')
    this.restore = this.get('#warehouseRestore')
    this.download = this.get('#warehouseSave')
    this.discard = this.get('#routeDiscard')
    this.editButton = this.get('[data-pane="setup"]')
    this.rounds = this.get('#routeEpochs')
    this.size = this.get('#fleetSize')
    this.fleet = this.get('#routeFleet')
    this.cruise = this.get('#routeSpeed')
    this.gain = this.get('#routeGain')
    this.initialPolicy = () => ({
      speed: Number((+this.cruise.value / 100).toFixed(3)),
      gain: +this.gain.value
    })
    this.setupControls()
    this.connectMap()
    this.bindCommands()
  }
  setupControls() {
    for (const el of [this.rounds, this.cruise, this.gain, this.size]) el.oninput = this.recipe
    this.get('#routeDefaults').onclick = () => {
      this.rounds.value = '3'
      this.size.value = '3'
      this.cruise.value = String(startingPolicy.speed * 100)
      this.gain.value = String(startingPolicy.gain)
      this.recipe()
    }
    this.get('#routeDefaults').onclick()

    this.download.onclick = () =>
      this.save({
        ...this.report,
        decision: pathDecision(this.report),
        inspection: {
          pane: this.root.dataset.view,
          signal: this.get('#routeSignal').value,
          hash: this.replay.selected.hash,
          tick: +this.get('#warehouseScrub').value,
          joint: +this.get('.psSelect select').value,
          assumedResetSeconds: +this.get('#routeRecovery').value
        }
      })
    this.route = DEFAULT_ROUTE
    this.mounted = false
  }
  connectMap() {
    this.map = warehouseMap(
      this.get('#warehouseMap'),
      this.route,
      this.recorded
        ? null
        : (next) => {
            if (this.report) this.committed = this.snapshot()
            this.route = next
            this.saved = this.practice = null
            this.editor.reroute(next)
            this.reset('Route edited. Train a new policy for this path.')
          },
      this.recorded ? null : (point) => this.editor.place(point),
      (kind) => this.editor.select(kind)
    )
    this.replay = player(this.root, this.map, this.cinema, () => ({
      route: this.route,
      report: this.report
    }))
    // Open a separate study over the existing route, even during placement.
    // No serialization can recover an unplaced marker or an unsent edit.
    this.get('#routeReference').onclick = () => {
      if (!this.release || this.job) return
      this.replay.stop()
      this.release(this.snapshot())
    }
    this.editor = hazardEditor(this.root, this.map, () => {
      if (this.report) this.committed = this.snapshot()
      const changes = this.saved ? hazardChanges(this.reference().hazards, this.editor.list) : []
      this.reset(
        changes.length > 1
          ? 'Multiple changes · stress test only. Retrain to compare controllers under the same hazards.'
          : changes.length === 1
            ? 'Same controller · one change. Test before retraining.'
            : this.saved
              ? 'Reference conditions restored. Reopen the saved result or add a challenge.'
              : ''
      )
    })
    // An explicit practice challenge borrows the candidate AND its original
    // conditions. Never promote it by visiting setup or viewing a replay.
    this.reference = () => this.practice ?? this.saved
    this.lastPair = 0
  }
  bindCommands() {
    for (const button of this.panes) button.onclick = () => this.pane(button.dataset.pane)
    this.restore.onclick = () => {
      this.practice = null
      this.editor.load(this.saved.hazards)
      this.review(this.saved, this.saved === example ? 'Recorded' : 'Live')
      this.status.textContent = 'Restored the saved training runs.'
    }
    this.load.onclick = () => {
      example ??= withDetail(baseReport, detail)
      this.get('#routeDefaults').onclick()
      this.route = example.route
      this.editor.load([])
      this.map.setRoute(this.route)
      this.practice = null
      this.saved = example
      this.review(example, 'Recorded')
      this.status.textContent = 'Change the disturbance to challenge the recorded policy.'
    }
    this.train.onclick = () => this.launch(false)
    this.retest.onclick = () => this.launch(true)
    this.cancel.onclick = () => {
      this.cancel.disabled = true
      this.status.textContent = 'Stopping after this run…'
      this.job?.abort()
    }
    this.dialog.addEventListener('close', this.dispose, { once: true })
    if (!this.dialog.open && (!this.activate || (!this.resume && !this.recorded)))
      this.dialog.showModal()
    this.editor.draw()
    this.get('h2').focus()
    this.dialog.scrollTop = 0
    this.discard.onclick = () => this.restoreSnapshot(this.committed)
    if (this.resume) this.restoreSnapshot(this.resume)
    else if (this.recorded) this.load.onclick()
  }

  recipe() {
    const policy = this.initialPolicy()
    this.get('[for="routeSpeed"]').textContent = speed(policy.speed)
    this.get('[for="routeGain"]').textContent = +policy.gain.toFixed(3) + ' /s'
    this.get('#trainingBudget').textContent =
      this.rounds.value +
      (+this.rounds.value === 1 ? ' epoch' : ' epochs') +
      ' × 4 attempts. Only speed and steering change.'
    this.plan()
    const turn = Math.min(1.2, (Math.PI / 6) * policy.gain)
    this.get('#routeTurn').textContent =
      '30° off course → request ' +
      turn.toFixed(2) +
      ' rad/s' +
      (turn === 1.2 ? ' (turn limit)' : '') +
      '.'
    this.get('#recipeSummary').textContent =
      roundName(+this.rounds.value) +
      ' · ' +
      +this.rounds.value * 4 +
      ' attempts · ' +
      speed(policy.speed)
  }

  plan() {
    if (this.job) return
    const challenge = this.saved && !sameHazards(this.reference().hazards, this.editor.list)
    const plan = trainingPlan(+this.rounds.value, +this.size.value, !!challenge)
    this.get('#routeSizeHelp').textContent = plan.help
    this.get('#trainingChoice').textContent = {
      1: 'One round tries four settings. Use it to check a new path.',
      3: 'Start here. The best two attempts guide the next round.',
      5: 'Try eight more attempts than the standard search. More practice can still make a delivery worse.'
    }[this.rounds.value]
    if (!this.report || this.root.dataset.view === 'setup')
      this.get('#whRunPlan').textContent = plan.plan
  }

  // Move the same map, controls and playback clock out of the draft. A
  // queued dialog close must never abort a run that now owns the main view.
  mount() {
    if (this.mounted || !this.activate) return
    this.mounted = true
    this.dialog.removeEventListener('close', this.dispose)
    this.activate({
      root: this.root,
      dispose: this.dispose,
      pause: this.replay.stop,
      investigate: () => {
        if (this.job) return
        if (!this.report && this.committed) {
          this.draft = {
            route: this.route,
            saved: this.saved,
            practice: this.practice,
            message: this.status.textContent,
            resume: this.editor.checkpoint(),
            settings: [this.rounds.value, this.cruise.value, this.gain.value, this.size.value]
          }
          this.restoreSnapshot(this.committed)
        }
        if (!this.report) return
        this.replay.stop()
        this.pane('mission')
        this.get('#pathRelease').focus()
      }
    })
    if (this.dialog.open) this.dialog.close()
  }

  challengePolicy() {
    if (this.practice) return this.practice.policy
    return pathDecision(this.saved).promote ? this.saved.policy : this.saved.initial
  }

  // Keep the replay mounted across views. Changing the lens must never
  // restart a simulation, change the controller or discard a test result.
  pane(name) {
    if (this.root.hasAttribute('data-wide-plot') && this.root.dataset.view !== name)
      this.get('#scopeExpand').click()
    const editing = this.root.dataset.view === 'setup'
    if (name === 'setup' && this.report && !editing) {
      this.committed = this.snapshot()
      if (this.draft) {
        this.route = this.draft.route
        this.saved = this.draft.saved
        this.practice = this.draft.practice
        this.map.setRoute(this.route)
        this.draft.resume()
        ;[this.rounds.value, this.cruise.value, this.gain.value, this.size.value] =
          this.draft.settings
        this.recipe()
        this.reset(this.draft.message)
        this.draft = null
        this.editButton.textContent = 'Edit path'
        return
      }
    }
    this.editButton.textContent = this.draft ? 'Resume edits' : 'Edit path'
    if (this.root.dataset.view !== name) this.get('.whRail').scrollTop = 0
    this.root.dataset.view = name
    this.get('#routeEvidence').hidden = name !== 'mission'
    this.get('#routeLinks').hidden = name === 'setup'
    this.get('#routeDesign').hidden = name !== 'design'
    this.get('#routePolicy').hidden = name !== 'epochs'
    this.get('#routeTune').hidden = this.recorded || !!this.draft || !this.report?.epochs.length
    this.get('#whMethod').hidden = !this.report?.epochs.length
    this.nextStep.hidden = this.recorded || !!this.draft || name === 'setup'
    for (const button of this.panes)
      button.setAttribute('aria-pressed', String(button.dataset.pane === name))
    this.get('#routeQuestion').textContent =
      name === 'sensors'
        ? 'Which signals reached the motors?'
        : (this.viewBar.querySelector('[aria-pressed="true"] small')?.textContent ?? '')
    const edit = name === 'setup'
    fleetNavigation(this.get, edit)
    this.fleet.hidden = edit || !this.canWiden
    this.discard.hidden = !edit || !this.committed
    this.map.setLocked(!edit)
    if (edit) {
      this.plan()
      this.replay.stop()
      this.replay.detach()
      this.editor.draw()
    } else if (editing) {
      // A draft can request more starts than the replay actually contains.
      this.get('#whRunPlan').textContent = runPlan(this.report)
      this.replay.resume()
    }
    if (name === 'sensors') this.get('.pathSensors details').open = true
    if (name === 'tests' && this.get('#warehouseEpochs [aria-pressed="true"]')) {
      const active = this.showTests.querySelectorAll('#warehousePairs button')[this.lastPair]
      if (active) active.click()
    }
  }

  reset(message) {
    if (this.root.hasAttribute('data-wide-plot')) this.get('#scopeExpand').click()
    fleetNavigation(this.get, true)
    delete this.root.dataset.view
    this.discard.hidden = !this.committed
    this.get('#routeDesign').hidden =
      this.get('#routePolicy').hidden =
      this.get('#routeLinks').hidden =
      this.get('#routeEvidence').hidden =
      this.nextStep.hidden =
        true
    this.fleet.hidden = this.viewBar.hidden = this.showTests.hidden = true
    this.get('#whMethod').open = false
    this.map.setLocked(false)
    this.report = null
    this.download.hidden = true
    this.actions()
    this.replay.stop()
    this.replay.detach()
    this.map.show([], 0, 0)
    this.get('#warehousePlayback').hidden =
      this.get('#warehouseScore').hidden =
      this.get('#warehouseTraining').hidden =
        true

    // Editing a turn or changing force can also reset the draft. Until a
    // trigger is chosen, keep the reason training is blocked beside the action.
    this.status.textContent = this.editor.placementHint || message
  }

  actions() {
    this.editor.draw()
    this.plan()
    const challenge = this.saved && !sameHazards(this.reference().hazards, this.editor.list)
    this.get('#hazardTitle').textContent = this.practice
      ? 'Practice · Trained settings'
      : this.saved
        ? 'Challenge the controller'
        : 'Add hazards'
    this.get('#warehouseIntro').hidden = !!(this.saved || this.report || this.editor.list.length)
    const tested = !!this.report?.trainedOn
    this.get('#fleetRecipe').hidden = tested
    this.get('#fleetRecipe summary').firstChild.textContent = challenge
      ? 'New training only '
      : 'Training settings '
    this.restore.hidden = !this.saved || this.report === this.saved
    this.retest.hidden = !challenge || tested
    if (this.saved)
      this.retest.textContent =
        (this.practice ? 'Test trained settings · ' : 'Test saved policy · ') +
        settings(this.challengePolicy())
    for (const button of [this.train, this.retest]) {
      button.disabled = this.editor.placing
      if (this.editor.placing) button.setAttribute('aria-describedby', this.status.id)
      else button.removeAttribute('aria-describedby')
    }
    this.train.classList.toggle('whPrimary', this.retest.hidden)
    this.retest.classList.toggle('whPrimary', !this.retest.hidden)
    this.train.textContent = tested
      ? 'Retrain for ' + hazardNames(this.editor.list).toLowerCase()
      : this.saved
        ? challenge
          ? 'Train from scratch'
          : 'Run new training →'
        : 'Train controller →'
  }

  select(button, rows, index, label, animate = true, labels) {
    this.get('#scopePair').hidden = rows.length !== 2
    const keys = this.get('.whKey').children
    keys[2].textContent = label
    keys[3].textContent = labels ? labels[1 - index] : 'Other attempts'
    this.get(':is(#warehouseEpochs, #warehousePairs) button[aria-pressed="true"]')?.setAttribute(
      'aria-pressed',
      'false'
    )
    button.setAttribute('aria-pressed', 'true')
    const attempts = this.get('#warehouseEpochs').querySelectorAll('button')
    this.root
      .querySelectorAll('[data-winner]')
      .forEach((b) =>
        b.setAttribute('aria-pressed', String(attempts[+b.dataset.winner] === button))
      )
    this.replay.show(rows, index, label, animate, labels)
  }

  epochs(list) {
    this.get('#warehouseTraining').hidden = !list.length
    this.get('#attemptHistory summary').textContent =
      'Search plot & all ' + list.length * 4 + ' attempts'
    this.get('#pathSearch').innerHTML = list.length
      ? trainingPlot(list) + '<span>Enlarge search plot ↗</span>'
      : ''
    this.get('#pathSearch').disabled = !!this.job && !this.report
    inspectSearch(this.root, list)
    if (list.length) {
      this.get('#epochTitle').textContent =
        list.length + (list.length === 1 ? ' epoch' : ' epochs') + ' · 4 attempts each'
      const latest = list.at(-1)
      const best = latest.trials.find((t) => t.reward === latest.reward)
      this.get('#pathLearning').textContent =
        'Round ' +
        latest.epoch +
        ' winner · ' +
        settings(best.policy) +
        ' · ' +
        best.outcome +
        ' in ' +
        seconds(best.tick)
    }
    this.get('#warehouseEpochs').innerHTML = list
      .map(({ epoch, trials, reward, policy }) => {
        const winner = trials.findIndex((t) => t.reward === reward)
        return `<div><span>Epoch ${epoch}<br><b>${trials.filter(docked).length}/4 docked</b></span>
          <span class="whWinner">Best · ${settings(policy)}</span>
          ${trials
            .map((t, i) => {
              const result = docked(t) ? (t.tick / HZ).toFixed(2) + 's' : outcomes[t.outcome]
              const score = t.reward.toFixed(1)
              return `<button aria-pressed="false" aria-label="${result} ${score} · Epoch ${epoch}, trial ${i + 1}, ${t.outcome}, ${t.reward.toFixed(2)} points${i === winner ? ', best score' : ''}" data-best="${i === winner}" data-docked="${docked(t)}">${result} <span>${score}</span></button>`
            })
            .join('')}</div>`
      })
      .join('')
    for (const [i, row] of [...this.get('#warehouseEpochs').children].entries()) {
      const { epoch, trials } = list[i]
      row.querySelectorAll('button').forEach((button, j) => {
        button.onclick = () => {
          const ring = this.get('#pathSearch [data-chosen]')
          ring.setAttribute(
            'transform',
            this.get('#pathSearch [data-candidate="' + epoch + '-' + (j + 1) + '"]').getAttribute(
              'transform'
            )
          )
          ring.setAttribute('visibility', 'visible')
          this.get('#pathLearning').textContent = roundReading(list[i], j)
          this.select(button, trials, j, 'Epoch ' + epoch + ' · Trial ' + (j + 1))
        }
      })
    }
  }

  review(result, source, assumedResetSeconds) {
    this.mount()
    this.size.value = String(result.after.length)
    this.recipe()
    this.report = result
    if (!this.job) this.running?.(false, true)
    this.download.hidden = !this.save
    this.actions()
    const labels = pairLabels(result)
    const decision = pathDecision(result)
    const { after } = result
    const nextSize = fleetSizes.find((n) => n > after.length)
    // From the result, only the number of matched tests changes. The
    // published walk study has its own explicit, independent entry point.
    const widen = !this.recorded && nextSize && !this.draft
    // Only offer a wider schedule when we can actually run one. The
    // delivery table is already available in Mission control in every mode.
    this.canWiden = widen
    this.fleet.onclick = widen ? () => this.launch(false, nextSize) : null
    this.fleet.querySelector('span').textContent = widen
      ? 'Test more starts · ' + after.length + ' → ' + nextSize + ' total'
      : ''

    const summary = showResult(this.get, result, decision, labels, {
      source,
      recorded: this.recorded,
      widen
    })
    this.bindTraining(result, decision)
    this.epochs(result.epochs)
    this.bindPractice(result, decision)
    const buttons = this.bindTests(result, labels, decision, widen, summary)
    // Carry the operator's assumption (including zero) through widening
    // and restoration before snapshotting or exporting the new result.
    const recovery = this.get('#routeRecovery')
    if (assumedResetSeconds != null) {
      recovery.value = String(assumedResetSeconds)
      recovery.oninput?.()
    }
    this.pane('tests')
    buttons[2 * decision.focus + 1].click()
    this.committed = this.snapshot()
    this.dialog.scrollTop = 0
    this.get('#warehouseResult').focus({ preventScroll: true })
    if (this.mounted) window.scrollTo?.(0, 0)
  }

  openPractice() {
    this.replay.stop()
    this.pane('epochs')
    const heading = this.get('#routePractice .whContrast h4') ?? this.get('#routeLearning h4')
    heading.tabIndex = -1
    heading.focus()
  }

  bindPractice(result, decision) {
    showLearningLink(this.get, result, decision, () => this.openPractice())
    const prior = this.priorTraining
    showPractice(this.get, result, decision, {
      recorded: this.recorded,
      draft: this.draft,
      onMore: (rounds) => this.launch(false, undefined, rounds),
      onUndo:
        result.budget && prior
          ? () => {
              this.restoreSnapshot(prior)
              this.openPractice()
            }
          : null
    })
  }

  bindTraining(result, decision) {
    const { after, verified } = result
    this.nextStep.textContent =
      result.trainedOn && (verified || result.program)
        ? this.train.textContent + ' →'
        : !verified || (!after.some(docked) && !decision.regression)
          ? 'Adjust the path or hazard →'
          : decision.practice
            ? 'Challenge trained settings →'
            : decision.promote
              ? 'Challenge the trained controller →'
              : result.startingFault
                ? 'Challenge the saved controller →'
                : 'Challenge the starting controller →'
    this.nextStep.onclick = () => {
      if (result.trainedOn && (verified || result.program)) return this.launch(false)
      this.pane('setup')
      if (decision.practice) {
        this.practice = result
        this.actions()
        this.status.textContent =
          'Add a hazard to test the trained settings. The default stays unchanged.'
      }
      this.get('#warehouseMap svg').focus({ preventScroll: true })
      this.dialog.scrollTop = 0
    }
    this.showTests.hidden = this.viewBar.hidden = false
    // Copy only the two tunable parameters. Start a new search with the
    // same route and hazards, keeping the previous report until submission.
    this.get('#routeTune').onclick = () => {
      if (this.recorded || this.draft || !result.epochs.length) return
      const selected = this.replay.selected.policy
      this.pane('setup')
      this.cruise.value = String(+(selected.speed * 100).toFixed(1))
      this.gain.value = String(selected.gain)
      this.rounds.value = String(result.epochs.length)
      this.recipe()
      this.get('#fleetRecipe').open = true
      this.cruise.focus()
    }
  }

  bindTests(result, labels, decision, widen, summary) {
    const { before, after } = result
    const { buttons, picker } = renderPairs(this.get, result, labels)
    this.get('#routeDecisive').onclick = () => inspect(2 * decision.focus + 1)
    const overview = this.get('#routeOverview')
    overview.textContent = 'Route fleet · Compare paths'
    overview.onclick = () => {
      if (this.job || this.report !== result) return
      this.replay.stop()
      showFleet(overview, result, {
        labels,
        selected: this.lastPair,
        inspect,
        ...summary,
        decision,
        widen: widen ? this.fleet : null,
        download: this.save ? this.download : null
      })
    }
    const inspect = (n) => {
      this.pane('tests')
      buttons[n].click()
      // A jump is an inspection, even when autoplay is allowed.
      this.get('#warehouseSelected').click()
      this.get('#warehouseScrub').focus()
    }
    buttons.forEach((button, n) => {
      const i = Math.floor(n / 2)
      button.onclick = () => {
        this.lastPair = n
        picker.value = String(n)
        this.select(
          button,
          [before[i], after[i]],
          n % 2,
          'Test ' + (i + 1) + ' · ' + labels[n % 2],
          true,
          labels
        )
      }
    })
    designSpace(this.get('#routeDesign'), result, labels, (pair, side) => {
      buttons[2 * pair + side].click()
      this.pane('mission')
      this.get('#pathRelease').focus()
    })

    return buttons
  }

  snapshot() {
    if (!this.report || !this.root.dataset.view || this.root.dataset.view === 'setup')
      return this.committed
    const chosen = this.get('#warehouseEpochs [aria-pressed="true"]')
    const epoch = chosen
      ? [...this.get('#warehouseEpochs').querySelectorAll('button')].indexOf(chosen)
      : null
    return {
      saved: this.saved,
      priorTraining: this.priorTraining,
      practice: this.practice,
      report: this.report,
      source: this.report === example ? 'Recorded' : 'Live',
      assumedResetSeconds: +this.get('#routeRecovery').value,
      pair: this.lastPair,
      epoch,
      tick: +this.get('#warehouseScrub').value,
      mode: this.replay.mode,
      signal: this.get('#routeSignal').value,
      expanded: this.root.hasAttribute('data-wide-plot'),
      joint: this.get('.psSelect select').value,
      pane: this.root.dataset.view
    }
  }

  lock(busy) {
    this.running?.(busy, !!(this.report || this.committed))
    this.discard.hidden =
      busy || !this.committed || (!!this.report && this.root.dataset.view !== 'setup')
    this.root.toggleAttribute('data-running', busy)
    this.map.setLocked(busy || (!!this.report && this.root.dataset.view !== 'setup'))
    for (const control of [
      this.restore,
      this.get('#routeReference'),
      this.size,
      this.rounds,
      this.cruise,
      this.gain,
      this.get('#routeDefaults'),
      this.load,
      this.train,
      this.retest,
      ...this.root.querySelectorAll(
        '#pathPlace button, #hazardFields input,#hazardFields select,[data-hazard]'
      )
    ])
      control.disabled = busy
    this.cancel.hidden = this.progress.hidden = !busy
    this.cancel.disabled = false
    if (!busy) {
      this.actions()
      this.map.setLocked(!!this.report && this.root.dataset.view !== 'setup')
    }
  }

  beginRun({
    testOnly,
    widerSize,
    pairCount,
    epochCount,
    previous,
    adapt,
    signal,
    moreRounds,
    log
  }) {
    this.mount()
    this.get('#whRunPlan').textContent = widerSize
      ? 'Fixed settings · Test ' + pairCount + ' starts'
      : testOnly
        ? 'Fixed controller · Challenge on ' + pairCount + ' starts'
        : 'Train · ' +
          roundName(epochCount) +
          ' · ' +
          epochCount * 4 +
          ' attempts   /   Test · ' +
          pairCount +
          ' starts'
    this.reset('Preparing simulation…')
    const listeners = trainingProgress(this.get, this.replay, {
      signal,
      pairCount,
      roundCount: testOnly || widerSize ? 0 : epochCount,
      trainedOn: testOnly || (widerSize ? previous.trainedOn : undefined),
      startingFault: adapt || ((widerSize || moreRounds) && previous.startingFault)
    })
    this.get('#scopePair').hidden = true
    this.lock(true)
    this.cancel.focus({ preventScroll: true })
    if (this.mounted) window.scrollTo?.(0, 0)
    this.progress.removeAttribute('value')
    const run = (request) => log.measure('warehouse.trial', () => this.run(request, log))
    return { run, signal, pairCount, ...listeners }
  }

  finishRun(result, { widerSize, previous, adapt, moreRounds }) {
    // The schedule is replayed from reset. Verify the shorter search before
    // replacing any state. Keep only one undo checkpoint, without chaining runs.
    if (moreRounds) {
      result.budget = trainingContrast(previous, result)
      if (previous.startingFault) result.startingFault = previous.startingFault
      this.rounds.value = String(moreRounds)
    }
    this.priorTraining = moreRounds ? { ...this.committed, priorTraining: undefined } : null
    if (widerSize)
      result.fleet.recordedTraining = previous === example || !!previous.fleet?.recordedTraining
    if (adapt) result.startingFault = previous.trainedOn
    // A retrain is compared to the prior saved walk. Retain its
    // reference condition too, so the next transfer changes one thing.
    if (!result.trainedOn && (!result.startingFault || pathDecision(result).promote)) {
      this.saved = result
      this.practice = null
    }
    this.review(
      result,
      'Live',
      widerSize || moreRounds ? this.committed.assumedResetSeconds : undefined
    )
    if (moreRounds) this.openPractice()
    this.status.textContent = !result.verified
      ? 'Inspect the runs before drawing a conclusion.'
      : result.trainedOn
        ? 'Now retrain with the disturbance held fixed.'
        : adapt
          ? 'Starting policy trained on ' +
            hazardNames(previous.trainedHazards) +
            '. Trained again on ' +
            hazardNames(result.hazards) +
            '.'
          : 'Change the disturbance to test this policy or train again.'
  }

  failedRun(e, { previous, signal, widerSize, moreRounds }) {
    const previousSource = previous === example ? 'Recorded' : 'Live'
    if (!this.root.isConnected || (!this.mounted && !this.dialog.open)) return
    this.reset(signal.aborted ? 'Stopped. No new result.' : 'Run failed. ' + e.message)
    if (moreRounds && this.committed) {
      this.restoreSnapshot(this.committed)
      this.get('#whRunPlan').textContent =
        (signal.aborted ? 'Training stopped.' : 'Training failed. ' + e.message) +
        ' Kept ' +
        roundName(previous.epochs.length) +
        '.'
      this.get('#moreTraining')?.focus()
    } else if (widerSize && this.committed) {
      this.restoreSnapshot(this.committed)
      this.get('#whRunPlan').textContent =
        (signal.aborted ? 'Route test stopped.' : 'Route test failed. ' + e.message) +
        ' Kept ' +
        previous.after.length +
        ' pairs.'
      this.fleet.focus()
    } else if (previous) {
      this.review(previous, previousSource)
      this.pane('setup')
    }
  }

  unlock() {
    this.get('#trainingBoard').hidden = true
    this.job = null
    if ((this.mounted || this.dialog.open) && this.root.isConnected) {
      this.lock(false)
      if (!this.report) {
        this.plan()
        this.train.focus()
      }
    }
  }

  async launch(testOnly, widerSize, moreRounds) {
    if (
      this.job ||
      this.recorded ||
      this.editor.placing ||
      (testOnly && (!this.saved || sameHazards(this.editor.list, this.reference().hazards)))
    )
      return
    const previous = this.report
    const pairCount = moreRounds ? previous.after.length : (widerSize ?? +this.size.value)
    if (this.report) this.committed = this.snapshot()
    const adapt = !widerSize && !testOnly && previous?.epochs.length === 0
    this.job = new AbortController()
    const { signal } = this.job
    const epochCount = moreRounds ?? (adapt ? this.reference().epochs.length : +this.rounds.value)
    // Logs travel with the result that produced them. Undo, cancellation and
    // a second experiment must never add spans to an earlier export.
    const log = investigationLog()
    const plan = {
      testOnly,
      widerSize,
      pairCount,
      epochCount,
      previous,
      adapt,
      signal,
      moreRounds,
      log
    }
    try {
      const options = this.beginRun(plan)
      const result = widerSize
        ? await testRouteFleet(previous, options)
        : await trainFleet({
            ...options,
            route: moreRounds ? previous.route : this.route,
            hazards: moreRounds ? previous.hazards : this.editor.list,
            detailed: true,
            trainedHazards: testOnly ? this.reference().hazards : undefined,
            policy: testOnly ? this.challengePolicy() : undefined,
            epochCount,
            initial: moreRounds ? previous.initial : adapt ? previous.policy : this.initialPolicy()
          })
      signal.throwIfAborted()
      result.log = log.report()
      this.finishRun(result, plan)
    } catch (e) {
      this.failedRun(e, plan)
    } finally {
      this.unlock()
    }
  }

  dispose() {
    this.dialog.removeEventListener('close', this.dispose)
    const state = this.snapshot()
    if (state) this.remember?.(state)
    this.job?.abort()
    this.replay.stop()
    this.replay.detach()
    this.map.destroy()
    this.root.remove()
  }

  restoreSnapshot(resume) {
    this.saved = resume.saved
    this.priorTraining = resume.priorTraining
    this.practice = resume.practice
    this.rounds.value = String(resume.report.epochs.length || this.reference().epochs.length)
    this.cruise.value = String(this.saved.initial.speed * 100)
    this.gain.value = String(this.saved.initial.gain)
    this.recipe()
    this.route = resume.report.route
    this.editor.load(resume.report.hazards)
    this.map.setRoute(this.route)
    this.review(resume.report, resume.source, resume.assumedResetSeconds)
    if (resume.pair !== this.lastPair)
      this.get('#warehousePairs').querySelectorAll('button')[resume.pair].click()
    if (resume.epoch != null) {
      this.pane('epochs')
      this.get('#warehouseEpochs').querySelectorAll('button')[resume.epoch].click()
    }
    const cursor = this.get('#warehouseScrub')
    if (resume.tick != null) {
      cursor.value = resume.tick
      cursor.oninput()
    }
    if (resume.mode) this.replay.camera(resume.mode)
    if (resume.joint != null) {
      const motor = this.get('.psSelect select')
      motor.value = resume.joint
      motor.onchange()
    }
    this.pane(resume.investigate ? 'mission' : (resume.pane ?? 'tests'))
    this.replay.restoreGraph({ ...resume, expanded: resume.expanded && !resume.investigate })
    this.committed = this.snapshot()
  }
}
