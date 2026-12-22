# Future hardware boundary

Virtual only. No actuator interface exists. Freeze a contract per policy with digest, joint permutation, signs, pose offsets, command units, normalization, previous raw action, delay and IMU mode. Distinguish 51-wide legacy inputs from 48 proprioceptive plus 3 twist, 4 head and 6 body commands. Never infer compatibility from width alone.

Collect zero, asymmetric, delayed and saturation vectors. Compare Python ONNX and browser outputs with declared tolerances. Then replay through the Rust runtime and robotd in duck-sim. Measure timing and mismatch by slice. Hardware traces must capture bus behavior, voltage, temperature and dropouts separately. Shadow evaluation reads recorded observations without sending commands. Retain previous weights, configuration and contract together for rollback.
