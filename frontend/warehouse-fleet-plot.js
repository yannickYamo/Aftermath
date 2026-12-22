// Use the editor's metre-to-pixel transform and zone geometry. The dashed
// route is the plan. Every solid line stops at its own last recorded sample.
import { floorPlan, project } from './warehouse-map.js'
import { docked } from './warehouse-pairs.js'
import { seconds } from './warehouse-format.js'

function track({ frames }, index) {
  const points = frames.map(({ x, y }) => project([x, y]))
  const [x, y] = points.at(-1)
  return `<g data-trace="${index}"><polyline points="${points.join(' ')}" fill="none" stroke="currentColor"/>
   <circle cx="${x}" cy="${y}" r="7" stroke="var(--instrument)" fill="currentColor"/></g>`
}

export function routePlot(route, trials, side, label) {
  const total = trials.filter(docked).length
  return `<section class="rf-plot" data-side="${side}">
   <div class="rf-score"><strong>${label}</strong>
    <span><i style="width:${(100 * total) / trials.length}%"></i></span>
    <b>${total} of ${trials.length} docked</b></div>
   <div class="rf-config"></div>
   <svg viewBox="-10 -10 620 380" role="img" aria-label="${label} · paths of ${trials.length} trials">
     ${floorPlan('rf' + side)}
     <polyline points="${route.map(project).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-dasharray="8 7"/>
     ${trials.map(track).join('')}
   </svg>
   <button type="button" data-inspect="${side}"></button>
 </section>`
}

export function highlight(plot, i, label, trial) {
  const selected = plot.querySelector('[data-trace="' + i + '"]')
  plot.querySelector('[data-active]')?.removeAttribute('data-active')
  selected.setAttribute('data-active', '')
  selected.parentNode.append(selected)
  const button = plot.querySelector('button')
  button.textContent =
    'Inspect ' + label + ' · ' + trial.outcome + ' at ' + seconds(trial.tick) + ' ↗'
  button.setAttribute('aria-label', button.textContent + ' · Test ' + (i + 1))
}

function mark(a, b, labels) {
  if (docked(a) && docked(b)) return ['Both docked', 'both']
  if (docked(a)) return [labels[0] + ' only', 'lost']
  if (docked(b)) return [labels[1] + ' only', 'gain']
  return ['Both failed', 'neither']
}

export function testStrip({ before, after }, labels, unsafe, comparable) {
  return after
    .map((b, i) => {
      const a = before[i]
      const [word, kind] = comparable ? mark(a, b, labels) : ['View', 'raw']
      const warning = comparable && unsafe.includes(i)
      return `<button type="button" data-test="${i}" data-kind="${kind}" aria-pressed="false"
    aria-label="Test ${i + 1} · ${labels[0]} ${a.outcome}, ${labels[1]} ${b.outcome}${warning ? ' · new safety failure' : ''}">
    ${String(i + 1).padStart(2, '0')}<small>${word}${warning ? ' !' : ''}</small></button>`
    })
    .join('')
}
