import { contrastText, longerSearch, nextExperiment, roundName } from './warehouse-learning.js'

function budgetReading(c, baseline) {
  const line = (label, n) =>
    `<div><span>${roundName(label)}</span><i><b style="width:${(100 * n) / c.count}%"></b></i><strong>${n}/${c.count}</strong></div>`
  return `<section class="whContrast"><h4>Did extra practice help?</h4>
   <p>Deliveries docked on the same ${c.count} test starts</p>
   ${line(c.from, c.prior)}${line(c.to, c.next)}
   <p>Against ${roundName(c.from)} · ${contrastText(c)}</p>
   <p class="whChecks">The route verdict compares ${roundName(c.to)} with the ${baseline} settings.</p></section>`
}

export function showPractice(get, report, decision, { recorded, draft, onMore, onUndo }) {
  const { epochs, budget } = report
  const host = get('#routePractice')
  host.hidden = !epochs.length
  if (host.hidden) {
    host.replaceChildren()
    return
  }
  const rounds = epochs.length
  const more = longerSearch(rounds)
  const count = report.after.length
  const canRun = more && !recorded && !draft
  host.innerHTML = `${budget ? budgetReading(budget, report.startingFault ? 'saved' : 'starting') : ''}
   <p class="whNext">${nextExperiment(report, decision)}</p>
   ${
     canRun
       ? `<button id="moreTraining">Try ${more} rounds on this route →</button>
   <p class="whChecks">Restart with ${(more - rounds) * 4} extra attempts and retest the same ${count} starts · ${more * 4 + 4 * count} simulations.</p>`
       : ''
   }
   ${onUndo && !draft ? '<button id="undoTraining">Return to the ' + budget.from + '-round result</button>' : ''}`
  if (canRun) get('#moreTraining').onclick = () => onMore(more)
  if (get('#undoTraining')) get('#undoTraining').onclick = onUndo
  get('#routeLearning')
    .querySelectorAll('[data-winner]')
    .forEach((button) => {
      button.onclick = () => {
        const index = +button.dataset.winner
        get('#warehouseEpochs').querySelectorAll('button')[index].click()
        // In the stacked layout the replay is above the round selector.
        // Only an explicit winner selection should move the viewport.
        if (matchMedia('(max-width: 850px)').matches) {
          const play = get('#warehousePlay')
          play.focus({ preventScroll: true })
          play.scrollIntoView({ block: 'center', behavior: 'instant' })
        }
      }
    })
}

export function showLearningLink(get, report, decision, open) {
  const link = get('#learningLink')
  const { epochs, after } = report
  const name =
    report.trainedOn != null
      ? 'Inspect the hazard test'
      : report.budget
        ? 'Compare training rounds'
        : 'Review training'
  link.textContent = name + ' →'
  link.onclick = open
  get('#learningHint').textContent = report.budget
    ? roundName(report.budget.from) +
      ' → ' +
      roundName(epochs.length) +
      ' · ' +
      report.budget.prior +
      ' → ' +
      report.budget.next +
      ' docks on ' +
      after.length +
      ' starts.'
    : nextExperiment(report, decision)
}
