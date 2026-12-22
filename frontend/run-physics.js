// The deck translates without rotating. Integrate in its frame so MuJoCo
// solves contact against a stationary plane. World positions add the deck
// translation back. Never send a deck signal to VelStand.
import { canonicalFault, forceVector, pushAt, selected } from './faults.js'
import { HOME, HZ, speedCommand } from './contract.js'
import { sha256 } from './replay.js'
import assets from '../backend/assets.lock.json' with { type: 'json' }
import runtime from '../backend/runtime.lock.json' with { type: 'json' }
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }

export const LAP = 12 * HZ
export const RESPONSE = 4 * HZ
const DT = 1 / (4 * HZ)
const pulseSteps = 120
// sin(pi * i / 120) ** 4 for i = 1..119. JavaScript engines disagree on the
// last bit of an exponentiation, and the recorded walks hold these exact
// values, so the curve is stored once instead of recomputed in each browser.
export const PULSE = [
  4.6954374723022286e-7, 0.0000075024075890362766, 0.000037894239325333416, 0.00011938183842229291,
  0.00029026232852068733, 0.000598866149291642, 0.0011028899360734051, 0.0018685969735568282,
  0.0029698944423752088, 0.004487298107780675, 0.006506796411763009, 0.009118627109394713,
  0.01241598062373448, 0.016493645169759565, 0.021446609406726228, 0.027368638912114194,
  0.03435084312286135, 0.042480249556894986, 0.051838402108011425, 0.06249999999999997,
  0.07453159359366743, 0.08799035266724255, 0.10292292204267559, 0.11936437851565787,
  0.1373373019756848, 0.15685097238579526, 0.17790070294299037, 0.20046731827444758,
  0.22451678495749397, 0.24999999999999992, 0.27685274120043757, 0.30499578154210105,
  0.3343351679832212, 0.3647626632035546, 0.3961563470782056, 0.42838137289060535,
  0.46129087158797594, 0.49472699574304263, 0.5285220933332141, 0.5624999999999999,
  0.5964774371230382, 0.6302655018493679, 0.6636712341726986, 0.6964992452709724,
  0.7285533905932737, 0.7596384706471537, 0.7895619420807054, 0.818135621484342,
  0.845177364357187, 0.8705127018922194, 0.893976418630743, 0.9154140546161579,
  0.9346833164332753, 0.9516553824444454, 0.9662160886175889, 0.9782669825722278,
  0.987726234834463, 0.9945293977758622, 0.998630004298321, 1,
  0.998630004298321, 0.9945293977758622, 0.987726234834463, 0.9782669825722282,
  0.9662160886175893, 0.9516553824444454, 0.9346833164332753, 0.9154140546161579,
  0.8939764186307433, 0.8705127018922194, 0.845177364357187, 0.8181356214843424,
  0.7895619420807054, 0.7596384706471537, 0.7285533905932737, 0.6964992452709726,
  0.6636712341726991, 0.6302655018493682, 0.5964774371230386, 0.5625000000000001,
  0.5285220933332144, 0.4947269957430434, 0.46129087158797544, 0.42838137289060535,
  0.3961563470782056, 0.36476266320355477, 0.33433516798322144, 0.3049957815421014,
  0.27685274120043757, 0.25000000000000006, 0.22451678495749383, 0.20046731827444772,
  0.17790070294299049, 0.15685097238579515, 0.1373373019756846, 0.11936437851565795,
  0.10292292204267582, 0.08799035266724275, 0.07453159359366748, 0.06249999999999997,
  0.05183840210801152, 0.042480249556895035, 0.03435084312286148, 0.027368638912114166,
  0.021446609406726266, 0.016493645169759555, 0.012415980623734515, 0.009118627109394727,
  0.0065067964117630495, 0.0044872981077806635, 0.002969894442375216, 0.0018685969735568282,
  0.0011028899360734112, 0.0005988661492916437, 0.00029026232852068733, 0.00011938183842229215,
  0.00003789423932533366, 0.000007502407589036265, 4.695437472302425e-7
]

