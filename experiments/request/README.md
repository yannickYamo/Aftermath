# Reproduce the speed-request study

[Frozen protocol](protocol.md) · [Schedule](plan.json) · [Results](../../reports/requests.json) · [CSV](../../reports/requests.csv)

This experiment tests the last zero-speed sequence in five historical falls and the first zero-speed proposal at 20 new sensor-delay timings. It keeps the trained supervisor and the full physical model fixed. It runs with no external inference service, training or physical device.

## Repeat the analysis

Use the project root, Linux x64, Node 22.22.0 and Python 3.12. The [project setup](../../README.md#build-locally) installs the JS packages and fetches pinned research assets. Keep these local. A prepared checkout can run offline. Allow about 162 MiB for the 25 private triplets in addition to the normal build. Avoid two simultaneous request runs in the same working directory.

```sh
npm test
npm run request:check
npm run build
```

The check command independently regenerates all 75 simulations from reset, compares the result object including hashes to the committed report, checks both derived files, rejects eight mutated copies and runs the standard-library Python verifier. Full regeneration took place twice on this machine. Each case contributed once to the analysis. Source hashes intentionally fail on an edited runner. Preserve the original checkout to reproduce the original study. For an intentional new experiment, use a separate plan, schedule, report and test fixtures.

The optional CPU check reconstructs the observation and motion contract and evaluates the original ONNX graph. With a local environment containing NumPy 2.5.4 and ONNX Runtime 1.31.1, run

```sh
python3 -B backend/verify_request.py --ort
```

Expected results are 25 verified triplets and 22,500 matching effective inputs, 3,464 distinct. The 430 substitutions include all issued requests from each trigger through tick 299. Compare actions with absolute and relative tolerances of 1e-5. The local maximum absolute difference was 3.3378601e-06. This check does not integrate physics again.

Use `npm run request:run` only to create or deliberately regenerate the study products. It replaces the result JSON, CSV and curves. Prefer `request:check` for verification because it leaves committed evidence untouched. Neither command rewrites the frozen training, moderate or follow-up reports.

## Evidence map

| Question | Primary artifact | How to read it |
|---|---|---|
| Which data informed the choice? | [Historical study](../../reports/followup.json) | Join baseline successes to candidate falls on delay and onset. These five selection outcomes were already known. |
| What was fixed first? | [Protocol](protocol.md) and [plan](plan.json) | Commit 9a776d2 predates the intervention results. This is a local protocol, with no public registration. |
| What actually entered VelStand? | [Runner](run.js) and [gate](study.js) | The native row contains the proposal. Substitute the recorded issued value at zero-based slot 48 in a copy before inference. |
| What happened in every trial? | [Ledger](../../reports/requests.csv) | Times are integer control ticks. Divide by 50 for seconds. Distances are in metres. Blank timing cells mean no event, never tick zero. Success is coded 1 or 0. |
| How are private records bound? | [Manifest](../../reports/requests.json) | The raw triplet SHA-256 includes all three arms, proposals and issued tapes. Per-record hashes bind simulator records only. |
| Which readings are shown in the app? | [Curves](../../reports/request-curves.json) | Five historical cases, both issued series and both raw trunk tilts. The display converts to cm/s and degrees. |
| What was independently recomputed? | [Python verifier](../../backend/verify_request.py) | Rebuild the trigger, timing, scores and intervals from the private data. Optional graph evaluation uses the original ONNX file. |
| How do we detect broken results? | [JS tests](../../tests/request.test.js), [altered triplets](../../tests/request-audit.mjs), [Python fixtures](../../tests/test_request.py) | Include exact zero, late trigger, corrupted control, mismatched state, false command, and missing or duplicated trials. |

## Private trace format

A file named `.artifacts/requests/<cohort>-<at>.json` contains the cohort, lag onset tick, fork tick or null, and three arms named original, control and alternative. Each arm contains a native record plus 300 issued speed values. The native record has scenario, identity, 301 rows, horizon termination and trace hash. Wall-clock latency is excluded. Each row includes generalized state, warm starts, sensor sample, body transforms, tilt, proposal, previous actions, disturbance flags and contact coefficients. Decision rows also contain 14 actions and 56 target values covering four integration substeps. The initial state, preceding actions and sensor rows reconstruct the queues. No stochastic physics draws are made.

The order of fields and number serialization are part of the archived byte digest. The Python verifier hashes the raw bytes. When a trigger is absent the third run is an unchanged repeat. When a trigger exists, the effective input replaces the supervisor proposal through the last decision, even if subsequent proposals would differ. The recorded proposal continues to depend on the new motion. An alternative arm detached from its issued tape is incomplete. Use this verifier for these triplets and the ordinary trace auditor for playground exports.

The original input plan retains 5 N and 0.30 in inactive fields for identity matching. The sole active disturbance is lag. It persists from its onset to the last issued decision. Onset labels refer to the first sample of a confirmed five-sample tilt excursion. The prospective trigger never reads that label. A rule that sees the final zero sequence in advance could not be used as an online controller.

## Read the results in the app

Open **Compare policies → See New fall with 60 ms lag → What if New kept asking for 20 cm/s?**. Select **Override**, **Motion split** and **Fall onset** or use the arrow keys. Close to return to the selected controller and paused time. The same link appears on all five qualifying walks under **Inspect 19 lost walks**. Both arms use New and the recorded 60 ms delay. These plots display completed offline simulations in both application modes. The surrounding policy review may run live and compares Base with New from reset.


## Verification record

On that build, 141 JavaScript tests and 13 Python tests passed. The simulation build, worker, offline archive, response reference, drift, claims, runtime and contact checks completed. The first combined verification process ended with status 143 during the build. We reran the build and every remaining step separately with successful exits. The numerical request replication is a separate check. No changed model or training run was needed.

The final [KPI table](../../reports/readiness.md) continues to hold the candidate. The 60-second visitor study has no scored cohort.

## Boundaries

These results depend on one learned weight vector, a single model, a short trial horizon, the 60 ms delay and a deterministic initial pose. The two schedules differ in trigger and exposure duration. Neither establishes a general rate of successful recovery. No hardware, user or deployment conclusions follow. Keep the entire evidence set private under [the project notices](../../THIRD_PARTY_NOTICES.md).
