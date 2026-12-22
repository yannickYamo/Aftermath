// A block starts with the little-endian byte length of its UTF-8 JSON header.
// The header preserves key order, booleans, scalar readings and optional fields.
// [n] in a vector field consumes the next n little-endian IEEE-754 doubles.
// [n,4] groups a surface walk's n contact values by substep, foot, grip and load.
// Blocks are independent so exact shared prefixes can be stored only once.
export const blockRows = 32
const headerSize = 4

function requireBlock(ok) {
  if (!ok) throw Error('Invalid recording block')
}

export function encodeBlock(rows) {
  requireBlock(rows.length > 0 && rows.length <= blockRows)
  const numbers = []
  const header = rows.map((row) => {
    const copy = { ...row }
    for (const [name, value] of Object.entries(row)) {
      if (name === 'contacts' && Array.isArray(value?.[0])) {
        requireBlock(Array.isArray(value))
        for (const tuple of value) {
          requireBlock(Array.isArray(tuple) && tuple.length === 4 && tuple.every(Number.isFinite))
          numbers.push(...tuple)
        }
        copy[name] = [4 * value.length, 4]
      } else if (Array.isArray(value)) {
        requireBlock(value.every(Number.isFinite))
        numbers.push(...value)
        copy[name] = [value.length]
      } else requireBlock(typeof value === 'boolean' || Number.isFinite(value))
    }
    return copy
  })
  const json = new TextEncoder().encode(JSON.stringify(header))
  const start = headerSize + json.length
  const bytes = new Uint8Array(start + numbers.length * 8)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, json.length, true)
  bytes.set(json, headerSize)
  for (let i = 0; i < numbers.length; i++) view.setFloat64(start + 8 * i, numbers[i], true)
  return bytes
}

export function decodeBlock(bytes) {
  requireBlock(bytes.length >= headerSize)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = headerSize + view.getUint32(0, true)
  requireBlock(offset <= bytes.length)
  const rows = JSON.parse(new TextDecoder().decode(bytes.subarray(headerSize, offset)))
  requireBlock(Array.isArray(rows) && rows.length > 0 && rows.length <= blockRows)
  for (const row of rows) {
    requireBlock(row && typeof row === 'object' && !Array.isArray(row))
    for (const [name, value] of Object.entries(row)) {
      if (!Array.isArray(value)) {
        requireBlock(typeof value === 'boolean' || Number.isFinite(value))
        continue
      }
      const [n] = value
      const tuples = name === 'contacts' && value.length === 2 && value[1] === 4 && n % 4 === 0
      requireBlock(
        (value.length === 1 || tuples) && Number.isInteger(n) && n >= 0 && offset + 8 * n <= bytes.length
      )
      // The bounds check above establishes an exact length. Every slot is
      // filled in the next loop, avoiding a second allocation on every row.
      // oxlint-disable-next-line unicorn/no-new-array
      const vector = new Array(n)
      for (let i = 0; i < n; i++, offset += 8) {
        vector[i] = view.getFloat64(offset, true)
        requireBlock(Number.isFinite(vector[i]))
      }
      row[name] = tuples
        ? Array.from({ length: n / 4 }, (_, i) => vector.slice(4 * i, 4 * i + 4))
        : vector
    }
  }
  requireBlock(offset === bytes.length)
  return rows
}
