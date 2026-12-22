import { HZ } from './contract.js'
import { distance, names, seconds } from './evidence.js'
import { identify, exportSupervisor } from './policy-lab-model.js'
import { policySplit, walkPair } from './policy-lab-walk.js'
import { schedule } from './policy-lab-schedule.js'
import {
  pairOptions,
  sampleEvery,
  summarizePair,
  summarizeRun,
  validateRun
} from './policy-lab-benchmark.js'

const roles = ['base', 'candidate']
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Reuse the scoring code from the original experiment. The compact fleet
// samples describe a path, never a pose. Only full verified records can draw.
export async function verifyCinemaPair(row, model, records) {
  const { at, scenario } = row
  if (!same(await identify(exportSupervisor(model.gains)), model))
    throw Error('Unrecognized speed rule')
  // testWalk has already verified the original and repeat recordings
  // before projecting platform motion into world coordinates. Use those
  // exact frames, including the longer horizon of the personal walk.
  if (row.suite === 'aftermath-current-walk-v1') {
    if (!same(row.model, model) || row.hz !== HZ) throw Error('Different personal walk')
    for (const role of roles) {
      const run = records[role]
      if (
        run !== walkPair(row)?.[role] ||
        run.scenario !== scenario ||
        run.rows.length !== row.end + 1 ||
        !same(summarizeRun(run, row[role].repeat), row[role])
      )
        throw Error('Wrong recording for personal walk')
    }
    const split = policySplit(records.base, records.candidate)
    if (!Object.keys(split).every((key) => split[key] === row[key]))
      throw Error('Inconsistent speed rule effect')
    return records
  }
  if (!schedule.some((entry) => entry.at === at && entry.scenario === scenario))
    throw Error('Unknown development mission')
  const summaries = {}
  for (const role of roles) {
    const run = records[role]
    await validateRun(run, scenario, pairOptions(model, role, scenario, at))
    summaries[role] = summarizeRun(run, row[role].repeat)
  }
  const result = summarizePair(
    scenario,
    records.base,
    records.candidate,
    summaries.base,
    summaries.candidate
  )
  if (!Object.keys(result).every((key) => same(result[key], row[key])))
    throw Error('Replay differs from fleet evidence')
  return records
}

// Each original run already has a matching repeat in the fleet report.
// Recompute one full trace per controller and require both original hashes.
export async function physicalPair(row, model, simulate, active = () => true) {
  const records = {}
  for (const role of roles) {
    if (!active()) throw Error('Replay cancelled')
    const options = pairOptions(model, role, row.scenario, row.at)
    records[role] = await simulate(row.scenario, structuredClone(options))
  }
  if (!active()) throw Error('Replay cancelled')
  return verifyCinemaPair(row, model, records)
}

// obs[48] is the longitudinal request sent to VelStand. Actual progress
// comes independently from the world-space trunk position.
function reading(side, run, tick) {
  if (tick < run.rows.length - 1) return distance(run.rows[tick].obs[48]) + '/s'
  if (side.completed) return 'Finished'
  if (side.fall !== null) return 'Fell'
  return side.x < 0.45 ? 'Short of goal' : 'Outside lane'
}

