# Private delivery and rollback

The lab can run offline with no external deployment. The delivery gate checks a local build tree on Linux with Python 3.11 or later. The robot assets remain subject to [the licensing review](../THIRD_PARTY_NOTICES.md). Keep packaged files and container images private.

## Check a build

Run these commands from the repository root after preparing the pinned assets.

```sh
npm run build
node tests/archive.mjs
npm run delivery:check
```

The archive test checks the simulation records and reference outcomes. The delivery check builds a temporary package, verifies it, prints JSON with the total file count, bytes and manifest SHA-256, then removes the temporary package. Byte totals include each identity and compressed representation. These are disk sizes, independent of how many files a browser requests.

## Preserve an exact candidate

Choose an unused directory for each build. Staging refuses to overwrite a previous package.

```sh
python3 -B -m backend.delivery stage dist .artifacts/local-release
python3 -B -m backend.delivery verify .artifacts/local-release
```

Keep the source revision, test results, container image ID when available and the printed manifest digest together. The manifest contains byte sizes and SHA-256 values in stable path order. It omits build host and timestamp. Compare the digest with a trusted copy before reuse. A package and manifest replaced together can agree, so the digest alone cannot establish authorship. The manifest covers served assets only. Keep the original server and runtime image for rollback.

## What goes into the image

- [The assembler](../backend/delivery.py) shares its entry-point list with [the server](../backend/serve.py). It reads the current demo's JSON metadata without executing JavaScript. An episode file is needed if any of its blocks are absent from the inline set. Screenshots, unrelated files and stale episode IDs never enter the image.
- Staging checks decoded recording blocks against their IDs and checks each decompressed HTTP sidecar against its original. Verification rejects additional files in the staged asset tree, symlinks, missing inputs and changed bytes. The current build has seven public entry files, five gzip representations and 112 deferred episodes. The list is derived again for every build.
- [The container](../Dockerfile) runs as UID 65534. It verifies the package at startup before binding port 8765. The ongoing health check confirms that essential live files can be opened. Hash verification happens at startup to avoid re-reading the entire archive on each probe. The ordinary development server continues to read the working build directly.

CI compares the SHA-256 of the container manifest to the independently staged build after the health and user checks pass. The job summary retains the source revision and digest. It uploads no packaged assets.

If the gate fails, retain the failed output for diagnosis, stop promotion, and verify the last known good private package against its saved digest. Use the corresponding earlier image and repeat the health and browser checks. Investigate the failing path before building a new candidate. Never rewrite an old receipt to accept changed bytes.

[The delivery tests](../tests/test_delivery.py) use synthetic assets for reproducibility, filtering, broken sidecars, corrupt blocks, path validation and mutation checks. No network service or robot assets are needed for these tests.
