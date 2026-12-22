// Binary STL has an 84-byte header followed by 50-byte facets. A facet is
// 12 normal bytes, three 12-byte vertices and two attribute bytes. Preserve
// every bit, including signed zeros. Decompression must reproduce MuJoCo's
// pinned STL bytes, not just a visually equivalent mesh.
export function packSTL(stl) {
  const count = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true)
  if (stl.length !== 84 + 50 * count) throw Error('Unexpected binary STL size')
  const lookup = new Map()
  const vertices = []
  const out = new Uint8Array(88 + 56 * count)
  out.set(stl.subarray(0, 84))
  // Group like bytes into planes before gzip. Triangle indices are stored
  // as uint16 deltas, so runs of adjacent vertices compress well.
  let previous = 0
  for (let i = 0; i < count; i++) {
    const start = 84 + i * 50
    for (let j = 0; j < 14; j++) out[88 + j * count + i] = stl[start + (j < 12 ? j : j + 36)]
    for (let j = 0; j < 3; j++) {
      const pos = start + 12 + 12 * j
      const key = String.fromCharCode(...stl.subarray(pos, pos + 12))
      if (!lookup.has(key)) {
        if (vertices.length === 65536) throw Error('STL exceeds 16-bit vertex limit')
        lookup.set(key, vertices.length)
        vertices.push(pos)
      }
      const index = lookup.get(key)
      const offset = 88 + 14 * count + 3 * i + j
      out[offset] = index - previous
      out[offset + 3 * count] = (index - previous) >> 8
      previous = index
    }
  }
  new DataView(out.buffer).setUint32(84, vertices.length, true)
  const base = 88 + 20 * count
  for (let i = 0; i < vertices.length; i++)
    for (let j = 0; j < 12; j++) out[base + j * vertices.length + i] = stl[vertices[i] + j]
  return out.subarray(0, base + 12 * vertices.length)
}

// Reuse the recovered vertices for Three.js without sending a second copy
// to the physics worker. Only readRobot returns assets after SHA verification.
const meshes = new WeakMap()
export const indexedMesh = (bytes) => meshes.get(bytes)

export function unpackSTL(input) {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  const count = view.getUint32(80, true)
  const length = view.getUint32(84, true)
  const base = 88 + 20 * count
  if (length > 65536 || input.length !== base + 12 * length) throw Error('Invalid packed STL size')
  const stl = new Uint8Array(84 + 50 * count)
  stl.set(input.subarray(0, 84))
  const vertices = new Uint8Array(12 * length)
  const indices = new Uint16Array(count * 3)
  for (let i = 0; i < length; i++)
    for (let j = 0; j < 12; j++) vertices[12 * i + j] = input[base + j * length + i]
  let index = 0
  for (let i = 0; i < count; i++) {
    const start = 84 + i * 50
    for (let j = 0; j < 14; j++) stl[start + (j < 12 ? j : j + 36)] = input[88 + j * count + i]
    for (let j = 0; j < 3; j++) {
      const offset = 88 + 14 * count + 3 * i + j
      index = (index + input[offset] + (input[offset + 3 * count] << 8)) & 65535
      if (index >= length) throw Error('Invalid packed STL index')
      indices[3 * i + j] = index
      const pos = start + 12 + 12 * j
      for (let k = 0; k < 12; k++) stl[pos + k] = vertices[12 * index + k]
    }
  }
  const floats = new Float32Array(vertices.buffer)
  // Binary STL is little-endian. On a big-endian host use the STL loader.
  if (new Uint8Array(new Uint16Array([1]).buffer)[0]) meshes.set(stl, { floats, indices })
  return stl
}
