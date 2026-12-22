// Canonical ONNX IR 8 / opset 13 interchange. We accept exactly this envelope
// so importing a new supervisor never loads operators, files or executable code.
import protocol from '../experiments/recovery/protocol.json' with { type: 'json' }
import { sha256 } from './replay.js'

export const profile = 'microduck-imu-gemm-v1'
export const sampleGains = Object.freeze([...protocol.controls.rule])
const check = (ok, message) => {
  if (!ok) throw Error(message)
}

// Only the length-delimited and nonnegative integer protobuf fields needed
// to emit this single fixed graph. No general protobuf decoder.
function field(tag, value) {
  if (typeof value === 'number') return [tag * 8, value] // all literals <128
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const n = bytes.length
  return [tag * 8 + 2, ...(n < 128 ? [n] : [(n & 127) + 128, n >> 7]), ...bytes]
}
function info(name, columns) {
  const shape = [1, columns].flatMap((n) => field(1, field(1, n)))
  const type = field(1, [...field(1, 11), ...field(2, shape)]) // DOUBLE
  return [...field(1, name), ...field(2, type)]
}
function initializer(name, shape, values) {
  const data = new Uint8Array(values.length * 8)
  const floats = new DataView(data.buffer)
  values.forEach((v, i) => floats.setFloat64(i * 8, v, true))
  return field(5, [
    ...shape.flatMap((n) => field(1, n)),
    ...field(2, 11),
    ...field(8, name),
    ...field(9, data)
  ])
}
export function exportSupervisor(gains = sampleGains) {
  check(
    Array.isArray(gains) &&
      gains.length === 3 &&
      protocol.bounds.every(
        ([low, high], i) => Number.isFinite(gains[i]) && gains[i] >= low && gains[i] <= high
      ),
    'Expected bias 1–1.35, tilt gain 0–4 and gyro gain 0–0.12.'
  )
  const [bias, tilt, gyro] = gains
  const node = [
    ...field(1, 'imu'),
    ...field(1, 'W'),
    ...field(1, 'B'),
    ...field(2, 'multiplier'),
    ...field(4, 'Gemm')
  ]
  const graph = [
    ...field(1, node),
    ...field(2, profile),
    ...initializer('W', [2, 1], [-Math.abs(tilt), -Math.abs(gyro)]),
    ...initializer('B', [1], [bias]),
    ...field(11, info('imu', 2)),
    ...field(12, info('multiplier', 1))
  ]
  return Uint8Array.from([...field(1, 8), ...field(7, graph), ...field(8, field(2, 13))])
}
const template = exportSupervisor()
export const modelBytes = template.length
// Find coefficient slots in our own template. Incoming bytes cannot control
// offsets, tensor shapes, names, or the amount of memory allocated.
const offsets = sampleGains.map((v, i) => {
  const data = new DataView(template.buffer)
  for (let j = 0; j <= modelBytes - 8; j++) {
    if (data.getFloat64(j, true) === (i === 0 ? v : -v)) return j
  }
  throw Error('Missing ONNX parameter')
})
export function inspectSupervisor(bytes) {
  const message = 'Use an Aftermath IMU v1 ONNX file from the SDK. Other graphs are unsupported.'
  check(bytes instanceof Uint8Array && bytes.length === modelBytes, message)
  const data = new DataView(bytes.buffer, bytes.byteOffset, modelBytes)
  const gains = offsets.map((j, i) => data.getFloat64(j, true) * (i === 0 ? 1 : -1))
  const expected = exportSupervisor(gains)
  check(
    expected.every((v, i) => v === bytes[i]),
    message
  )
  return gains
}
export async function identify(bytes) {
  const gains = inspectSupervisor(bytes)
  return { profile, sha256: await sha256(bytes), gains }
}
