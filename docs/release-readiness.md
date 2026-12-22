# Release readiness

The [source repository](https://github.com/yannickYamo/Aftermath) is public under the [MIT License](../LICENSE). Generated lab pages, container images and hosted demos require separate review. A controller verdict concerns simulated walks only.

## Inspect a candidate locally

Run from a clean, full checkout on Linux with Git, Node 22.22.0 and Python 3.12. The following creates a private source archive of the committed revision and prints its digest. It stops if the tree has pending changes or the archive already exists.

```sh
(
  set -euC
  changes=$(git status --porcelain)
  test -z "$changes"
  npm run source:check
  (cd frontend/fonts && sha256sum --check SHA256SUMS)
  rev=$(git rev-parse --verify HEAD)
  mkdir -p .artifacts
  archive=".artifacts/aftermath-source-$rev.tar"
  git archive --format=tar --prefix=Aftermath/ "$rev" > "$archive"
  sha256sum "$archive"
)
```

The check scans the Git index and every ancestor of HEAD for private paths, common credential markers, generated pages, unexpected binaries and exact copies of locked simulator inputs. Review other refs separately if sharing them. Manually inspect tracked reports, the paper, font notices, commit metadata and any transformed or embedded assets. This scan cannot establish provenance or detect every secret. Never package the working directory.

## Conditions for release

1. Review the sources and evidence for publication. Include the [MIT License](../LICENSE). Keep the [dependency notices](../THIRD_PARTY_NOTICES.md) with the source.
2. Reproduce the [CI checks](../.github/workflows/check.yml) from a fresh checkout. Confirm downloads against both input locks, reproduce reports, exercise the browser journeys, and match the non-root image manifest to the tested build. Record the commit, commands, failures and artifact digests. CI performs verification only.
3. For any distribution of generated HTML, images or runtime bundles, resolve mesh and policy terms, extracted weights, WASM provenance, bundled notices and image base review separately. Keep these artifacts local while review is open.
4. Obtain explicit approval for the exact destination and revision. Retain the previous verified revision and manifest for rollback.
