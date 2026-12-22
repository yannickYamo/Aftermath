"""Verify the locked runtime after npm run build. Optional --native uses installed MuJoCo."""
import argparse
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / ".artifacts"
SCENE = "src/mjlab_microduck/robot/microduck/scene_backlash.xml"
CASES = ("clean", "push", "slip", "delay")


def read(path):
    return json.loads(path.read_bytes())


def checked(path, digest):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Digest mismatch for {path.name}")
    return data


def check_files():
    runtime = read(ROOT / "backend/runtime.lock.json")
    assets = read(ROOT / "backend/assets.lock.json")
    for name, (_, digest) in runtime.items():
        checked(ARTIFACTS / name, digest)
    for path, digest in assets["sha256"].items():
        checked(ARTIFACTS / "rl" / path, digest)
    return {
        "revision": assets["revision"],
        "scene": assets["sha256"][SCENE],
        "runtime": {name: digest for name, (_, digest) in runtime.items()},
    }


def errors(qpos, qvel, reference):
    """Keep linear and angular units separate. q and -q are the same rotation."""
    if len(qpos) != 35 or len(qvel) != 34:
        raise ValueError("Unexpected backlash state size")
    if not all(math.isfinite(x) for x in [*qpos, *qvel]):
        raise ValueError("Nonfinite native state")
    p, v = reference["qpos"], reference["qvel"]
    # Quaternion chord distance converts to the smaller rotation angle.
    chord = min(math.dist(qpos[3:7], [s*x for x in p[3:7]]) for s in (-1, 1))
    return {
        "trunkPositionM": math.dist(qpos[:3], p[:3]),
        "trunkOrientationRad": 4 * math.asin(min(1, chord / 2)),
        "hingePositionRad": max(abs(x-y) for x, y in zip(qpos[7:], p[7:], strict=True)),
        "trunkVelocityMps": math.dist(qvel[:3], v[:3]),
        "angularVelocityRadPerS": max(abs(x-y) for x, y in zip(qvel[3:], v[3:], strict=True)),
    }


def native_tape(mj, model, trial, restore):
    """Apply the identical targets, forces and friction. No policy runs in this check."""
    data = mj.MjData(model)
    if (model.nq, model.nv, model.nu, model.na) != (35, 34, 14, 0):
        raise ValueError("Unexpected native model")
    model.opt.timestep = 0.005
    rows = trial["rows"]
    geoms = [model.geom(name).id for name in ("floor", "left_foot_collision", "right_foot_collision")]
    trunk = model.body("trunk_base").id
    normal = model.geom_friction[geoms, 0].copy()
    maxima = {}
    first_difference = None
    try:
        for tick, row in enumerate(rows[:-1]):
            if restore or tick == 0:
                mj.mj_resetData(model, data)
                data.time = row["time"]
                data.qpos[:] = row["qpos"]
                data.qvel[:] = row["qvel"]
                data.qacc_warmstart[:] = row["warm"]
            data.xfrc_applied[trunk, 1] = row["force"]
            model.geom_friction[geoms, 0] = trial["identity"]["friction"] if row["slick"] else normal
            for start in range(0, 56, 14):
                data.ctrl[:] = row["ctrl"][start:start+14]
                mj.mj_step(model, data)
            mj.mj_forward(model, data)
            target = rows[tick + 1]
            if abs(data.time - target["time"]) > 1e-8:
                raise ValueError("Native time mismatch")
            delta = errors(data.qpos, data.qvel, target)
            for key, value in delta.items():
                maxima[key] = max(maxima.get(key, 0), value)
            if first_difference is None and any(delta.values()):
                first_difference = tick + 1
        return {"firstNonzeroErrorTick": first_difference, "maximumAbsoluteErrors": maxima}
    finally:
        model.geom_friction[geoms, 0] = normal


def native_check(mj, cases):
    version = mj.mj_versionString()
    if version != "3.5.1":
        raise ValueError(f"Matching native engine 3.5.1 required, found {version}")
    model = mj.MjModel.from_xml_path(str(ARTIFACTS / "rl" / SCENE))
    trials = read(ARTIFACTS / "trials.json")
    results = {}
    for key in CASES:
        trial = trials[key]["original"]
        if trial["traceHash"] != cases[key]["traceHash"]:
            raise ValueError("Reference changed during audit")
        results[key] = {
            "sequential": native_tape(mj, model, trial, False),
            "restored": native_tape(mj, model, trial, True),
        }
    return {"engine": version, "binding": mj.__version__, "cases": results}


def report(native=False):
    files = check_files()
    if native and not importlib.util.find_spec("mujoco"):
        raise RuntimeError("Native probe requires Python bindings for MuJoCo 3.5.1")
    probe = subprocess.run(["node", "backend/runtime_probe.mjs"], check=True, cwd=ROOT,
                           stdout=subprocess.PIPE, text=True, timeout=180)
    wasm = json.loads(probe.stdout)
    result = {
        "scope": "Open-loop physics tape only. No controller feedback or hardware measurements.",
        "provenance": "Digests checked against local locks. Source build not independently reproduced.",
        "inputs": files,
        "wasm": wasm,
        "native": None,
    }
    if native:
        import mujoco
        result["native"] = native_check(mujoco, wasm["cases"])
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--contacts", action="store_true", help="compare tilt events to non-sole floor contacts")
    group.add_argument("--native", action="store_true", help="also compare native MuJoCo 3.5.1")
    args = parser.parse_args()
    if args.contacts:
        check_files()
        subprocess.run(["node", "backend/runtime_probe.mjs", "--contacts"], check=True, cwd=ROOT)
    else:
        print(json.dumps(report(args.native), indent=2, allow_nan=False))
