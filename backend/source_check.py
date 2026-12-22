"""Inspect versioned source before a private handoff. Does not authorize publication."""

import hashlib
import json
import re
import subprocess
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
PRIVATE_DIRS = {
    ".artifacts", ".aws", ".codex", ".local-git", ".pomeranian", ".ssh",
    "dist", "node_modules", "__pycache__",
}
PRIVATE_FILES = {".npmrc", "mujoco.js", "tensors.json", "live.html", "demo.html"}
PRIVATE_TYPES = {".pem", ".key", ".p12", ".onnx", ".stl", ".wasm", ".xml", ".pyc", ".glb"}
BINARY = {
    "docs/images/factory.png": b"\x89PNG\r\n",
    "docs/images/motors.png": b"\x89PNG\r\n",
    "docs/images/paths.png": b"\x89PNG\r\n",
    "docs/images/rollout.png": b"\x89PNG\r\n",
}
# Markers only. Do not print the matched data into CI logs.
CREDENTIAL = re.compile(
    rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----"
    rb"|\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b"
    rb"|\bnpm_[A-Za-z0-9]{36,}\b"
)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def restricted_digests():
    robot = json.loads((ROOT / "backend/assets.lock.json").read_bytes())
    runtime = json.loads((ROOT / "backend/runtime.lock.json").read_bytes())
    # Apache licenses can separately accompany vendored code.
    digests = {digest for path, digest in robot["sha256"].items() if path != "LICENSE"}
    return digests | {digest for _, digest in runtime.values()}


def check_name(name, mode):
    path = PurePosixPath(name.lower())
    if mode not in {"100644", "100755"}:
        raise ValueError("linked or non-regular file")
    if (PRIVATE_DIRS.intersection(path.parts) or path.name in PRIVATE_FILES
            or path.suffix in PRIVATE_TYPES or path.name == ".env"
            or path.name.startswith(".env.") and path.name != ".env.example"):
        raise ValueError("private or generated path")


def check_data(data, restricted):
    if hashlib.sha256(data).hexdigest() in restricted:
        raise ValueError("exact copy of an external simulation input")
    if CREDENTIAL.search(data):
        raise ValueError("possible credential")
    if b"window.robotFiles=" + b"{" in data and b"window.trials=" in data:
        raise ValueError("generated lab page")
    return data[:6] if b"\0" in data else None


def scan():
    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise ValueError("Source review requires the complete branch history")
    # Include staged files without writing a synthetic tree. Walk each parent
    # tree so a sensitive path cannot hide behind a reused object ID.
    revisions = git("rev-list", "HEAD").decode().splitlines()
    seen = {}
    restricted = restricted_digests()
    allowed = BINARY.copy()
    for row in (ROOT / "frontend/fonts/SHA256SUMS").read_text().splitlines():
        _, filename = row.split()
        allowed["frontend/fonts/" + filename] = b"wOF2"
    for revision in ["index", *revisions]:
        entries = (git("ls-files", "--stage", "-z") if revision == "index"
                   else git("ls-tree", "-rz", revision))
        for entry in entries.split(b"\0"):
            if not entry:
                continue
            metadata, raw = entry.split(b"\t", 1)
            name = raw.decode()
            mode, kind, ref = metadata.decode().split()
            if revision == "index":
                if ref != "0":
                    raise ValueError("Resolve index conflicts before checking source")
                ref = kind
            try:
                check_name(name, mode)
                if ref not in seen:
                    seen[ref] = check_data(git("cat-file", "blob", ref), restricted)
                prefix = seen[ref]
                if prefix and (name not in allowed or not prefix.startswith(allowed[name])):
                    raise ValueError("unexpected binary")
            except ValueError as exc:
                raise ValueError(f"{revision} {name!r}: {exc}") from exc
    return {"head": revisions[0], "commits": len(revisions), "unique_blobs": len(seen),
            "checked_input_digests": len(restricted), "publication_authorized": False}


if __name__ == "__main__":
    print(json.dumps(scan()))
