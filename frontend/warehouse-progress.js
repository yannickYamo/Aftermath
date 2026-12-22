import { seconds, settings, endpoint, outcomes } from './warehouse-format.js'
import { docked, pairLabels } from './warehouse-pairs.js'

// Reserve every slot before the first completion so results never move the controls.
function trainingBoard(get, roundCount, pairCount, labels) {
  const board = get('#trainingBoard')
  const rounds = get('#trainingRounds')
  const leader = get('#trainingLeader')
  const pairs = get('#trainingPairs')
  const latest = get('#fleetLatest')
  const tally = get('#trainingComparison')
  const docks = [0, 0]
  tally.textContent = 'Test on ' + pairCount + ' matched starts · waiting'
  board.hidden = false
  rounds.innerHTML = Array.from(
    { length: roundCount },
    (_, i) => `<div><span>Round ${i + 1}</span><b>–</b><b>–</b><b>–</b><b>–</b></div>`
  ).join('')
  leader.textContent = roundCount
    ? 'Four attempts per round · Best score in gold'
    : 'Fixed settings · Each delivery runs twice'
  pairs.innerHTML = '<span></span>'.repeat(pairCount)
  latest.textContent = 'Each paired test checks that both runs repeat.'
  return {
    attempt(round, number, trial) {
      const cell = rounds.children[round].children[number]
      cell.textContent = docked(trial) ? seconds(trial.tick) : outcomes[trial.outcome]
      cell.dataset.docked = String(docked(trial))
    },
    winner(epoch, index, policy) {
      rounds.children[epoch - 1].children[index + 1].setAttribute('data-best', '')
      leader.textContent = 'Round ' + epoch + ' best · ' + settings(policy)
    },
    pair(n, trials, description) {
      trials.forEach((trial, i) => {
        if (docked(trial)) docks[i]++
      })
      tally.textContent =
        'Docked · ' + labels.map((name, i) => name + ' ' + docks[i] + '/' + n).join(' · ')
      pairs.children[n - 1].setAttribute('data-complete', '')
      latest.textContent = description
    }
  }
}

function pairPreview(get, replay, board, signal, labels) {
  return (n, a, b) => {
    if (signal.aborted) return
    board.pair(
      n,
      [a, b],
      'Pair ' +
        n +
        ' · ' +
        labels[0] +
        ' ' +
        endpoint(a) +
        '. ' +
        labels[1] +
        ' ' +
        endpoint(b) +
        '.'
    )
    // Only show the completed trial. No aggregate decision until
    // every repeated pair has been validated.
    const name = 'Pair ' + n + ' · ' + labels[1]
    get('.whKey').children[2].textContent = name
    replay.show([b], 0, name, false, [labels[1]])
  }
}

// Partial runs are previews only. Only a completed report may populate the fleet graph.
export function trainingProgress(
  get,
  replay,
  { signal, roundCount, pairCount, trainedOn, startingFault }
) {
  const status = get('#warehouseStatus'),
    progress = get('#warehouseProgress')
  const labels = pairLabels({ trainedOn, startingFault })
  const board = trainingBoard(get, roundCount, pairCount, labels)
  let count = 0
  const onPair = pairPreview(get, replay, board, signal, labels)
  function update({ label, done, total, epochs: list, attempt }) {
    if (signal.aborted) return
    status.textContent = label + ' · ' + done + ' / ' + total
    const checks = done - roundCount * 4
    if (checks > 0)
      status.textContent =
        'Test ' +
        Math.ceil(checks / 4) +
        '/' +
        pairCount +
        ' · ' +
        labels[Math.floor(((checks - 1) % 4) / 2)] +
        (checks % 2 ? ' run' : ' repeat')
    progress.max = total
    progress.value = done
    if (attempt) {
      const number = ((done - 1) % 4) + 1
      status.textContent =
        label +
        ' · Attempt ' +
        number +
        '/4 · ' +
        attempt.outcome +
        ' · ' +
        attempt.reward.toFixed(2) +
        ' pts'
      board.attempt(list.length, number, attempt)
      if (number < 4) {
        get('.whKey').children[2].textContent = 'Attempt ' + number
        replay.show([attempt], 0, 'Epoch ' + (list.length + 1) + ' · Attempt ' + number, false)
      }
    }
    if (count === list.length) return
    count = list.length
    const latest = list.at(-1)
    const best = latest.trials.findIndex((t) => t.reward === latest.reward)
    board.winner(latest.epoch, best, latest.policy)
    const keys = get('.whKey').children
    keys[2].textContent = 'Round ' + latest.epoch + ' best'
    keys[3].textContent = 'Other attempts'
    replay.show(latest.trials, best, keys[2].textContent, false)
  }

  return { onPair, progress: update }
}
