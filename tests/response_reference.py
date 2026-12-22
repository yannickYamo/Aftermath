"""After npm run build, independently check the first-response report using Python's stdlib."""
import ast
import hashlib
import json
from pathlib import Path
import struct
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT / name).read_bytes())


def f32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


def contract():
    hashes = read("backend/assets.lock.json")["sha256"]

    def pinned(path):
        data = (ROOT / ".artifacts/rl" / path).read_bytes()
        if hashlib.sha256(data).hexdigest() != hashes[path]:
            raise ValueError(f"Changed reference file {path}")
        return data

    xml = pinned("src/mjlab_microduck/robot/microduck/robot_allcollisions_backlash.xml")
    motors = ElementTree.fromstring(xml).findall("./actuator/position")
    names = [m.attrib["joint"] for m in motors]
    source = ast.parse(pinned("scripts/infer_policy.py"))
    pose, = [n.value.args[0] for n in source.body if isinstance(n, ast.Assign)
             and isinstance(n.targets[0], ast.Name) and n.targets[0].id == "DEFAULT_POSE"]
    home = list(map(f32, ast.literal_eval(pose)))
    if (len(home) != 14 or len(set(names)) != 14 or names != read("frontend/joints.json")
            or names != [m.attrib["name"] for m in motors]):
        raise ValueError("Actuator order or home pose mismatch")
    return names, home


def reference(key, original, clean, names, home):
    cfg = original["identity"]
    if (cfg != clean["identity"] or clean["scenario"] != "clean" or cfg["scale"] != 1
            or cfg["lagSteps"] != 4 or cfg["decimation"] != 4 or cfg["dt"] != 0.005):
        raise ValueError(f"{key}: incompatible controller or comparison")
    a, b = original["rows"], clean["rows"]
    if len(a) != 301 or len(b) != 301:
        raise ValueError(f"{key}: incomplete comparison")

    # Tick 300 is a terminal state. No policy or motor update happens there.
    def first(select, count=300):
        return next(i for i in range(count) if select(a[i]) != select(b[i]))

    def largest(tick, field, count):
        return max(range(count), key=lambda j: abs(a[tick][field][j] - b[tick][field][j]))

    motion = first(lambda r: (r["qpos"], r["qvel"]), 301)
    sensed = first(lambda r: r["sensed"], 301)
    observation = first(lambda r: r["obs"][:34])
    action = first(lambda r: r["action"])
    target = first(lambda r: r["ctrl"])
    at = cfg["at"]
    lag = cfg["lagTicks"] if original["scenario"] == "delay" else 0
    expected = (2, 2, 0, 0, 1) if lag else (1, 1, 1, 1, 2)
    if tuple(t - at for t in (motion, sensed, observation, action, target)) != expected:
        raise ValueError(f"{key}: unexpected response order for this reference trial")

    axis = largest(observation, "obs", 3)
    joint = largest(action, "action", 14)
    sources = [observation - lag, observation]
    for rows, src in zip((a, b), sources, strict=True):
        if src < 0 or rows[observation]["obs"][:34] != list(map(f32, rows[src]["sensed"])):
            raise ValueError(f"{key}: wrong sensor sample")
        offsets = rows[action]["action"]
        applied = [f32(h + u) for h, u in zip(home, offsets, strict=True)]
        if rows[target]["ctrl"] != applied * 4:
            raise ValueError(f"{key}: wrong delayed target")

    return dict(originalHash=original["traceHash"], alternativeHash=clean["traceHash"],
                at=at, motion=motion, sensed=sensed, input=observation, action=action,
                target=target, joint=names[joint], axis=axis, sourceTicks=sources,
                gyro=[r[observation]["obs"][axis] for r in (a, b)],
                offset=[r[action]["action"][joint] for r in (a, b)],
                applied=[r[target]["ctrl"][joint] for r in (a, b)])


def main():
    names, home = contract()
    trials = read(".artifacts/trials.json")
    report = read("reports/responses.json")
    keys = set(trials) - {"map", "clean"}
    if len(keys) != 14 or not {"balance", "recovery"} <= keys or keys != set(report):
        raise ValueError("Expected all 12 playground settings and both balance examples")
    for key in sorted(keys):
        case = trials[key]
        clean = case.get("alternative", trials["clean"]["original"])
        expected = reference(key, case["original"], clean, names, home)
        if expected != report[key]:
            raise ValueError(f"{key}: response mismatch, expected {expected}")
    print("Verified 14 response sequences, observed sensor samples and queued motor targets")


if __name__ == "__main__":
    main()
