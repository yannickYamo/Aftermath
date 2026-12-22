import { initialPool, refine, random, tasks, rank, mean } from './method.js'
import { inputs, save, withPool } from './pool.js'
import plan from './protocol.json' with { type: 'json' }

const hashes = inputs()
const draw = random(plan.searchSeed)
await withPool(async (batch) => {
  async function evaluate(stage, candidates) {
    const trials = await batch(candidates.flatMap(({ id, weights }) => tasks(stage, id, weights)))
    return candidates
      .map(({ id, weights }) => {
        const episodes = trials.filter((t) => t.policy === id)
        return { id, weights, reward: mean(episodes.map((t) => t.reward)), episodes }
      })
      .sort(rank)
  }
  const first = await evaluate('train', initialPool(draw))
  const second = await evaluate('train', refine(first, draw))
  const training = [...first, ...second].sort(rank)
  const validation = await evaluate('validation', training.slice(0, plan.finalists))
  const { id, weights } = validation[0]
  save('reports/recovery-training.json', {
    node: process.version,
    hashes,
    training,
    validation,
    id,
    weights
  })
  console.log('Frozen candidate', id, weights)
})
