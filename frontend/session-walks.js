// Private to this page and its immutable model. Store only verified single
// walks, never pending work, controls, alternatives or study/learning runs.
export function sessionWalks(limit = 6) {
  const walks = new Map()
  return async function remember(log, scenario, options, compute, check) {
    const key = JSON.stringify([scenario, options])
    if (walks.has(key)) {
      const record = walks.get(key)
      // A corrupted hit must fail validation and be evicted before retry.
      walks.delete(key)
      await log.measure('session.replay', () => check(record))
      walks.set(key, record)
      return record
    }
    const record = await compute()
    walks.set(key, record)
    if (walks.size > limit) walks.delete(walks.keys().next().value)
    return record
  }
}
