// Shared by the UI and the worker. Always leave a second to approach
// the disturbance and at least two seconds to observe its effect.
import { HZ } from './contract.js'
export const onsetRange = { min: HZ, max: 4 * HZ }
