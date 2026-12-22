import { factoryScope } from './warehouse-scope.js'
import { sensorPanel } from './path-sensors.js'
import { mission } from './warehouse-story.js'
import { HZ } from './contract.js'
import { seconds, speed, settings, finishReason } from './warehouse-format.js'

// The gold route is always the selected trial. Switching between the two
// policies in a pair also switches the command readout to the same trial.
export function player(root, map, cinema, context) {
  return new RoutePlayer(root, map, cinema, context)
}

class RoutePlayer {
  constructor(root, map, cinema, context) {
    Object.assign(this, { root, map, cinema, context })
    this.stop = this.stop.bind(this)

    this.get = (s) => this.root.querySelector(s)
    this.play = this.get('#warehousePlay')
    this.scrub = this.get('#warehouseScrub')
    this.updateSensors = sensorPanel(this.get('#pathSensors'), () => this.context().report?.runtime)
    this.scope = factoryScope(this.root)
    this.jump = this.get('#pathOnset')
    this.motion = matchMedia('(prefers-reduced-motion: reduce)')

    this.stage = this.get('#routeStage')
    this.cameras = [...this.root.querySelectorAll('[data-camera]')]
    this.mode = 'wide'
    this.lastTick = 0
    this.failed = false
    for (const button of this.cameras) button.onclick = () => this.camera(button.dataset.camera)
    this.play.onclick = () => (this.frame == null ? this.start() : this.stop())
    this.scrub.oninput = () => {
      this.stop()
      this.seek(+this.scrub.value)
    }
  }

  resume() {
    this.camera(this.mode)
  }
  restoreGraph(state) {
    this.scope.restore(state)
  }
  get selected() {
    return this.trials?.[this.index]
  }

  detach() {
    this.render?.dispose()
    this.render = null
    this.stage.hidden = true
    this.root.removeAttribute('data-cinema')
  }

  paint(tick) {
    this.lastTick = tick
    if (!this.render) return
    const { route, report } = this.context()
    const paired = report?.verified || this.trials.length !== 2
    this.root.toggleAttribute('data-solo', !report?.verified || this.trials.length !== 2)
    try {
      this.render(null, null, {
        route,
        trials: paired ? this.trials : [this.trials[this.index]],
        index: paired ? this.index : 0,
        tick,
        view: this.mode
      })
    } catch {
      this.failed = true
      this.camera('map')
    }
  }

  camera(view) {
    this.mode = view
    const enabled =
      !!this.cinema &&
      !this.failed &&
      this.trials?.every((t) => t.frames[0].xpos && t.frames[0].xquat)
    const active = enabled && this.mode !== 'map'
    for (const b of this.cameras) {
      b.disabled = !enabled && b.dataset.camera !== 'map'
      b.setAttribute('aria-pressed', String(b.dataset.camera === (active ? this.mode : 'map')))
    }
    this.get('#cameraInfo').textContent = enabled
      ? active
        ? '10 Hz + events · boxes mark zones'
        : 'Top view'
      : '3D unavailable · map replay'
    if (!active) {
      this.detach()
      return
    }
    this.stage.hidden = false
    this.root.setAttribute('data-cinema', '')
    try {
      this.render ??= this.cinema(this.stage)
    } catch {
      this.failed = true
      this.camera('map')
      return
    }
    this.paint(this.lastTick)
  }

  stop() {
    if (this.frame != null) window.cancelAnimationFrame(this.frame)
    this.frame = null
    this.play.textContent = 'Play'
  }

  seek(tick) {
    const trial = this.trials[this.index]
    const point = trial.frames.findLast((p) => p.tick <= tick)
    this.scrub.value = tick
    this.scrub.setAttribute('aria-valuetext', seconds(tick))
    this.map.show(this.trials, this.index, tick)
    this.scope.seek(tick)
    this.updateSensors(point, trial, false, tick)
    this.paint(tick)
    this.get('#warehouseTime').textContent = seconds(tick)
    this.get('#warehouseCommands').textContent =
      tick >= trial.tick
        ? finishReason(trial, this.get('.whPlan').querySelectorAll('circle').length)
        : point.holdTicks != null
          ? 'Stopping · ' + seconds(point.holdTicks) + ' of 0.50 s'
          : 'Request at ' +
            seconds(point.sensors.tick) +
            ' · ' +
            speed(point.speed) +
            ' · ' +
            point.yaw.toFixed(2) +
            ' rad/s'
  }

  start() {
    const end = +this.scrub.max
    const from =
      +this.scrub.value === end || +this.scrub.value === this.trials[this.index].tick
        ? 0
        : +this.scrub.value
    const began = performance.now()
    this.play.textContent = 'Pause'
    const draw = (now) => {
      const tick = Math.min(end, from + Math.max(0, Math.floor(((now - began) * HZ) / 1000)))
      this.seek(tick)
      if (tick === end) this.stop()
      else this.frame = window.requestAnimationFrame(draw)
    }
    draw(began)
  }

  show(rows, selected, name, animate, labels) {
    this.stop()
    this.trials = rows
    this.index = selected
    const trial = rows[this.index]
    const events = (trial.hazards ?? []).filter((h) => h.at != null).sort((a, b) => a.at - b.at)
    this.jump.hidden = !events.length
    this.jump.textContent = events.length > 1 ? 'Next hazard ↗' : 'Jump to hazard'
    this.jump.onclick = () => {
      this.stop()
      this.seek((events.find((h) => h.at > +this.scrub.value) ?? events[0]).at)
    }
    const { route, report } = this.context()
    if (report)
      mission(this.get('#routeEvidence'), trial, route, name, (t) => {
        this.stop()
        this.seek(t)
      })
    this.get('#warehousePlayback').hidden = false
    this.get('#scopeExpand').hidden = !report
    this.get('#warehouseSelected').textContent =
      name + ' · ' + trial.outcome + ' at ' + seconds(trial.tick)
    this.get('#warehouseSettings').textContent =
      settings(trial.policy) + (rows.length === 4 ? ' · ' + trial.reward.toFixed(2) + ' pts' : '')
    this.scrub.max = Math.max(...rows.map((r) => r.tick))
    this.scope.show(
      rows,
      selected,
      labels ?? rows.map((_, i) => (rows.length === 1 ? name : 'Trial ' + (i + 1)))
    )
    this.get('#warehouseSelected').onclick = () => {
      this.stop()
      this.seek(trial.tick)
    }
    // A paired clock can outlast the selected duck. Open on that duck's
    // actual outcome. The range still covers both complete recordings.
    this.seek(trial.tick)
    if (report && this.root.dataset.view !== 'setup') this.camera(this.mode)
    if (animate && !this.motion.matches) this.start()
  }
}
