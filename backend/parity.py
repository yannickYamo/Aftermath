"""Compare actions on identical recorded policy inputs. No trajectory assumptions."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from signals import check_signals, contract

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--ort", action="store_true", help="Also check the original graph with ONNX Runtime")
args = parser.parse_args()
trials = json.loads((root/".artifacts/trials.json").read_text())
policy = root/".artifacts/velstand.onnx"
lock = json.loads((root/"backend/runtime.lock.json").read_text())
digest = lock["velstand.onnx"][1]
if hashlib.sha256(policy.read_bytes()).hexdigest() != digest:
    raise ValueError("Unmatched ONNX graph")
# Canonical JSON emitted by experiments/run.js from inspect() on the pinned graph.
tensor_file = root/".artifacts/tensors.json"
if hashlib.sha256(tensor_file.read_bytes()).hexdigest() != "6eba9587bb7ee2d63db9026b1785ade0abfa4daa87e3e131736b8831e9586756":
    raise ValueError("Unmatched VelStand tensors")
rows = []
home, driven = contract(root)
levels = json.loads((root / "reports/playground.json").read_text())["trials"]
cells = json.loads((root / "frontend/results.json").read_text())["cells"]
recovery = json.loads((root / "reports/recovery.json").read_text())
cells.extend(recovery["cells"])
followup = json.loads((root / "reports/followup.json").read_text())
for records, role in [(recovery["trials"], "policy"), (followup["rows"], "role")]:
    base = {(t["scenario"], t["at"]): t for t in records if t[role] == "base"}
    for t in records:
        if t[role] == "candidate" and not t["success"]:
            paired = base[t["scenario"], t["at"]]
            if paired["success"]:
                cells.extend((paired, t))
runs = [trials["clean"]["original"]]
if runs[0]["scenario"] != "clean" or len(levels) != 12:
    raise ValueError("Missing baseline or playground comparisons")
for level in levels:
    run = trials[level["key"]]["original"]
    if (run["scenario"] != level["key"].split("-")[0]
            or run["traceHash"] != level["originalHash"]
            or run["identity"][level["field"]] != level["value"]):
        raise ValueError("Playground episode mismatch")
    runs.append(run)
pilot = trials["balance"]
if pilot["original"]["identity"]["forceN"] != 5 or pilot["original"]["identity"]["at"] != 147:
    raise ValueError("Unexpected balance replay")
runs.extend(pilot[role] for role in ("original", "control", "alternative"))
example, = [r for r in followup["rows"] if r["role"] == "base" and r["afterFall"] is not None]
for role, field in [("original", "original"), ("control", "control"), ("alternative", "clean")]:
    run = trials["recovery"][role]
    if run["traceHash"] != example[field]:
        raise ValueError("Unexpected recovery replay")
    runs.append(run)
if len(cells) < 35 or len(trials["map"]) != len(cells):
    raise ValueError("Missing reference episodes")
for cell, run in zip(cells, trials["map"], strict=True):
    if cell["scenario"] != run["scenario"] or cell["at"] != run["identity"]["at"]:
        raise ValueError("Map episode mismatch")
    trace_hash = cell.get("traceHash") or cell.get("original")
    if trace_hash and trace_hash != run["traceHash"]:
        raise ValueError("Controller trace mismatch")
    runs.append(run)
for run in runs:
    key = run["scenario"]
    identity = run["identity"]
    if (identity["policySHA256"] != digest or identity["width"] != 61
            or len(run["rows"]) != 301):
        raise ValueError(f"Wrong policy or incomplete {key} recording")
    check_signals(run, home, driven)
    previous = [0.0]*14
    for tick, row in enumerate(run["rows"][:-1]):
        if (row["tick"] != tick or row["obs"][34:48] != previous
                or len(row["action"]) != 14 or len(row["obs"]) != 61):
            raise ValueError(f"Observation contract at {key} tick {tick}")
        previous = row["action"]
        rows.append(row)
inputs = np.array([row["obs"] for row in rows], dtype=np.float32)
print(f"Signals passed for {len(runs)} episodes, {len(np.unique(inputs, axis=0))} distinct inputs")
expected = np.array([row["action"] for row in rows], dtype=np.float32)
if not np.isfinite(inputs).all() or not np.isfinite(expected).all():
    raise ValueError("Nonfinite recording")
t = {k: np.array(v, dtype=np.float32) for k, v in json.loads(tensor_file.read_text()).items()}
x = (inputs - t["obs_normalizer._mean"]) / t["onnx::Div_24"]
for i in range(0,7,2):
    x = x @ t[f"mlp.{i}.weight"].reshape(-1,x.shape[1]).T + t[f"mlp.{i}.bias"]
    if i != 6:
        x[x < 0] = np.expm1(x[x < 0])


def check(name, result):
    if result.shape != expected.shape or not np.isfinite(result).all():
        raise ValueError("Invalid predictions")
    error = float(np.max(np.abs(result-expected)))
    print(f"{name} over {len(rows)} vectors, max absolute error {error:.8g}")
    np.testing.assert_allclose(result, expected, rtol=1e-5, atol=1e-5)


check("NumPy", x)
if args.ort:
    import onnxruntime as ort
    ort.disable_telemetry_events()
    session = ort.InferenceSession(str(policy), providers=["CPUExecutionProvider"])
    check("ONNX Runtime", np.concatenate([session.run(None, {session.get_inputs()[0].name: obs[None]})[0] for obs in inputs]))
