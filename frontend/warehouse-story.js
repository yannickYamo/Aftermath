import { HZ } from './contract.js'
import { magnitude, shortName } from './warehouse-editor.js'

const seconds = (tick) => (tick / HZ).toFixed(2) + ' s'
const points = (t) => +t.reward.toFixed(1)
const docked = (t) => t.outcome === 'Docked'

// Training scores rank trials within an epoch. Only the matched evaluation
// deliveries supply the route verdict. Keep the two displays separate.
export function trainingPlot(epochs) {
  const x = (p) => 32 + (296 * (p.speed - 0.14)) / 0.18
  const y = (p) => 105 - (84 * (p.gain - 0.4)) / 4.6
  const winner = epochs.map((e) => [x(e.policy), y(e.policy)]).join(' ')
  return `<svg class="whSearch" viewBox="0 0 352 136" role="img" aria-label="Cruise speed versus steering gain. Rings identify the best training scores.">
    <path d="M32 21H328M32 63H328M32 105H328M32 21V105M180 21V105M328 21V105" fill="none" stroke="var(--line)"/>
    <text x="5" y="12">Gain</text><text x="9" y="26">5</text><text x="3" y="108">0.4</text>
    <text x="24" y="126">14</text><text x="120" y="126">Cruise · cm/s</text><text x="318" y="126">32</text>
    <polyline points="${winner}" stroke="var(--gold)" stroke-dasharray="3 3" fill="none"/>
    ${epochs
      .map((e) =>
        e.trials
          .map((t, i) => {
            const won = e.trials.findIndex((a) => a.reward === e.reward) === i
            return `<g data-candidate="${e.epoch}-${i + 1}" transform="translate(${x(t.policy)} ${y(t.policy)})">
        <title>Epoch ${e.epoch} · ${points(t)} points · ${t.outcome}</title>
        <circle r="4" fill="${docked(t) ? 'var(--teal)' : 'var(--alert)'}"/>
        ${won ? '<circle r="8" fill="none" stroke="var(--gold)" stroke-width="2"/>' : ''}
      </g>`
          })
          .join('')
      )
      .join('')}
    <circle data-chosen r="11" visibility="hidden" fill="none" stroke="var(--ink)" stroke-dasharray="2 2"/>
  </svg>`
}

export const searchGuide = `<div class="whSteps" aria-label="One epoch of cross-entropy policy search">
  <div><i>● ● ● ●</i><b>4 settings</b>Same noise</div>
  <div><i>● ●</i><b>Best two</b>Fit speed + gain</div>
  <div><i>● ○ ○ ○</i><b>Next epoch</b>Best + 3 draws</div>
</div>`

export const trainingMethod = `<details id="whMethod"><summary>Cross-entropy search · Scoring formula</summary>
  ${searchGuide}
  <p>Reward guides the search. Paired route tests check whether the new settings help.</p>
  <dl class="whRules">
    <div><dt>Docked</dt><dd>100 − 2 × seconds</dd></div>
    <div><dt>Missed</dt><dd>20 × route progress − 10 × nearest distance to next target (m)</dd></div>
    <div><dt>Fall, exit or red zone</dt><dd>−15 extra</dd></div>
    <div><dt>Finish</dt><dd>Inside 10 cm · zero command for 0.50 s · drift ≤ 2 cm</dd></div>
  </dl>
</details>`

export const routeGuide = `<div id="warehouseIntro">
  <strong id="trainingBudget"></strong>
  <details><summary>How the controller learns this route</summary>
  <div class="whSteps whJourney">
    <div><i>◎ → ①</i><b>Track</b>Two tags · 25 Hz</div>
    <div><i>↗ → ⌖</i><b>Steer</b>Speed + turn</div>
    <div><i>↕ ↕ ↕</i><b>Walk</b>14 motors · 50 Hz</div>
  </div>
  <p>Follow each point within 10 cm. Cross-entropy search tunes speed and steering gain. The gait network stays fixed.</p>
  ${searchGuide}</details>
</div>`

