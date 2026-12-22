import {END, HOME, HZ, SCENARIOS, disturbance, speedCommand} from './contract.js'
import assets from '../backend/assets.lock.json' with {type:'json'}
import runtime from '../backend/runtime.lock.json' with {type:'json'}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const requireEvidence = (ok, reason) => { if (!ok) throw Error(reason) }

export async function sha256(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('')
}

// Timing varies across runs. Bind every physical input, state and display pose.
// A digest detects a changed recording. It does not authenticate an external author.
export function traceHash({scenario, identity, rows, end}) {
  return sha256(new TextEncoder().encode(JSON.stringify({scenario, identity, rows, end})))
}

const sizes = {qpos:35, qvel:34, act:0, warm:34, xpos:48, xquat:64, sensed:34, obs:61}
function vector(data, length, name) {
  requireEvidence(Array.isArray(data) && data.length === length, 'Invalid ' + name)
  for (let i=0; i<length; i++) requireEvidence(Number.isFinite(data[i]), 'Nonfinite ' + name)
}

export function validate({scenario, identity:id, rows, end}) {
  requireEvidence(end === 'horizon' && Array.isArray(rows) && rows.length === END+1, 'Incomplete recording')
  requireEvidence(SCENARIOS.includes(scenario) && id?.width === 61 && id.engine === '3.5.1' &&
    id.evaluator === 'velstand-js-1' && id.policySHA256 === runtime['velstand.onnx'][1] &&
    id.revision === assets.revision && same(id.assets, assets.sha256), 'Runtime or policy mismatch')
  requireEvidence(id.dt === .005 && id.decimation === 4 && id.scale === 1 &&
    Number.isInteger(id.at) && id.at >= 8 && id.at < END &&
    Number.isInteger(id.lagSteps) && id.lagSteps >= 0 && id.lagSteps <= END*4 &&
    Number.isInteger(id.lagTicks) && id.lagTicks >= 0 && id.lagTicks <= id.at &&
    Number.isFinite(id.friction) && id.friction > 0 &&
    Number.isFinite(id.forceN) && id.forceN >= 0,'Invalid experiment identity')
  vector(id.command, 3, 'command')
  requireEvidence(id.command[1] === 0 && id.command[2] === 0, 'Unsupported command')
  if (id.weights !== null) vector(id.weights, 3, 'supervisor')
  for (let i=0; i<=END; i++) {
    const r = rows[i]
    requireEvidence(r?.tick === i && Number.isFinite(r.time) &&
      Math.abs(r.time-i/HZ) < 1e-8, 'Tick discontinuity')
    for (const key in sizes) vector(r[key], sizes[key], key)
    vector(r.contacts, r.contacts?.length, 'contacts')
    const {force, lag, slick} = disturbance(scenario,i,id)
    requireEvidence(r.force === force && r.lag === lag && r.slick === slick,
      scenario === 'clean' ? 'Alternative disturbed' : 'Changed input tape')
    const tilt = Math.acos(Math.min(1, Math.max(-1, -r.sensed[5])))
    requireEvidence(Number.isFinite(r.tilt) && Math.abs(r.tilt - tilt) < 1e-10, 'Invalid trunk tilt')
    for (let k=0; k<7; k++) {
      const rendered = k<3 ? r.xpos[3+k] : r.xquat[k+1]
      requireEvidence(Math.abs(rendered-r.qpos[k]) < 1e-10,'Trunk pose mismatch')
    }
    const sample = rows[i-lag].sensed
    for (let k=0; k<34; k++)
      requireEvidence(r.obs[k] === Math.fround(sample[k]), 'Sensor queue mismatch')
    requireEvidence(r.obs[48] === speedCommand(r.obs,id.command[0],id.weights) &&
      r.obs.slice(49).every(n=>n===0), 'Command mismatch')
    for (let k=0; k<14; k++) {
      requireEvidence(r.obs[34+k] === (i ? rows[i-1].action[k] : 0), 'Previous action mismatch')
    }
    if (i === END) {
      requireEvidence(!('ctrl' in r) && !('action' in r), 'Unexpected terminal action')
      continue
    }
    vector(r.action, 14, 'action')
    vector(r.ctrl, 56, 'ctrl')
    for (let sub=0; sub<4; sub++) {
      const source = i + Math.floor((sub-id.lagSteps)/4)
      for (let k=0; k<14; k++) {
        const target = source < 0 ? HOME[k] : Math.fround(HOME[k]+rows[source].action[k])
        requireEvidence(r.ctrl[14*sub+k] === target, 'Actuator queue mismatch')
      }
    }
  }
}

export async function verify(record) {
  validate(record)
  requireEvidence(await traceHash(record) === record.traceHash, 'Recording digest mismatch')
  return record
}

export async function compare(a, control, b) {
  requireEvidence(a.scenario === control.scenario && same(a.identity,control.identity) &&
    same(a.identity,b.identity), 'Runtime or policy mismatch')
  requireEvidence(['slip','delay','push'].includes(a.scenario) && b.scenario === 'clean','Expected one change')
  const at = a.identity.at
  await Promise.all([a,control,b].map(verify))
  requireEvidence(a.traceHash === control.traceHash, 'Unchanged replay failed')
  for (let i=0; i<at; i++) requireEvidence(same(a.rows[i], b.rows[i]), 'Early divergence')
  const first = a.rows.findIndex((r,i) =>
    !same(r.qpos,b.rows[i].qpos) || !same(r.qvel,b.rows[i].qvel))
  requireEvidence(first>at,'No valid physical divergence')
  const changed = a.rows.slice(at,first).some((r,i)=>{
    const clean = b.rows[i+at]
    if (a.scenario === 'slip') return r.contacts.some(f=>Math.abs(f-a.identity.friction)<1e-9) &&
      clean.contacts.some(f=>f>a.identity.friction)
    if (a.scenario === 'delay') return r.lag>0 && !same(r.action,clean.action)
    return r.force>0 && clean.force===0
  })
  requireEvidence(changed,'Ineffective intervention')
  return first
}
