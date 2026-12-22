// Install the portable arccosine before any simulation code loads, so a live
// walk in any browser carries the same trunk tilt, and so the same digest, as
// the recorded studies. Node 22 already returns these values.
import { acos } from './exact-math.js'

Math.acos = acos