// Evidence always comes from the selected trace, including when a challenge
// is exploratory or only some of the scheduled disturbances were reached.
export function mission(host, trial, route, label, jump) {
  const peak = trial.frames.reduce((a, b) => (a.tilt > b.tilt ? a : b))
  const moments = [...(trial.hazards ?? [])]
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))
    .map((h) => ({
      tick: h.at,
      name: shortName(h.kind),
      value: magnitude(h) + (h.effective ? '' : h.at == null ? ' · missed' : ' · unconfirmed')
    }))
  moments.push({
    tick: peak.tick,
    name: 'Peak sampled lean',
    value: ((peak.tilt * 180) / Math.PI).toFixed(1) + '°'
  })
  moments.push({ tick: trial.tick, name: trial.outcome, value: 'End of run' })
  const time = (t) => (t.tick == null ? '—' : seconds(t.tick))
  const hold = trial.frames.at(-1).holdTicks ?? 0
  const turns = route.length - 2
  host.innerHTML = `<div class="whMission"><b>${label}</b><span>Seed ${trial.seed}</span></div>
    <div class="whRouteChecks" aria-label="Mission requirements">
      <div data-pass="${trial.reached === turns}">Turns<b>${trial.reached} / ${turns}</b></div>
      <div data-pass="${trial.inBay}">In dock<b>${trial.inBay ? 'Yes' : 'No'}</b></div>
      <div data-pass="${docked(trial)}">Stop · 0.50 s<b>${seconds(hold)}</b></div>
    </div>
    <p>Inspect the selected run</p>
    <div class="whMoments">${moments.map((m, i) => `<button data-moment="${i}" ${m.tick == null ? 'disabled' : ''}><b>${m.name}</b><span>${m.value}</span><time>${time(m)} ${m.tick == null ? '' : '↗'}</time></button>`).join('')}</div>
    <p class="whNote">Lean uses replay samples, normally 100 ms apart. Boxes mark exclusion zones for the trunk.</p>`
  host.querySelectorAll('[data-moment]').forEach((b, i) => {
    b.onclick = () => jump(moments[i].tick)
  })
}

// Keep the other rounds in view as context. The four named buttons are
// unambiguous even when the winning policy reappears at the same point.
export function inspectSearch(root, epochs) {
  const get = (s) => root.querySelector(s)
  const zoom = get('#searchZoom')
  const rounds = get('#rounds')
  const plot = get('#zoomPlot')
  const trials = get('#zoomTrials')
  const source = get('#warehouseEpochs')
  function focusRound(i) {
    const epoch = epochs[i]
    for (const [k, b] of [...rounds.children].entries())
      b.setAttribute('aria-pressed', String(i === k))
    for (const dot of plot.querySelectorAll('[data-candidate]')) {
      dot.setAttribute(
        'opacity',
        dot.dataset.candidate.startsWith(epoch.epoch + '-') ? '1' : '0.25'
      )
    }
    trials.replaceChildren()
    epoch.trials.forEach((trial, j) => {
      const btn = document.createElement('button')
      btn.innerHTML = `<b>Trial ${j + 1} · ${trial.outcome}</b><span>${+(100 * trial.policy.speed).toFixed(1)} cm/s · gain ${+trial.policy.gain.toFixed(3)}</span><span>${points(trial)} pts ↗</span>`
      btn.onfocus = btn.onpointerenter = () => {
        const ring = plot.querySelector('[data-chosen]')
        const point = plot.querySelector('[data-candidate="' + epoch.epoch + '-' + (j + 1) + '"]')
        ring.setAttribute('transform', point.getAttribute('transform'))
        ring.setAttribute('visibility', 'visible')
      }
      btn.onclick = () => {
        zoom.hidePopover()
        const target = source.children[i].querySelectorAll('button')[j]
        target.click()
        target.focus({ preventScroll: true })
      }
      trials.append(btn)
    })
    plot.querySelector('[data-chosen]').setAttribute('visibility', 'hidden')
  }
  zoom.onbeforetoggle = (e) => {
    if (e.newState !== 'open' || !epochs.length) return
    plot.innerHTML = trainingPlot(epochs)
    rounds.replaceChildren()
    epochs.forEach((epoch, i) => {
      const button = document.createElement('button')
      button.textContent = 'Epoch ' + epoch.epoch
      button.onclick = () => focusRound(i)
      rounds.append(button)
    })
    const active = [...source.children].findIndex((row) => row.querySelector('[aria-pressed=true]'))
    focusRound(active >= 0 ? active : epochs.length - 1)
  }
}
