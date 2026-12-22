"""Reconstruct controller signals from the recorded generalized state in NumPy."""
import ast
import hashlib
import json
from xml.etree import ElementTree

import numpy as np


def contract(root):
    hashes = json.loads((root / "backend/assets.lock.json").read_text())["sha256"]

    def checked(name):
        data = (root / ".artifacts/rl" / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != hashes[name]:
            raise ValueError(f"Upstream file changed: {name}")
        return data

    # Read the upstream array literal without importing a simulator or running a script.
    source = ast.parse(checked("scripts/infer_policy.py"))
    pose, = [
        node.value.args[0] for node in source.body
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
        and node.targets[0].id == "DEFAULT_POSE"
    ]
    home = np.asarray(ast.literal_eval(pose), dtype=np.float32)
    model = ElementTree.fromstring(checked(
        "src/mjlab_microduck/robot/microduck/robot_allcollisions_backlash.xml"
    ))
    joints = model.findall("./worldbody//joint")
    names = [j.attrib["name"] for j in joints]
    motors = [m.attrib["joint"] for m in model.findall("./actuator/position")]
    if (len(home) != 14 or len(motors) != 14 or len(set(names)) != 28
            or len(model.findall("./worldbody//freejoint")) != 1
            or any(j.get("type", "hinge") != "hinge" for j in joints)):
        raise ValueError("Unexpected backlash joint contract")
    return home, np.array([names.index(name) for name in motors])


def check_signals(run, home, driven):
    rows = run["rows"][:-1]
    cfg = run["identity"]
    if cfg["lagSteps"] != 4 or cfg["scale"] != 1 or cfg["decimation"] != 4:
        raise ValueError("Unsupported target queue")
    pos = np.array([r["qpos"] for r in rows])
    vel = np.array([r["qvel"] for r in rows])
    action = np.array([r["action"] for r in rows], dtype=np.float32)
    observed = np.array([r["obs"] for r in rows])
    # This scene's IMU is aligned with the free trunk. Inverse-rotate world
    # gravity with the free quaternion independently of MuJoCo's xmat.
    w, x, y, z = pos[:, 3:7].T
    gravity = np.column_stack((2*(w*y-x*z), -2*(y*z+w*x), 2*(x*x+y*y)-1))
    # The recorder subtracts the two float32 operands in JS number precision.
    # Packing the 61 network inputs rounds the difference back to float32.
    sensors = np.column_stack((
        vel[:, 3:6], gravity, pos[:, 7+driven].astype(np.float32).astype(float)-home, vel[:, 6+driven]
    ))
    np.testing.assert_allclose(sensors, [r["sensed"] for r in rows],
                               rtol=1e-9, atol=1e-10, equal_nan=False)
    ticks = np.arange(len(rows))
    lagged = run["scenario"] in ("delay", "combined")
    source = ticks - np.where(lagged & (ticks >= cfg["at"]), cfg["lagTicks"], 0)
    if np.any(source < 0):
        raise ValueError("Missing sensor history")
    samples = sensors[source].astype(np.float32)
    previous = np.vstack((np.zeros(14), action[:-1]))
    command = np.zeros((len(rows), 13))
    command[:, 0] = cfg["command"][0]
    if cfg["weights"] is not None:
        bias, tilt_gain, rate_gain = cfg["weights"]
        tilt = np.arccos(np.clip(-samples[:, 5].astype(float), -1, 1))
        rate = np.linalg.norm(samples[:, :3].astype(float), axis=1)
        command[:, 0] *= np.clip(bias - tilt_gain*tilt - rate_gain*rate, 0, 1)
    expected = np.column_stack((samples, previous, command)).astype(np.float32)
    np.testing.assert_allclose(expected, observed, rtol=1e-6, atol=1e-7, equal_nan=False)
    targets = home + previous.astype(np.float32)
    controls = np.array([r["ctrl"] for r in rows])
    np.testing.assert_array_equal(controls, np.tile(targets, (1, 4)))
