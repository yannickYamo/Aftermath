"""Materialize only hash-locked Microduck assets for private local builds."""
import hashlib
import json
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / ".artifacts/rl"
LOCK = json.loads((ROOT / "backend/assets.lock.json").read_text())


def prepare():
    runtime = json.loads((ROOT / "backend/runtime.lock.json").read_text())
    for path, (url, expected) in runtime.items():
        target = ROOT / ".artifacts" / path
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            with urllib.request.urlopen(url, timeout=60) as response:
                data = response.read()
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError(f"Digest mismatch: {path}")
            target.write_bytes(data)
        if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Digest mismatch: {path}")
    for path, expected in LOCK["sha256"].items():
        target = DEST / path
        if target.exists():
            data = target.read_bytes()
        else:
            url = f"https://raw.githubusercontent.com/pollen-robotics/microduck_rl/{LOCK['revision']}/{path}"
            with urllib.request.urlopen(url, timeout=40) as response:
                data = response.read()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"Digest mismatch: {path}")
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)


if __name__ == "__main__":
    prepare()