// One clock for the two actors. Seeking always uses a recorded physics
// sample. Neither wall time nor rendering cadence can change the result.
function playPair(host, row, { base, candidate }, cinema, close) {
  const end = base.rows.length - 1
  const at = row.at ?? row.onsetTick ?? 0
  const baseline = row.suite === 'aftermath-current-walk-v1' ? 'Your walk' : 'Current'
  const sameFall = row.base.fall === row.candidate.fall
  const alone = host.classList.contains('ruleCinemaOutside')
  const win = host.ownerDocument.defaultView
  const $ = (s) => host.querySelector(s)
  host.innerHTML = `<div class="policyAxis">Verified replay · ${names[row.scenario]}</div>
    <div class="policyLegend"><span>${baseline} · ghost</span><span>Speed rule · solid</span></div>
    <div class="cinemaView" aria-hidden="true"></div>
    <table class="cinemaReadings">
      <thead><tr><th>Walk</th><th>Requested</th><th>Forward</th></tr></thead>
      <tbody><tr><th>${baseline}</th><td></td><td></td></tr>
      <tr><th>Speed rule</th><td></td><td></td></tr></tbody>
    </table>
    <div class="cinemaClock"><button id="ruleCinemaPlay">Play</button>
      <input id="ruleCinemaTime" type="range" min="0" max="${end}" step="1" aria-label="3D replay time">
      <span class="cinemaNow"></span></div>
    <div class="cinemaCues">
      <button id="ruleCinemaEvent">${names[row.scenario]} · ${seconds(at)}</button>
      ${row.base.fall !== null ? `<button id="ruleCinemaFall">${sameFall ? 'Both' : baseline} fell · ${seconds(row.base.fall)}</button>` : ''}
      ${!sameFall && row.candidate.fall !== null ? `<button id="ruleCinemaRuleFall">Rule fell · ${seconds(row.candidate.fall)}</button>` : ''}
      <button id="ruleCinemaEnd">Finish</button><button id="ruleCinemaClose">${alone ? 'Close' : 'Top view'}</button>
    </div>`
  host.dataset.open = ''
  const view = $('.cinemaView')
  const play = $('#ruleCinemaPlay')
  const slider = $('#ruleCinemaTime')
  const time = $('.cinemaNow')
  const column = $('.cinemaReadings thead th:nth-child(2)')
  const cells = host.querySelectorAll('.cinemaReadings td')
  const context = { original: base, alternative: candidate, first: row.firstMotion ?? end + 1 }
  let tick = 0,
    frame = null
  const lost = () => close(tick, '3D view interrupted. The recorded paths are still available.')
  function stop() {
    if (frame !== null) win.cancelAnimationFrame(frame)
    frame = null
    play.textContent = tick === end ? 'Replay' : 'Play'
  }
  function dispose() {
    stop()
    view.removeEventListener('webglcontextlost', lost, true)
    draw.dispose()
  }
  function seek(next) {
    tick = next
    slider.value = String(tick)
    time.textContent = seconds(tick)
    column.textContent = tick === end ? 'Result' : 'Requested'
    cells[0].textContent = reading(row.base, base, tick)
    cells[1].textContent = distance(base.rows[tick].qpos[0] - base.rows[0].qpos[0])
    cells[2].textContent = reading(row.candidate, candidate, tick)
    cells[3].textContent = distance(candidate.rows[tick].qpos[0] - candidate.rows[0].qpos[0])
    slider.setAttribute(
      'aria-valuetext',
      `${seconds(tick)} · ${column.textContent} · ${baseline} ${cells[0].textContent}, ${cells[1].textContent} forward · Speed rule ${cells[2].textContent}, ${cells[3].textContent} forward`
    )
    draw(base.rows[tick], candidate.rows[tick], context)
  }
  function jump(next) {
    try {
      seek(next)
      stop()
    } catch {
      lost()
    }
  }
  function start() {
    const first = tick === end ? 0 : tick
    let began
    function step(now) {
      began ??= now
      const next = Math.min(end, first + Math.floor(((now - began) * HZ) / 1000))
      try {
        if (tick !== next) seek(next)
      } catch {
        return lost()
      }
      if (tick === end) stop()
      else frame = win.requestAnimationFrame(step)
    }
    play.textContent = 'Pause'
    frame = win.requestAnimationFrame(step)
  }
  slider.oninput = () => jump(Number(slider.value))
  play.onclick = () => (frame === null ? start() : stop())
  $('#ruleCinemaEvent').onclick = () => jump(at)
  if (row.base.fall !== null) $('#ruleCinemaFall').onclick = () => jump(row.base.fall)
  if (!sameFall && row.candidate.fall !== null)
    $('#ruleCinemaRuleFall').onclick = () => jump(row.candidate.fall)
  $('#ruleCinemaEnd').onclick = () => jump(end)
  $('#ruleCinemaClose').onclick = () => close(tick)
  // Acquire the canvas after the controls exist so every later failure
  // follows the same release path, including a failed first paint.
  const draw = cinema(view)
  try {
    view.addEventListener('webglcontextlost', lost, true)
    seek(Math.max(0, at - HZ / 2))
    if (!win.matchMedia('(prefers-reduced-motion: reduce)').matches) start()
    play.focus({ preventScroll: true })
    host.scrollIntoView({ block: 'nearest' })
  } catch (error) {
    dispose()
    throw error
  }
  return dispose
}

export function mountCinema(
  host,
  {
    row,
    model,
    simulate,
    measure = (_, fn) => fn(),
    replay,
    cinema,
    watchLabel = 'Watch both walks in 3D →'
  }
) {
  host.classList.add('ruleCinema')
  if (!cinema || !(replay || simulate)) {
    host.textContent = cinema
      ? 'Open the live lab to replay this mission in 3D.'
      : '3D unavailable in this browser.'
    return Object.assign(() => {}, { open: async () => {} })
  }
  const dialog = host.closest('dialog')
  let disposed = false,
    release = null,
    pair
  const active = () => !disposed && host.isConnected && (!dialog || dialog.open)
  function menu(tick, message = '') {
    release?.()
    release = null
    delete host.dataset.open
    host.innerHTML = '<button id="watchRule3d"></button><span role="status"></span>'
    const watch = host.querySelector('button')
    watch.textContent = watchLabel
    const status = host.querySelector('span')
    status.textContent = message
    if (tick !== undefined) {
      const top = host.closest('#policyChart')?.querySelector('input')
      if (top) {
        top.value = String(Math.round(tick / sampleEvery))
        top.oninput?.()
      }
      watch.focus({ preventScroll: true })
    }
    watch.onclick = async () => {
      if (!active() || watch.disabled) return
      watch.disabled = true
      status.textContent = replay
        ? 'Checking both recordings…'
        : 'Rebuilding and checking both walks…'
      try {
        const records =
          pair ??
          (await measure('policy.cinema', async () =>
            replay
              ? verifyCinemaPair(row, model, await replay())
              : physicalPair(row, model, simulate, active)
          ))
        if (!active()) return
        pair = records
        release = playPair(host, row, pair, cinema, menu)
      } catch {
        if (active())
          menu(
            tick,
            pair
              ? 'Unable to display 3D. Both paths are still available.'
              : 'Could not verify both walks. Showing the original paths.'
          )
      }
    }
  }
  menu()
  const cleanup = () => {
    disposed = true
    release?.()
    release = null
    pair = null
  }
  cleanup.open = async () => host.querySelector('#watchRule3d')?.onclick()
  return cleanup
}
