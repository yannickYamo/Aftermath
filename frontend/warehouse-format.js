import { HZ } from './contract.js'
export const seconds = (tick) => (tick / HZ).toFixed(2) + ' s'
export const speed = (mps) => +(mps * 100).toFixed(1) + ' cm/s'
export const settings = (policy) => speed(policy.speed) + ' · gain ' + +policy.gain.toFixed(2)
export const outcomes = { Fell: 'Fall', 'Keep out': 'Zone', 'Off map': 'Exit', Timeout: 'Time' }
// Describe the measured stop, independently of which replay is selected.
export function endpoint(trial) {
  const verb = {
    'Keep out': 'entered a keep-out zone',
    'Off map': 'left the map',
    Fell: 'fell',
    Timeout: 'timed out',
    Docked: 'docked'
  }[trial.outcome]
  return verb + ' at ' + seconds(trial.tick)
}

export function finishReason(trial, turns) {
  if (trial.outcome !== 'Timeout') return trial.outcome + ' at ' + seconds(trial.tick)
  if (trial.reached < turns)
    return 'Missed waypoint ' + (trial.reached + 1) + ' before the deadline.'
  if (!trial.inBay) return 'Outside the bay at the deadline.'
  const hold = trial.frames.at(-1).holdTicks ?? 0
  return hold < 25
    ? 'Inside the bay · stop request held for ' + seconds(hold) + ' of 0.50 s.'
    : 'Inside the bay · moved more than 2 cm during the stop.'
}
