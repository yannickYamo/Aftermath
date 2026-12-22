# Should a new controller replace VelStand?

**Hold.** The candidate finished 48 of 81 moderate walks against 42 for VelStand. It also lost seven walks VelStand completed. Under combined disturbances both finished 19 of 20. The candidate gained one task and lost a different one. A comparison of aggregate rates alone would miss that regression.

Keep VelStand as the simulation default. Open the lost combined walk at **1.38 s** in the policy study and compare the requests at the same instant. In the separate follow-up, sensor lag accounted for all four additional falls. Inspect delayed observations before investing in a new supervisor. Any revised controller needs fresh development and evaluation timings. Neither schedule may be used for tuning.

## Use the report offline

From the checkout with Node 22.22.0, run the following commands. No model download, API key or network service is needed.

```sh
npm run release:check
npm run --silent release:report > review.json
```

The first command verifies the checked-in [report](../reports/release-decision.json) byte for byte. The second writes the same versioned JSON to stdout. Both commands check the frozen training record, study inputs, outcomes, paired intervals and stored follow-up controls before emitting a decision. An error exits nonzero. A valid **Hold** exits zero. Consumers must inspect the decision before routing a candidate to review.

To check the exact document a reviewer received, open **Compare policies → Release review → Download decision**. From the matching checkout, supply the downloaded file to the same verifier.

```sh
npm run release:check -- ~/Downloads/aftermath-release-decision-v1.json
```

The verifier compares bytes before reporting a decision. A reformatted file, changed result or different build can fail this check. The checkout is the trust anchor. This check provides no publisher authentication.

For an integration without npm, use the same generator directly.

```js
import { releaseReport } from './experiments/release-decision.js'

const report = JSON.parse(releaseReport())
if (report.version !== 1 || !['Hold', 'Review'].includes(report.decision))
  throw Error('Unrecognized release contract')

const study = report.studies.moderate
const combined = study.replays.find(row => row.scenario === 'combined')
if (combined) console.log('Replay at', combined.at / 50, 'seconds', combined.index)
if (report.decision === 'Hold') console.log(report.reasons.join(' '))
```

The [UI function](../frontend/release-decision.js) computes the same decision from bundled records. It reads the published confidence interval endpoints. The CLI reruns the frozen statistical analyses and checks those endpoints independently. Neither operation reruns physics.

## Version 1

| Field | Meaning |
|---|---|
| `decision`, `gates`, `reasons`, `recommendation` | The [moderate protocol](../experiments/recovery/README.md) requires all five gates to pass for **Review**. Review grants no automatic promotion. |
| `studies.moderate` | One clean walk and 80 disturbed tasks for each policy. All four controllers enter the comparator check. |
| `studies.followup` | Sixty disturbed tasks per policy on [different settings and timings](../experiments/recovery/followup.md). This evidence cannot override the moderate decision. |
| `n`, `base`, `candidate` | Paired task count and each policy's completion and fall counts. Completion requires at least 45 cm forward, less than 20 cm absolute lateral offset and no sustained tilt fall in six seconds. |
| `wins`, `losses`, `slices`, `worst` | Tasks gained or lost against VelStand, counts by condition and all conditions tied for lowest completion rate for each policy. |
| `interval` | Candidate minus baseline completion in percentage points on disturbed tasks only. The 95% percentile interval resamples the 20 onset blocks 10,000 times. `n` is 80 or 60 tasks. This describes timing variation within simulation. |
| `controls` | `total` counts evaluated episodes across all policies. Follow-up records contain 180 matching unchanged-repeat digests. Moderate records have 324 episodes without stored repeat digests, so `matched` is null. |
| `replays` | One entry per loss. Store study, scenario and 50 Hz onset tick as the case key. In this build `index` opens the baseline and `trial(index).cell.partner` identifies its candidate in [studies.js](../frontend/studies.js). Resolve indices anew after updating builds. |

Both policies run from reset and can diverge before the disturbance. A lost task signals a regression to investigate. Establishing its cause requires a separate experiment with an identical prefix and a matched unchanged rerun. Sticky floor and moving platform remain exploratory and do not affect these locked counts.
