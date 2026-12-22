// Browsers disagree on the last bit of Math.acos, and a walk's trunk tilt is
// part of its recorded digest. This port of fdlibm's e_acos.c uses only
// additions, multiplications, divisions and square roots, which IEEE 754
// rounds identically everywhere, so every engine reproduces the recordings.
const f64 = new Float64Array(1)
const u32 = new Uint32Array(f64.buffer)
const PI = 3.141592653589793116
const PIO2_HI = 1.570796326794896558
const PIO2_LO = 6.12323399573676603587e-17
const P = [
  1.66666666666666657415e-1, -3.25565818622400915405e-1, 2.01212532134862925881e-1,
  -4.00555345006794114027e-2, 7.91534994289814532176e-4, 3.4793310759602116757e-5
]
const Q = [
  -2.40339491173441421878, 2.02094576023350569471, -6.8828397160545329303e-1,
  7.70381505559019352791e-2
]
const ratio = (z) =>
  (z * (P[0] + z * (P[1] + z * (P[2] + z * (P[3] + z * (P[4] + z * P[5])))))) /
  (1 + z * (Q[0] + z * (Q[1] + z * (Q[2] + z * Q[3]))))

export function acos(x) {
  f64[0] = x
  const high = u32[1] | 0
  const magnitude = high & 0x7fffffff
  if (magnitude >= 0x3ff00000) {
    if (((magnitude - 0x3ff00000) | u32[0]) === 0) return high > 0 ? 0 : PI + 2 * PIO2_LO
    return NaN
  }
  if (magnitude < 0x3fe00000) {
    if (magnitude <= 0x3c600000) return PIO2_HI + PIO2_LO
    return PIO2_HI - (x - (PIO2_LO - ratio(x * x) * x))
  }
  if (high < 0) {
    const z = (1 + x) * 0.5
    const s = Math.sqrt(z)
    return PI - 2 * (s + (ratio(z) * s - PIO2_LO))
  }
  const z = (1 - x) * 0.5
  const s = Math.sqrt(z)
  f64[0] = s
  u32[0] = 0
  const head = f64[0]
  return 2 * (head + (ratio(z) * s + (z - head * head) / (s + head)))
}
