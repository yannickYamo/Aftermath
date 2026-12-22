"""Optional check of both SDK examples with ONNX Runtime on CPU."""
from base64 import b64decode
from json import loads
from pathlib import Path
from subprocess import check_output
import numpy as np
import onnxruntime as ort

# Only generate models locally. No user-provided file enters ONNX Runtime.
vectors = loads(check_output(["node", "--input-type=module", "-e", """
import { exportSupervisor } from './frontend/policy-lab-model.js'
import { speedCommand } from './frontend/contract.js'
console.log(JSON.stringify([[1.15, 2, .04], [1, 4, .12]].map((gains) => ({
  model: Buffer.from(exportSupervisor(gains)).toString('base64'),
  tests: Array.from({ length: 65 }, (_, i) => {
    const obs = Float32Array.of(i / 80, i / 140, -i / 70, 0, 0, -Math.cos(i / 100))
    const tilt = Math.acos(-obs[5]), rate = Math.hypot(...obs.slice(0, 3))
    return {
      imu: [tilt, rate], gain: gains[0] - gains[1] * tilt - gains[2] * rate,
      speed: speedCommand(obs, .2, gains)
    }
  })
}))))
"""], cwd=Path(__file__).resolve().parents[2]))
opts = ort.SessionOptions()
opts.intra_op_num_threads = 1
error = 0
count = 0
for model in vectors:
    session = ort.InferenceSession(b64decode(model["model"]), sess_options=opts, providers=["CPUExecutionProvider"])
    for row in model["tests"]:
        imu = np.array([row["imu"]], dtype=np.float64)
        gain = session.run(["multiplier"], {"imu": imu})[0].item()
        if not np.isfinite(gain) or np.float32(.2 * np.clip(gain, 0, 1)).item() != row["speed"]:
            raise ValueError("Clipped request differs from speedCommand")
        error = max(error, abs(gain - row["gain"]))
        count += 1
if count != 130 or error > 1e-12:
    raise ValueError("Unexpected vector count or ONNX output error")
print(f"ONNX Runtime {ort.__version__} CPU · {count} equal float32 requests · max multiplier error {error:.3g}")
