"""Assemble and verify a private, content-addressed build of the lab."""

import argparse
import base64
import gzip
import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path

from backend import serve


def require(valid, reason):
    if not valid:
        raise ValueError(reason)


def read_asset(root, name):
    # Use the same link-safe descriptor handling as the HTTP server.
    stream, _ = serve.open_asset(root, name)
    with stream:
        return stream.read()


def validate_blocks(payload, expected):
    """Check the uncompressed recording bytes against the encoder's block IDs."""
    require(isinstance(payload, dict) and set(payload) == expected, "Wrong episode block inventory")
    for block, encoded in payload.items():
        raw = gzip.decompress(base64.b64decode(encoded, validate=True))
        require(hashlib.sha256(raw).hexdigest() == block, "Recording block digest mismatch")


def inventory(source):
    """Derive routes from the current demo, never from an old directory listing."""
    html = read_asset(source, "demo.html").decode("utf-8")
    marker = ";window.trials="
    data, end = json.JSONDecoder().raw_decode(html, html.index(marker) + len(marker))
    require(html[end] == ";" and data["onDemand"] is True, "Expected on-demand recording metadata")
    samples = data["samples"]
    require(
        samples and set(samples) == {run["id"] for run in data["runs"].values()},
        "Unreferenced or missing sample",
    )
    inline = set(data["blocks"])
    require(
        inline and inline <= {key for keys in samples.values() for key in keys},
        "Missing or unreferenced inline blocks",
    )
    validate_blocks(data["blocks"], inline)
    names = set(serve.PUBLIC) | {name + ".gz" for name in serve.COMPRESSIBLE}
    for sample, blocks in samples.items():
        require(re.fullmatch(r"[0-9a-f]{64}", sample) and blocks, "Invalid sample identity")
        # The browser fetches an entire episode when even one block is absent.
        if not set(blocks) <= inline:
            name = f"episodes/{sample}.json"
            validate_blocks(json.loads(read_asset(source, name)), set(blocks))
            names.add(name)
    return sorted(names)


def manifest(root):
    """Only staged builds must contain exactly the allowed paths."""
    names = inventory(root)
    paths = list(root.rglob("*"))
    require(not any(path.is_symlink() for path in paths), "Symbolic link in delivery")
    require(
        {path.relative_to(root).as_posix() for path in paths} == set(names) | {"episodes"},
        "Unexpected staged asset or directory",
    )
    files = {}
    for name in names:
        stream, info = serve.open_asset(root, name)
        with stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        files[name] = {"bytes": info.st_size, "sha256": digest}
        if name.endswith(".gz"):
            original = name.removesuffix(".gz")
            stream, _ = serve.open_asset(root, name)
            with stream, gzip.GzipFile(fileobj=stream) as decoded:
                unpacked = hashlib.file_digest(decoded, "sha256").hexdigest()
            require(
                unpacked == files[original]["sha256"], f"Stale gzip representation for {original}"
            )
    # No timestamps or host-specific paths in the release identifier.
    return (json.dumps({"version": 1, "files": files}, sort_keys=True, indent=2) + "\n").encode()


def stage(source, destination):
    """Never replace a prior release. Incomplete directories have no receipt."""
    names = inventory(source)
    destination.mkdir(parents=True, exist_ok=False)
    root = destination / "dist"
    (root / "episodes").mkdir(parents=True)
    for name in names:
        stream, _ = serve.open_asset(source, name)
        with stream, (root / name).open("xb") as out:
            shutil.copyfileobj(stream, out)
    receipt = manifest(root)
    (destination / "manifest.json").write_bytes(receipt)
    return receipt


def verify(destination):
    actual = manifest(destination / "dist")
    require(read_asset(destination, "manifest.json") == actual, "Delivery manifest mismatch")
    return actual


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("stage", "check"):
        cmd = commands.add_parser(name)
        cmd.add_argument("source", type=Path)
        if name == "stage":
            cmd.add_argument("destination", type=Path)
    commands.add_parser("verify").add_argument("destination", type=Path)
    commands.add_parser("serve")
    args = parser.parse_args()
    if args.command == "stage":
        receipt = stage(args.source, args.destination)
    elif args.command == "check":
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "release"
            stage(args.source, target)
            receipt = verify(target)
    else:
        root = Path(__file__).resolve().parents[1] if args.command == "serve" else args.destination
        receipt = verify(root)
    files = json.loads(receipt)["files"]
    print(
        json.dumps(
            {
                "operation": args.command,
                "files": len(files),
                "bytes": sum(row["bytes"] for row in files.values()),
                "manifest_sha256": hashlib.sha256(receipt).hexdigest(),
            }
        ),
        flush=True,
    )
    if args.command == "serve":
        serve.main(["--container"])


if __name__ == "__main__":
    main()
