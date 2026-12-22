// The reviewed MuJoCo model uses one unit-gear position actuator per
// driven hinge. Callers must check the model digest and supply the current
// hinge angle in radians, never a delayed network measurement. The result
// is actuator torque only. Contacts and other loads are separate.
export const gain = 0.55
export const limit = 0.96
const clamp = (v, bound) => Math.max(-bound, Math.min(bound, v))

const robot = 'src/mjlab_microduck/robot/microduck/robot_allcollisions_backlash.xml'
const reviewed = '248c712e13258104ccab3f96c5cc47c7faa8f718f56f2c7de03efda653c8fb6b'
export function supportedServo(identity) {
  return identity?.assets?.[robot] === reviewed && identity.dt === 0.005
}

export const servoTarget = (command) => clamp(command, 10)

export function servoDrive(command, actual) {
  if (!Number.isFinite(command) || !Number.isFinite(actual)) throw Error('Missing motor state')
  const target = servoTarget(command)
  const error = target - actual
  const demand = gain * error
  return { target, error, demand, torque: clamp(demand, limit), limited: Math.abs(demand) > limit }
}

// Rounded degrees from the hash-checked XML, ordered by driven hinge.
// MuJoCo treats these stops as constraints. They do not clip ctrl.
export const stops = [
  [-25, 30],
  [-22, 22],
  [-90, 90],
  [-90, 90],
  [-90, 90],
  [-90, 60],
  [-90, 90],
  [-170, 170],
  [-25, 25],
  [-30, 25],
  [-22, 22],
  [-90, 90],
  [-90, 90],
  [-90, 90]
]