// A worker request isn't necessarily from the ONNX importer. Enforce the
// same gain bounds at this boundary and detach the rule from the caller.
export function deckWeights(weights) {
  if (
    !Array.isArray(weights) ||
    weights.length !== protocol.bounds.length ||
    !protocol.bounds.every(
      ([low, high], i) => Number.isFinite(weights[i]) && weights[i] >= low && weights[i] <= high
    )
  )
    throw Error('Invalid speed rule')
  return [...weights]
}

export function inputEvent(input, at) {
  const valid = (n, limit) => Number.isInteger(n) && Math.abs(n) <= limit && n % 5 === 0
  if (!input || typeof input.kind !== 'string') throw Error('Missing run disturbance')
  const { kind, forceN, friction, adhesionN, yMm, zMm } = input
  if (kind === 'delay' || (kind === 'push' && Object.keys(input).length !== 2)) {
    const fault = canonicalFault(input)
    if (!Number.isInteger(at) || at < 0 || at >= LAP || (kind === 'delay' && at < fault.lagTicks))
      throw Error('Missing sensor history or invalid onset')
    return { ...fault, at }
  }
  const ok = {
    push: forceN === 8,
    slip: friction === 0.05,
    sticky:
      typeof adhesionN === 'number' &&
      Number.isInteger(adhesionN * 2) &&
      adhesionN >= 0.5 &&
      adhesionN <= 8,
    platform: valid(yMm, 60) && valid(zMm, 30) && !!(yMm || zMm)
  }
  const keys = { push: 'forceN', slip: 'friction', sticky: 'adhesionN', platform: 'yMm,zMm' }
  if (
    !Number.isInteger(at) ||
    at < 0 ||
    at >= LAP ||
    !Object.hasOwn(ok, kind) ||
    !ok[kind] ||
    Object.keys(input).sort().join(',') !== (keys[kind] + ',kind').split(',').sort().join(',')
  )
    throw Error('Choose one valid disturbance with a nonzero setting.')
  return { ...input, at }
}

export function platform(event, step) {
  if (event?.kind === 'compound') event = event.platform
  if (event?.kind !== 'platform') return [0, 0]
  const i = step - 4 * event.at
  if (i <= 0 || i >= pulseSteps) return [0, 0]
  const scale = PULSE[i - 1] / 1000
  return [event.yMm * scale, event.zMm * scale]
}

// Backward-difference velocity matches the model's semi-implicit Euler
// integrator. Include the last deceleration back to zero at the endpoint.
export function acceleration(event, step) {
  const p = platform(event, step)
  const prev = platform(event, step - 1)
  const next = platform(event, step + 1)
  return p.map((v, k) => (next[k] - 2 * v + prev[k]) / (DT * DT))
}

export function runIdentity(engine, scene) {
  return {
    version: 'run-1',
    engine,
    dt: DT,
    decimation: 4,
    revision: assets.revision,
    assets: assets.sha256,
    scene,
    policy: runtime['velstand.onnx'][1],
    evaluator: 'velstand-js-1',
    command: [0.2, 0, 0],
    lagSteps: 4,
    width: 61,
    seed: null,
    frame: 'deck state, world body poses',
    platform: 'sin^4 pulse, 120 steps, discrete translating frame',
    adhesion: 'MuJoCo sole contact, newtons per foot',
    integration: runtime['mujoco.wasm'][1]
  }
}

