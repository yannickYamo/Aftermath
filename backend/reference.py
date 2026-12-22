"""Generate Microduck CPU vectors: python backend/reference.py walk.onnx > vectors.json"""
import argparse
from collections import deque
from contextlib import redirect_stdout
import hashlib
import json
from pathlib import Path
import sys
from unittest.mock import patch

RL = Path(__file__).resolve().parents[1] / ".artifacts/rl"
ROBOT = RL / "src/mjlab_microduck/robot/microduck"
SCRIPT = RL / "scripts/infer_policy.py"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def step_targets(mj, model, data, queue, target):
    """Keep delay in 5 ms physics steps, including nonmultiples of a decision."""
    for _ in range(4):
        queue.append(target)
        data.ctrl[:] = queue.popleft()
        mj.mj_step(model, data)


def generate(path, vx=.2, lag_steps=4):
    import mujoco as mj
    import onnxruntime as ort
    ort.disable_telemetry_events()

    lock = json.loads(Path(__file__).with_name("assets.lock.json").read_text())
    for name, expected in lock["sha256"].items():
        if digest(RL / name) != expected:
            raise ValueError(f"Asset mismatch: {name}")
    sys.path.insert(0, str(SCRIPT.parent))
    from infer_policy import PolicyInference, DEFAULT_POSE

    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    inputs, outputs = session.get_inputs(), session.get_outputs()
    if len(inputs) != 1 or len(outputs) != 1 or len(inputs[0].shape) != 2:
        raise ValueError("Expected one batched observation and one action output")
    width = inputs[0].shape[1]
    if width not in (51, 61) or outputs[0].shape[-1] != 14:
        raise ValueError("Expected 51 or 61 observations and 14 actions")
    model = mj.MjModel.from_xml_path(str(ROBOT / "scene_backlash.xml"))
    model.opt.timestep = 0.005
    data = mj.MjData(model)
    # Use the same CPU session for shape inspection and upstream inference.
    with patch.object(ort, "InferenceSession", return_value=session):
        policy = PolicyInference(model, data, walking_onnx_path=str(path),
                                 action_scale=1.0, use_projected_gravity=True,
                                 new_cmd_obs=width == 61)
    root = policy._trunk_qpos_adr
    data.qpos[root:root + 7] = [0, 0, .125, 1, 0, 0, 0]
    data.qpos[policy.joint_qpos_indices] = DEFAULT_POSE[:model.nu]
    data.ctrl[:] = policy.default_pose
    mj.mj_forward(model, data)
    queue = deque(data.ctrl.copy() for _ in range(lag_steps))
    policy.vel_cmd[0] = vx
    policy._update_command()
    vectors = []
    for tick in range(10):
        obs = policy.get_observations()
        if obs.shape != (width,):
            raise ValueError(f"Observation mismatch at tick {tick}")
        action = policy.infer()
        if action.shape != (14,):
            raise ValueError(f"Action mismatch at tick {tick}")
        vectors.append(dict(tick=tick, time=data.time, obs=obs.tolist(),
                            action=action.tolist()))
        policy.apply_action(action)
        step_targets(mj, model, data, queue, data.ctrl.copy())
        mj.mj_forward(model, data)
    files = {str(p.relative_to(ROBOT)): digest(p)
             for p in sorted(ROBOT.rglob("*")) if p.is_file()}
    return dict(schema="microduck-reference-v1", mujoco=mj.__version__,
                onnxruntime=ort.__version__, provider="CPUExecutionProvider",
                model_sha256=hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest(),
                files=files, policy_sha256=digest(path), script_sha256=digest(SCRIPT),
                joints=[model.joint(int(i)).name for i in model.actuator_trnid[:, 0]],
                width=width, projected_gravity=True, vx=vx, lag_steps=lag_steps, action_scale=1,
                timestep=.005, substeps=4, vectors=vectors)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("policy", type=Path)
    parser.add_argument("--vx", type=float, default=.2)
    parser.add_argument("--lag-steps", type=int, choices=range(9), default=4)
    args = parser.parse_args()
    with redirect_stdout(sys.stderr):
        result = generate(args.policy, args.vx, args.lag_steps)
    print(json.dumps(result, allow_nan=False))
