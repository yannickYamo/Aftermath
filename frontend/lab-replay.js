import { checkSchedule } from './push-schedule.js'
// The two underlying validators are frozen inputs of the published studies.
// This boundary applies the current lab's additional physical checks.
import { compare as compareStudy, verify as verifyStudy } from './comparison.js'
import { horizon, LONG } from './horizon.js'
import {
  compare as compareLong,
  verify as verifyLong
} from '../.artifacts/long/frontend/comparison.js'

function checkLab({ scenario, identity, rows }) {
  const END = horizon({ identity })
  checkSchedule(scenario, identity, END)
  if (identity.lagSteps !== 4 || identity.command[0] !== 0.2)
    throw Error('Unsupported controller configuration')
  for (const { tick, xquat, contacts, slick } of rows) {
    for (let i = 0; i < xquat.length; i += 4) {
      const norm = Math.hypot(xquat[i], xquat[i + 1], xquat[i + 2], xquat[i + 3])
      if (Math.abs(norm - 1) > 1e-9) throw Error('Invalid body rotation at tick ' + tick)
    }
    // In the pinned model only the foot/floor contrast is recorded.
    // The terminal pose never integrates another contact interval.
    const expected = slick ? identity.friction : 1
    if (
      (tick === END && contacts.length) ||
      contacts.some((f) => f <= 0 || Math.abs(f - expected) > 1e-9)
    )
      throw Error('Inconsistent foot contact at tick ' + tick)
  }
}

export async function verify(record) {
  await (horizon(record) === LONG ? verifyLong : verifyStudy)(record)
  checkLab(record)
  return record
}

export async function compare(original, control, alternative) {
  const check = horizon(original) === LONG ? compareLong : compareStudy
  const first = await check(original, control, alternative)
  for (const run of [original, control, alternative]) checkLab(run)
  if (original.scenario === 'delay') {
    // A policy output has no mechanical effect while it is still queued.
    // Only targets applied in completed intervals can explain this pose.
    const applied = original.rows
      .slice(original.identity.at, first)
      .some((row) => row.ctrl.some((target, i) => target !== alternative.rows[row.tick].ctrl[i]))
    if (!applied) throw Error('Motion diverged before a different motor target was applied')
  }
  return first
}