export async function runModel(mj, files, infer) {
  const name = 'scene_backlash.xml'
  const bytes = files.get(name)
  if ((await sha256(bytes)) !== assets.sha256['src/mjlab_microduck/robot/microduck/' + name])
    throw Error('Run scene mismatch')
  // Remove unused keyframes (14 controls) before adding two contact actuators.
  const xml = new TextDecoder().decode(bytes).replace(
    /<keyframe>[\s\S]*?<\/keyframe>/,
    `<actuator>
      <adhesion name="stickLeft" body="ankle_left" gain="1" ctrlrange="0 8"/>
      <adhesion name="stickRight" body="ankle_right" gain="1" ctrlrange="0 8"/>
    </actuator>`
  )
  mj.FS.mkdir('/run')
  mj.FS.mkdir('/run/assets')
  for (const [file, data] of files) mj.FS.writeFile('/run/' + file, file === name ? xml : data)
  const m = mj.MjModel.mj_loadXML('/run/' + name)
  m.opt.timestep = DT
  if (
    m.nu !== 16 ||
    m.nq !== 35 ||
    m.nv !== 34 ||
    m.nbody !== 16 ||
    m.actuator('stickLeft').id !== 14 ||
    m.actuator('stickRight').id !== 15 ||
    m.opt.integrator !== 0
  )
    throw Error('Unexpected run model or integrator')
  for (let i = 0; i < HOME.length; i++) {
    const j = m.actuator_trnid[2 * i]
    if (m.jnt_qposadr[j] !== 7 + 2 * i || m.jnt_dofadr[j] !== 6 + 2 * i)
      throw Error('Unexpected driven joint order')
  }
  const gyro = m.sensor_adr[m.sensor('imu_ang_vel').id]
  const floor = m.geom('floor').id
  const feet = ['left', 'right'].map((side) => m.geom(side + '_foot_collision').id)
  const ankles = feet.map((id) => m.geom_bodyid[id])
  const trunk = m.body('trunk_base').id
  const surfaces = [floor, ...feet]
  const dry = surfaces.map((id) => m.geom_friction[3 * id])
  const identity = runIdentity(mj.mj_versionString(), await sha256(new TextEncoder().encode(xml)))
  const mass = m.body_mass.slice()
  const d = new mj.MjData(m)
  const obs = new Float32Array(61)
  let tick, prev, queued
  function reset() {
    surfaces.forEach((id, i) => {
      m.geom_friction[3 * id] = dry[i]
    })
    mj.mj_resetData(m, d)
    tick = 0
    prev = new Float32Array(14)
    queued = HOME
    d.qpos.set([0, 0, 0.125, 1, 0, 0, 0])
    HOME.forEach((v, i) => {
      d.qpos[7 + 2 * i] = v
    })
    d.ctrl.set(HOME)
    mj.mj_forward(m, d)
  }
  function sample(event, delayedSensors, sensor = 'all', weights) {
    if (Math.abs(d.time - tick / HZ) > 1e-8) throw Error('Run clock reset unexpectedly')
    const rot = d.xmat.subarray(9 * trunk, 9 * trunk + 9)
    const sensed = [...d.sensordata.slice(gyro, gyro + 3), -rot[6], -rot[7], -rot[8]]
    for (let k = 0; k < 14; k++) sensed.push(Math.fround(d.qpos[7 + 2 * k]) - HOME[k])
    for (let k = 0; k < 14; k++) sensed.push(d.qvel[6 + 2 * k])
    // Delay only the measured channels. The command and previous policy
    // output remain current even if the IMU and encoders arrive late.
    obs.set(sensed)
    if (delayedSensors)
      for (let i = 0; i < 34; i++) {
        if (selected(sensor, i)) obs[i] = delayedSensors[i]
      }
    obs.set(prev, 34)
    obs[50] = 0 // Clear the previous warehouse turn on this shared deck.
    // Both controllers see the same IMU tape, including selective lag.
    // Keep this per sample so a completed rule cannot affect the next lap.
    obs[48] = speedCommand(obs, 0.2, weights)
    const deck = platform(event, 4 * tick)
    const xpos = [...d.xpos]
    for (let k = 1; k < m.nbody; k++) {
      xpos[3 * k + 1] += deck[0]
      xpos[3 * k + 2] += deck[1]
    }
    if (!obs.every(Number.isFinite) || !xpos.every(Number.isFinite)) throw Error('Nonfinite pose')
    return {
      tick,
      time: d.time,
      qpos: [...d.qpos],
      qvel: [...d.qvel],
      warm: [...d.qacc_warmstart],
      act: [...d.act],
      xpos,
      xquat: [...d.xquat],
      sensed,
      obs: [...obs],
      tilt: Math.acos(Math.min(1, Math.max(-1, rot[8]))),
      platform: deck,
      force: 0,
      slick: false,
      adhesion: [0, 0],
      contacts: []
    }
  }

  // Native adhesion applies to *all* contacts on that body. Disable it
  // for a foot with any non-floor contact, including a self collision.
  function adhesiveControls(load) {
    mj.mj_step1(m, d)
    const enabled = [false, false]
    const other = [false, false]
    const contacts = d.contact
    for (let k = 0; k < d.ncon; k++) {
      const c = contacts.get(k)
      for (const id of c.geom) {
        const side = ankles.indexOf(m.geom_bodyid[id])
        if (side < 0) continue
        if (id === feet[side] && c.geom.includes(floor)) enabled[side] = true
        else other[side] = true
      }
      c.delete?.()
    }
    contacts.delete?.()
    for (let i = 0; i < 2; i++) d.ctrl[14 + i] = enabled[i] && !other[i] ? load : 0
    mj.mj_step2(m, d)
  }
  function advance(row, event, navigation) {
    // Record the exact input sent to VelStand, including the warehouse
    // supervisor's two bounded commands. Other trials remain forward-only.
    if (navigation) {
      const { speed, yaw } = navigation
      if (!(Number.isFinite(speed) && speed >= 0 && speed <= 0.35 &&
          Number.isFinite(yaw) && Math.abs(yaw) <= 1.2)) throw Error('Invalid navigation command')
      obs[48] = row.obs[48] = Math.fround(speed)
      obs[50] = row.obs[50] = Math.fround(yaw)
    }
    const active = event && tick >= event.at ? event : null
    const began = performance.now()
    prev = infer(obs)
    const elapsed = performance.now() - began
    if (prev.length !== 14 || !prev.every(Number.isFinite)) throw Error('Invalid policy output')
    row.action = [...prev]
    // The four identical substeps exhaust the previous command's queue.
    row.ctrl = [...queued]
    d.ctrl.set(queued)
    queued = HOME.map((v, k) => v + prev[k])
    const push = active?.kind === 'push' ? active : active?.push
    const slip = active?.kind === 'slip' ? active : active?.slip
    const sticky = active?.kind === 'sticky' ? active : active?.sticky
    const pulse = pushAt(push, tick)
    row.force = pulse ? push.forceN : 0
    // Keep the historical scalar tape for the fixed +Y pulse. A custom
    // program also records the signed horizontal components on every pulse.
    if (pulse && (push.fromDeg != null || push.seed != null))
      row.forceXY = forceVector(row.force, pulse.fromDeg)
    row.slick = !!slip
    if (slip) for (const id of surfaces) m.geom_friction[3 * id] = slip.friction
    for (let sub = 0; sub < 4; sub++) {
      const [ay, az] = acceleration(active, tick * 4 + sub)
      const forces = d.xfrc_applied
      for (let body = 1; body < mass.length; body++) {
        forces[body * 6 + 1] = -mass[body] * ay
        forces[body * 6 + 2] = -mass[body] * az
      }
      forces[trunk * 6] = row.forceXY?.[0] ?? 0
      forces[trunk * 6 + 1] += row.forceXY?.[1] ?? row.force
      if (sticky) adhesiveControls(sticky.adhesionN)
      else mj.mj_step(m, d)
      if (!d.ncon) continue
      const contacts = d.contact
      for (let k = 0; k < d.ncon; k++) {
        const c = contacts.get(k)
        if (c.geom.includes(floor)) {
          const foot = feet.findIndex((id) => c.geom.includes(id))
          if (foot !== -1) {
            const pull = sticky ? d.actuator_force[14 + foot] : 0
            row.contacts.push([sub, foot, c.friction[0], pull])
            row.adhesion[foot] = Math.max(row.adhesion[foot], pull)
          }
        }
        c.delete?.()
      }
      contacts.delete?.()
    }
    tick++
    mj.mj_forward(m, d)
    return elapsed
  }
  return { identity, reset, sample, advance }
}
