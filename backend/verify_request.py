"""Audit private request triplets independently of the JavaScript scorer.

The report pins each entire triplet by SHA-256. The optional CPU graph check
uses effective requests, while the sensor check uses the supervisor proposal.
This does not re-integrate the MuJoCo trajectory.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[1]
END = 300
ARMS = ("original", "control", "alternative")


def read(name):
    return json.loads((ROOT / name).read_bytes())


def f32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


def trigger(rows, cohort, last_eligible):
    proposals = [r["obs"][48] for r in rows[:END]]
    if cohort == "discovery":
        # Selection used the entire original tape, including the last request.
        for tick in reversed(range(END)):
            if proposals[tick] != 0:
                return tick + 1 if tick + 1 < END else None
        return 0
    if cohort != "prospective":
        raise ValueError("Unknown cohort")
    return next((t for t in range(last_eligible + 1) if proposals[t] == 0), None)


def score(rows):
    if len(rows) != END + 1:
        raise ValueError("Incomplete trial")
    dwell = 0
    onset = None
    for tick, r in enumerate(rows):
        tilt = r["tilt"]
        if r["tick"] != tick or not 0 <= tilt <= math.pi:
            raise ValueError("Invalid tick or tilt")
        dwell = dwell + 1 if tilt >= 1.2 else 0
        if dwell == 5 and onset is None:
            onset = tick - 4
    x = rows[-1]["qpos"][0] - rows[0]["qpos"][0]
    y = rows[-1]["qpos"][1]
    if not math.isfinite(x + y):
        raise ValueError("Invalid endpoint")
    return dict(fallAt=onset, x=x, y=y, success=onset is None and x >= .45 and abs(y) < .2)


def effective_inputs(arm, identity, fork):
    record = arm["record"]
    rows, issued = record["rows"], arm["issued"]
    if (record["scenario"] != "delay" or record["identity"] != identity or
            record["end"] != "horizon" or len(rows) != END + 1 or len(issued) != END):
        raise ValueError("Unexpected experiment identity or horizon")
    bias, tilt_gain, rate_gain = identity["weights"]
    speed = identity["command"][0]
    vectors = []
    previous = [0.] * 14
    for tick, row in enumerate(rows):
        lag = identity["lagTicks"] if identity["at"] <= tick < END else 0
        if (row["lag"] != lag or row["force"] != 0 or row["slick"] or
                not abs(row["time"] - tick / 50) < 1e-8):
            raise ValueError(f"Wrong disturbance or clock at {tick}")
        q = row["qpos"][3:7]
        if (not abs(math.hypot(*q) - 1) < 1e-10 or
                not abs(math.cos(row["tilt"]) - (1 - 2 * (q[1]**2 + q[2]**2))) < 1e-10):
            raise ValueError(f"Tilt disagrees with trunk at {tick}")
        obs = row["obs"]
        sample = list(map(f32, rows[tick - lag]["sensed"]))
        angle = math.acos(max(-1., min(1., -sample[5])))
        k = bias - tilt_gain * angle - rate_gain * math.hypot(*sample[:3])
        proposal = f32(speed * max(0., min(1., k)))
        if (len(sample) != 34 or not all(map(math.isfinite, sample))
                or obs != sample + previous + [proposal] + [0.] * 12):
            raise ValueError(f"Observation or proposal mismatch at {tick}")
        if tick == END:
            if "action" in row or "ctrl" in row:
                raise ValueError("Terminal action")
            break
        requested = f32(speed) if fork is not None and tick >= fork else proposal
        if issued[tick] != requested:
            raise ValueError(f"Unexpected issued request at {tick}")
        vectors.append(obs[:48] + [requested] + obs[49:])
        previous = row["action"]
        if len(previous) != 14 or not all(map(math.isfinite, previous)):
            raise ValueError(f"Invalid action at {tick}")
    return vectors


def changes(original, alternative, fork):
    if fork is None:
        if original != alternative:
            raise ValueError("Changed no-trigger alternative")
        return dict(first=None, action=None, target=None)
    a, b = original["record"]["rows"], alternative["record"]["rows"]
    if a[:fork] != b[:fork]:
        raise ValueError("Different prefix")
    # The action is computed from this sample. The queue still applies the
    # previous target over the four substeps at the intervention tick.
    if ({k: v for k, v in a[fork].items() if k != "action"} !=
            {k: v for k, v in b[fork].items() if k != "action"}):
        raise ValueError("Changed state or proposal at fork")

    def first(*keys):
        return next((t for t, (x, y) in enumerate(zip(a, b, strict=True))
                     if any(x.get(k) != y.get(k) for k in keys)), None)

    action, target, motion = first("action"), first("ctrl"), first("qpos", "qvel")
    if action != fork or target != fork + 1 or motion is None or motion <= target:
        raise ValueError("Missing or out-of-order response")
    for tick in range(fork + 1, motion):
        for key in ("act", "warm", "sensed", "xpos", "xquat", "tilt"):
            if a[tick][key] != b[tick][key]:
                raise ValueError(f"Unexpected change in {key} before motion")
    return dict(first=motion, action=action, target=target)


class GraphCheck:
    def __init__(self, policy_digest):
        import numpy as np
        import onnxruntime as ort
        if __package__:
            from .signals import check_signals, contract
        else:
            from signals import check_signals, contract
        self.np, self.signals, self.contract = np, check_signals, contract(ROOT)
        policy = (ROOT / ".artifacts/velstand.onnx").read_bytes()
        if sha256(policy).hexdigest() != policy_digest:
            raise ValueError("Unexpected ONNX graph")
        ort.disable_telemetry_events()
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        self.session = ort.InferenceSession(policy, options, providers=["CPUExecutionProvider"])
        self.key = self.session.get_inputs()[0].name
        self.count, self.maximum = 0, 0.
        self.distinct = set()
        self.overrides = 0

    def check(self, record, vectors):
        self.signals(record, *self.contract)
        np = self.np
        expected = np.array([r["action"] for r in record["rows"][:-1]])
        inputs = np.asarray(vectors, dtype=np.float32)
        result = np.concatenate([self.session.run(None, {self.key: v[None]})[0] for v in inputs])
        np.testing.assert_allclose(result, expected, rtol=1e-5, atol=1e-5, equal_nan=False)
        self.maximum = max(self.maximum, float(np.max(np.abs(result - expected))))
        self.count += len(inputs)
        self.distinct.update(map(tuple, vectors))
        self.overrides += sum(v[48] != r["obs"][48]
                              for v, r in zip(vectors, record["rows"][:-1], strict=True))


def audit(triplet, entry, plan, identity, graph=None):
    if triplet["original"] != triplet["control"]:
        raise ValueError("Unchanged control mismatch")
    cohort = entry["cohort"]
    fork = trigger(triplet["original"]["record"]["rows"], cohort, plan["lastEligibleTick"])
    if (triplet["cohort"], triplet["at"], triplet["fork"]) != (cohort, entry["at"], fork):
        raise ValueError("Triplet mismatch")
    if entry["fork"] != fork:
        raise ValueError("Trigger mismatch")
    for arm in ARMS:
        run = triplet[arm]
        record = run["record"]
        vectors = effective_inputs(run, identity, fork if arm == "alternative" else None)
        expected = dict(traceHash=record["traceHash"], **score(record["rows"]))
        if any(entry[arm][k] != v for k, v in expected.items()):
            raise ValueError(f"{arm} outcome mismatch")
        if graph:
            graph.check(record, vectors)
    response = changes(triplet["original"], triplet["alternative"], fork)
    onset, other = entry["original"]["fallAt"], entry["alternative"]["fallAt"]
    response["fallShiftTicks"] = None if None in (onset, other) else other - onset
    response["tiltAtForkRad"] = (None if fork is None else
                                 triplet["original"]["record"]["rows"][fork]["tilt"])
    if any(entry[k] != v for k, v in response.items()):
        raise ValueError("Response timing mismatch")


def summary(rows, bootstrap=None):
    """Recompute signed pair differences before resampling complete pairs."""
    n = len(rows)
    totals = dict(n=n, triggered=sum(r["fork"] is not None for r in rows))
    draws = []
    if bootstrap:
        state = bootstrap["bootstrapSeed"]
        for _ in range(bootstrap["draws"]):
            indices = []
            for _ in range(n):
                state = (state * 1664525 + 1013904223) % 2**32
                indices.append(state * n // 2**32)
            draws.append(indices)
    for key, event in (("falls", lambda r: r["fallAt"] is not None),
                       ("completion", lambda r: r["success"])):
        a = [event(row["original"]) for row in rows]
        b = [event(row["alternative"]) for row in rows]
        delta = [y - x for x, y in zip(a, b, strict=True)]
        totals[key] = dict(original=sum(a), alternative=sum(b), added=delta.count(1),
                           removed=delta.count(-1), deltaPp=100 * sum(delta) / n)
        if draws:
            values = sorted(100 * sum(delta[i] for i in draw) / n for draw in draws)
            totals[key]["timingIntervalPp"] = [
                values[math.ceil(len(draws) * p) - 1] for p in (.025, .975)
            ]
    return totals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ort", action="store_true", help="Reconstruct sensors and run CPU ONNX")
    args = parser.parse_args()
    plan = read("experiments/request/plan.json")
    report = read("reports/requests.json")
    followup = read("reports/followup.json")
    assets = read("backend/assets.lock.json")
    policy = read("backend/runtime.lock.json")["velstand.onnx"][1]
    graph = GraphCheck(policy) if args.ort else None
    discovery = {p["at"]: p["fork"] for p in plan["discovery"]}
    frozen = {r["at"]: r["original"] for r in followup["rows"]
              if r["scenario"] == "delay" and r["role"] == "candidate"}
    schedule = ([("discovery", t) for t in discovery] +
                [("prospective", t) for t in plan["prospective"]])
    if (report["plan"] != plan or report["weights"] != followup["plan"]["weights"]["candidate"]
            or schedule != [(r["cohort"], r["at"]) for r in report["rows"]]):
        raise ValueError("Unmatched study plan, controller or schedule")
    for entry in report["rows"]:
        cohort, at = entry["cohort"], entry["at"]
        if cohort == "discovery" and (entry["fork"] != discovery[at]
                                      or entry["original"]["traceHash"] != frozen[at]):
            raise ValueError("Discovery case differs from locked trial")
        data = (ROOT / f".artifacts/requests/{cohort}-{at}.json").read_bytes()
        if sha256(data).hexdigest() != entry["artifactSha256"]:
            raise ValueError(f"Triplet digest mismatch at {at}")
        identity = dict(revision=assets["revision"], assets=assets["sha256"], policySHA256=policy,
                        width=61, engine="3.5.1", evaluator="velstand-js-1", lagSteps=4,
                        command=[plan["speedMps"], 0, 0], dt=.005, decimation=4, scale=1,
                        at=at, weights=followup["plan"]["weights"]["candidate"], **plan["settings"])
        audit(json.loads(data), entry, plan, identity, graph)
    split = len(discovery)
    if report["summary"] != dict(discovery=summary(report["rows"][:split]),
                                 prospective=summary(report["rows"][split:], plan)):
        raise ValueError("Counts or paired bootstrap mismatch")
    print(f"Verified {len(report['rows'])} request triplets including controls, timing and scores")
    if graph:
        print(f"CPU ONNX matched {graph.count} effective inputs ({len(graph.distinct)} distinct, "
              f"{graph.overrides} overridden), max absolute error {graph.maximum:.8g}")


if __name__ == "__main__":
    main()
