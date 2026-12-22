# Microduck evaluation

[View the KPI checks](reports/readiness.md). The new controller remains on hold in both the original moderate evaluation and the follow-up.

## Can someone follow the evidence to a decision?

Begin with a new visitor and a clean browser. Ask them to make Microduck fall, identify what changed in the replay and explain whether they would roll out the speed update. Avoid suggesting a menu. Record the time to the first correct explanation, the first action taken after the split, and whether they found a lost walk. Ask which controller was tested in each view. Count a mistaken attribution of a fleet result to the visitor's own rule as an error. Keep the existing 60-second target for explaining one controlled comparison. Measure release reasoning separately.

The [walk test](tests/walk-policy-path.mjs) verifies the original input tape, rule digest on five additional missions, full-study export and upgrade link. The [mission test](tests/mission-data.test.js) matches endpoints and outcomes across policy study and fleet. The [decision test](tests/decision-record.test.js) compares the downloadable page to the checked-in example and rejects inconsistent rehearsal histories. These prove application behavior. Human outcomes remain unmeasured.

## Development fleet

The [two preset rules](reports/rule-fleet.json) ran against Current with four conditions at 20 onsets. Every pair had two matching repeats, for 640 integrations across both comparisons. [CI](.github/workflows/check.yml) reruns the full experiment. [Unit tests](tests/rule-fleet.test.js) check schedule separation, rule identity, complete groups, unchanged repeats, endpoint precision and rejection of mislabeled outcomes.

Early slowdown added 12.5 percentage points of completion against Current. Its paired 95% bootstrap interval was +3.75 to +21.25 points. Five regressions still block advancement. Four occurred under pushes, one under lag. Gentler slowdown broke even with an interval of −5 to +5 points. It lost two previous finishes and gained two different ones. Neither preset introduced a fall. The interval resamples 20 matched onset blocks with replacement 10,000 times. Each block retains all four conditions. This measures sensitivity to the chosen timing mix. It does not measure between-robot variation, training randomness or hardware reliability.

## Engineering workspace

[Reproduce the decision](docs/engineering.md) · [Policy evidence](docs/policy-lab.md)

**Saved and live results.** The [fleet test](docs/engineering.md#replay-or-rerun) groups the 80 moderate missions by which controller finished. Both succeeded on 34, the update alone on 13, the current controller alone on seven and neither on 26. Only seven had a lost finish. Each group's examples are selectable. The same 80 missions remain in the denominator. No rerun adds a sample to the study.

Under earliest-first testing, the initial four moderate missions pass the rollout guard. At 20 of 80, five gains and one loss raise finishes from 7 to 11 and trigger rollback. Latest-first testing finds a different loss at 20 despite equal totals. Spreading the starts finds no losses until the full set. The follow-up stops at 3 of 60 with earliest first. These groups are nested selections from known outcomes. Reordering adds no independent evidence. [Timing sensitivity and paired results](docs/engineering.md#would-a-different-test-order-catch-the-problem-sooner) explain why the release remains on hold.

The SDK compares two hand-written supervisor examples with VelStand on one development timing. The early slowdown example finished 5/5 walks. At 40 ms sensor delay it had 4.43 mm of forward margin. Its command and pose changed before the disturbance. This result does not establish feedback recovery or generalization.

## A rule that passed the examples but lost the walk

A visitor combined a slick floor with a push and saw five unrelated development scores in Policy lab. To test the corrected handoff, we chose friction 0.20 and two 100 ms, 3.5 N pushes from 315° at 2 s and 8 s. The [production worker walkthrough](tests/walk-policy-path.mjs) opened a replay with both pushes removed, then switched to Policy lab. The rule test preserved **both** original pushes and the floor for 12 s. Its base digest matched the original. Both controllers matched their own repeats.

| Requested speed | Forward at 12 s | Distance off center | Fall | Goal |
|---|---:|---:|---|---|
| Constant 20 cm/s | 113.4 cm | 17.9 cm | No | Finished |
| Early slowdown | 53.2 cm | 58.5 cm | No | Missed |

Both traveled the required 45 cm. Early slowdown exceeded the lateral limit by 38.5 cm. It first reduced the request to 19.64 cm/s at 0.04 s. A different motor target reached the robot at 0.06 s. Motion diverged at 0.08 s, well before the first push. This measures different approaches to the disturbances. It cannot isolate recovery after contact. One selected timing says little about general performance.

The [exported comparison](reports/slick-push-policy.json) includes 121 samples per walk. The [Node regression](tests/policy-current.test.js) reruns both controllers and checks the entire report. After building, run `node tests/live-dom.mjs --policy-walk` with the [DOM dependency](LAB.md#graphics-checks-without-a-browser), then `cmp .artifacts/slick-push-policy.json reports/slick-push-policy.json`. The display uses centimeters. The export retains unrounded terminal positions in meters, path coordinates in millimeters, request speeds in meters per second and timing in 50 Hz ticks.

## Four conditions, one change

Choose **New experiment → Single walk → Side push + Sticky floor + Slick floor + Sensor lag**. The four inputs start at 2.00 s. Two right-side pushes apply 8 N for 100 ms each, six seconds apart. The floor has a sliding friction coefficient of 0.05 and 4 N of adhesion per contacting foot. The controller sees all 34 measurements 160 ms late. On a second set of runs the platform also moves 40 mm sideways and 15 mm up.

| Removed in replay | Fall onset with four inputs initially | Fall onset with five inputs initially |
|---|---:|---:|
| None, original walk | 2.58 s | 2.58 s |
| Both pushes | 2.90 s | 2.96 s |
| Adhesion | 2.54 s | 2.54 s |
| Low friction | 2.46 s | 2.58 s |
| Sensor lag | 2.36 s | 2.34 s |
| Platform motion | Already stationary | 2.58 s |

**No single removal prevented the fall.** With four inputs, removing both pushes delayed it by 0.32 s. The second push came after fall onset. Removing sensor lag moved the fall earlier in this particular experiment. One timing provides no basis for recommending extra lag. Position at 12 s includes motion after the fall, so a positive displacement alone cannot count as a successful walk.

All nine unchanged repeats matched. Holding the platform still in the five-condition experiment reproduced the physical rows of the four-condition walk. The first sampled motion difference came at 2.02 s for physical changes and 2.04 s for delay removal. [Recorded outcomes and physical row digests](reports/combined-walks.json) use a 50 Hz tick. After building, run `node experiments/combined-walks.js > .artifacts/combined-walks.json` and `cmp reports/combined-walks.json .artifacts/combined-walks.json`.

The [input tests](tests/multi-compound.test.js) enumerate 1,300 orders and removal choices using one setting per condition. That is a validation of the recipe format. The nine comparisons above are the simulated tests for these two particular scenarios.

## Two disturbances, one intervention

The [matrix](reports/compound-matrix.jsonl) covers all ten distinct pairs and both choices of input to remove. The [test](tests/compound-matrix.mjs) uses one fixed start, two 8 N pulses, friction 0.05, 4 N adhesion per contacting foot, a +40/+20 mm platform pulse and 80 ms lag. Each comparison integrates three independent resets with the frozen network. All 20 unchanged repeats matched. Removing a physical input produced the first differing pose at 2.02 s in 16 cases. Removing latency produced it at 2.04 s in four cases. The motor queue adds one interval. Switching which condition to remove preserved the initial trajectory. Each retained single condition reproduced across four partners.

Two deliberately selected development examples make different lessons visible. These are separate settings from the matrix.

| Trial at 2 s | Removed | Original | Replay | What changed |
|---|---|---|---|---|
| Two 2 N pushes + adhesion of 4 N per foot | Adhesion | 79.9 cm off center | 9.7 cm off center | Only the replay completed |
| Friction 0.05 + platform Y +40 mm, Z +15 mm | Platform motion | Fall at 4.06 s | Fall at 4.30 s | Fall delayed by 240 ms |

These are deterministic simulated comparisons, with no estimate of real-world failure probability. The settings illustrate a changed decision and a changed timing. Their selection cannot support a policy ranking. The locked evaluation and trained weights are untouched. Live and standalone runs produced identical [push and adhesion](tests/incidents/3311fb98176aabc8ad965578.aftermath) and [slick platform](tests/incidents/4e3f3b4fefcce2151b1b9650.aftermath) files. Use `npm run compound:check` for the matrix and `node tests/archive.mjs` after the build for both illustrative cases.

## Aim and sensor tests

At the same point in a stride, does direction matter? Does the same latency on different inputs have the same consequence? These are exploratory six-second MuJoCo examples with frozen VelStand, a 20 cm/s request and onset at 2.00 s. Each push lasted 100 ms. Each delay persisted through the last decision. All eight unchanged repeats matched their original digests. All eight runs without the disturbance had identical physical rows. [Download timings, outcomes and hashes](reports/fault-examples.csv).

| Change | Forward | Off center | Outcome |
|---|---:|---:|---|
| None | 65.1 cm | 1.6 cm | Finished |
| 3.5 N from the front | 52.3 cm | 12.7 cm | Finished |
| 3.5 N from the right | 60.5 cm | 4.9 cm | Finished |
| 3.5 N from behind | 72.0 cm | 3.9 cm | Finished |
| 3.5 N from the left | 27.0 cm | 39.0 cm | Short and off course |
| Gyroscope delayed 60 ms | 25.4 cm | 18.1 cm | Fell at 4.20 s |
| Gravity estimate delayed 60 ms | 61.2 cm | 3.0 cm | Finished |
| Joint positions delayed 60 ms | 69.5 cm | 17.7 cm | Finished |
| Joint velocities delayed 60 ms | 66.4 cm | 1.2 cm | Finished |

The pushes changed motion at 2.02 s, then a motor target at 2.04 s. For each delayed group the first input difference was at 2.00 s, the target changed at 2.02 s and motion changed at 2.04 s. The finish rule requires 45 cm forward, less than 20 cm off center and no sustained fall. The left push shows why balance alone is insufficient. One timing cannot establish a weaker side, rank sensor reliability or predict hardware performance.

After building, run `node experiments/fault-examples.js > .artifacts/fault-examples.csv` then `cmp reports/fault-examples.csv .artifacts/fault-examples.csv`. The [builder tests](tests/custom-compound.test.js) also pin seed zero to bearings 84° and 185° or to gyroscope, gravity estimate and joint velocities. The [Run tests](tests/faults.test.js) cover delayed starts, fresh unrelated channels and rejection of altered inputs after rehashing.

## Run mode

[Eight simulated pairs](reports/run-pairs.json) share one deterministic start and a 2.00 s onset. All eight unchanged repeats matched, and motion first differed at the next sample, 2.02 s. Each trial ends at 6.00 s. The comparison removes the entire selected disturbance. The reference walk finished 65.1 cm forward and 1.6 cm off center. It stayed upright with 3.0° peak tilt.

| Change | Fall onset | Forward (cm) | Off center (cm) | Peak tilt |
|---|---:|---:|---:|---:|
| Push 8 N for 100 ms | — | 1.6 | 24.6 | 26.6° |
| Friction 0.05 | 4.30 s | −36.2 | 41.1 | 151.6° |
| Adhesion 0.5 N per foot | — | 64.7 | 2.2 | 3.2° |
| Adhesion 4 N per foot | — | 64.7 | 21.4 | 2.8° |
| Adhesion 8 N per foot | 5.32 s | 60.9 | 29.4 | 154.4° |
| Platform Y +40 mm, Z +15 mm | — | 62.3 | 6.4 | 3.8° |
| Platform Y −60 mm, Z 0 | — | 67.1 | 8.1 | 8.5° |
| Platform Y 0, Z −30 mm | — | 64.7 | 5.8 | 3.1° |

Displacement measures trunk position from reset, including any movement after a fall. Off center is the absolute lateral offset. Peak tilt and fall detection cover the four seconds following the change. A fall requires five consecutive samples at or above 1.2 rad. A dash means this criterion was never met. At 4 N of adhesion, peak tilt was lower than the clean value even as the sideways error grew. One onset per setting cannot establish a threshold, success rate or hardware effect.

After building, `npm run run:check` compares the report byte for byte and checks clean, push and slick-floor state, pose, observation and action parity against the original six-second simulator. It also tests a final-step intervention and rejects altered evidence. To intentionally refresh the reference after reviewing model changes, use `node tests/run-worker.mjs --write`.

The [local auditor](experiments/audit-trace.js) re-integrated all three 301-frame recordings from the 4 N Run mode export. It also reproduced the existing 601-frame push and slick-floor triplets. A test changes only the alternative's reported progress by 1 cm in a platform proof and requires rejection. Timing diagnostics remain outside physical hashes.

The [projection audit](tests/check-framing.mjs) tested 6,416 frames at each of nine camera sizes across the eight pairs and the late adhesion case, in single and paired views. The tightest projected mesh clearance was 9.75 px at 320 × 140. This bounds the robot geometry. It cannot establish legibility, shader output or touch usability. Run `npm run run:check -- --framing` with the optional DOM parser.

## What moves first?

The [experiment CSV](reports/experiment-sweeps.csv) contains one 12-second simulated walk per setting at a common 2.00 s onset. Each row includes the hashes of the disturbed walk, unchanged repeat and walk without the disturbance. All 12 repeats matched. Within each sweep the four reference walks had identical samples.

| Variable | Settings | First policy input difference | First motor target difference | First physical difference | Falls | Finished on course |
|---|---|---:|---:|---:|---:|---:|
| Side force for 100 ms | 2, 4, 6, 8 N | 2.02 s | 2.04 s | 2.02 s | 1 | 1 |
| Friction | 0.80, 0.40, 0.20, 0.05 | 2.02 s | 2.04 s | 2.02 s | 1 | 1 |
| Observation lag | 40, 80, 120, 160 ms | 2.00 s | 2.02 s | 2.04 s | 3 | 0 |

All four settings in each row shared the listed order. The queue explains why a changed request takes one 20 ms interval to reach the motor target. Samples cannot order events inside that interval. A 6 N push produced a fall at 2.62 s. At 8 N the robot stayed upright and missed the goal. A single onset cannot establish a safe force threshold or estimate how often a fall occurs.

Run `node tests/archive.mjs` after building to verify the CSV against the standalone recordings. The test checks all 12 timing triples and compares the whole export byte for byte. To regenerate after reviewing an intentional change, `node tests/archive.mjs --write-figure` also updates the figures. These development examples do not enter the policy release score.

### How much of the target change has reached the knee?

The [motor response plot](docs/motor-response.svg) compares all 14 driven joints at four levels of sensor delay. Each entry subtracts the paired clean reading from the disturbed reading at the same instant. Under 160 ms delay the largest applied target difference at 2.02 s was at the left knee. The delay had begun one control interval earlier.

| Time | Delayed target | Clean target | Target difference | Delayed hinge | Clean hinge | Hinge difference |
|---|---:|---:|---:|---:|---:|---:|
| 2.00 s | 36.50° | 36.50° | 0.00° | −0.48° | −0.48° | 0.00° |
| 2.02 s | −3.61° | 37.94° | −41.55° | 4.64° | 4.64° | 0.00° |
| 2.04 s | −11.15° | 33.76° | −44.90° | 7.98° | 10.26° | −2.28° |

Differences use unrounded radians before conversion to degrees. The display rounds the first target gap of −41.5536° to −41.6°. The hinge sample precedes the four physics steps that apply that tick's target. At 2.02 s all 56 hinge differences were exactly zero. These 56 values share four simulations and one onset. They cannot establish independence, a motor fault or a hardware response time.

For each of three disturbance families, the archive test checks 14 joints × 4 strengths × 6 instants against the fourth actuator substep and the driven angle in the raw state. It reproduces the exported figure byte for byte. The six instants include onset and the next five 20 ms steps. The map also offers the policy request for each step.

The [live worker exercise](tests/live-dom.mjs) tests the reverse order. Choose six seconds, a side push at 2.38 s, then the 4 N column. At 2.40 s, the right hip roll angle differed by −0.43° with zero target difference. The target difference reached −7.89° at 2.42 s. These values describe a separate timing from the table above. The test also checks the exported plot against all four sets of trace hashes.

## How long should the lab observe a walk?

The [12-second playground](reports/playground-long.json) reruns the same 12 settings at the same 2.00 s onset with a fresh unchanged control. Each control matched exactly. The first 300 control intervals, six-second physical state and first divergence tick also matched the [six-second study](reports/playground.json). The 12-second push trial adds the same 100 ms pulse again at 8.00 s. Its control removes both pulses. The other scenarios retain their original input schedules.

| Setting | Sideways at 6 s | Sideways at 12 s | Result |
|---|---:|---:|---|
| Two 4 N pushes | 10.4 cm | 31.3 cm | On target at 6 s, short and off course at 12 s |
| 0.40 friction | 7.6 cm | 23.5 cm | On target at 6 s, off course at 12 s |

Both stayed upright. Two of twelve cases changed classification. The 4 N walk also finished 6.7 cm short. Only the friction example here isolates observation duration. The push example includes a second intervention after the checkpoint. At 6 N the fall started at 2.62 s, before that second push. At 8 N the robot stayed upright but ended 1.5 cm behind its starting position. They cannot estimate a population failure rate. Loops add no independent samples and all policy study results retain six seconds.

The [expanded comparison](docs/expanded.svg) uses a synchronized cursor at the first sustained fall. With 0.05 friction at 2.00 s, the first physical difference still appears at 2.02 s. At 4.30 s the original has 75.0° tilt and the normal-grip alternative 0.5°. Peak absolute tilt difference shifts from 4.48 s to 10.70 s when the window doubles. The [archive check](tests/archive.mjs) rebuilds the figure from full records and verifies the SVG byte for byte.

**Development experiment.** The controller editor starts from the bounded rule. At 1.56 s on the training schedule a 3 N push leaves both Base and the default rule on target. The comparison uses the same reset, model and disturbance. Policy feedback can differ before onset. The interface test checks a two-run export, the Base command count and both displayed tilt values at 3.48 s. Manual settings do not alter the learned weights or release decision.

## Main menu and release review

The moving platform uses world positions for rendering. The ankle chart subtracts the deck's vertical displacement to show height above the supporting plane. At 2.30 s in the default trial, the deck is 15 mm above its starting position. [Regression coverage](tests/signature.test.js) checks that pure deck translation leaves the reading unchanged.

The [archive check](tests/archive.mjs) verifies the three adhesion and three platform comparisons against the Run mode references. The [shared walkthrough](tests/menu-path.mjs) opens each disturbance from the main menu and checks the split, finish, control loop, print, graph and export in the live worker and recorded edition. It rejects an altered claim and verifies the decision download byte for byte. The trace auditor reproduced the two default single walks and both custom triplets (5.5 N per foot and Y −25 mm with Z +10 mm). These are deterministic checks of one simulated setup.

[Release review](docs/release-api.md) checks for task substitution even when a rate stays flat. In the moderate combined condition, a 2 N push, friction 0.50 and 20 ms of lag yielded 19/20 completions for each policy. One gain offset one loss. At the 1.38 s onset the baseline finished 19.4 cm off center and the candidate finished 22.4 cm off center. The walkthrough opens the candidate then its baseline partner and verifies the two endpoint readouts. Each policy ran from reset. The timing marks index pairs, so the slider selects measured episodes without interpolation.

## First-visit experience

**Timing changes the result without a fall.** During the six-second live slider check we tried the same 4 N lateral push for 100 ms at two points in the stride. We used the frozen controller. The goal requires 45 cm forward, under 20 cm sideways and no sustained fall.

| Onset | First motion difference vs clean | Forward | Absolute sideways | Fell | Completed |
|---|---|---|---|---|---|
| 2.00 s | 2.02 s | 46.3 cm | 10.4 cm | No | Yes |
| 2.38 s | 2.40 s | 30.4 cm | 15.3 cm | No | No |
| No push at either timing | — | 65.1 cm | 1.6 cm | No | Yes |

The [timing check](experiments/timing.js) runs six simulations and verifies the [frozen results](reports/timing.json). Each original matched its unchanged rerun. Both undisturbed runs have identical samples, with different hashes because their metadata retain the proposed onset. The two pushed trajectories have identical rows before the earlier onset and the same position and velocity at that step. This pair was retained after inspecting the result. It illustrates timing sensitivity in this simulation. It cannot estimate a recovery rate or support a controller change.

**Replay presentation.** In the [slick-floor print](docs/motion-print.svg), the right ankle origins differ by 2.32 mm at the first physical split. We report the largest of three predetermined distances at that one tick. These are corresponding positions in separate simulations. The lab draws the original body poses at true scale. Print diagrams use trunk-centered coordinates and unequally spaced times. The raw graph supplies the time axis. The archive test compares the complete exported SVG byte for byte. UI emulation checks its jump back to 4.30 s.

**Live startup regression.** A failure log showed a 60 s timeout during worker initialization after asset decoding and scene setup succeeded. The original loader tried to create a nested worker and emitted a thread pool exhaustion warning under a browser-like harness. The log alone cannot establish the cause of the stall. The [worker check](tests/worker.mjs) now forces the web loader path during initialization, rejects altered robot XML and fails on any nested worker request. It compares the resulting trajectories with the original Node study. [Client tests](tests/worker-client.test.js) inject a stalled compiler and check the failed stage in the downloadable log. The separate [live interface test](tests/live-dom.mjs) runs the production worker in a Node thread and checks the opening trace and ordered startup spans. Real browser confirmation is still required.

**Delivery measurements.** The in-memory HTTP handler served the following body sizes on the local Linux build. Reproduce after building with `python3 -B -m unittest discover -s tests -p test_serve.py`. These numbers exclude headers, parsing, rendering and all subsequent episode requests.

| Entry | Initial bytes | Coverage |
|---|---:|---|
| Live before, revision `891f037` | 24,301,592 | HTML, worker, MuJoCo JS and WASM, tensors |
| Live after, with gzip negotiation | 9,432,411 | First five resources, 61.2% smaller |
| Recorded demo, with gzip negotiation | 7,637,245 | HTML includes the slick-floor comparison at both durations |
| Standalone offline file | 77,528,803 | Full archive with both durations and embedded fonts |

The five-resource count excludes the optional background worker and its JavaScript loader. It reuses the verified WASM binary and tensor payload. The two archived pair examples and UI increased the standalone file by 5,790,575 bytes from 71,738,228. The recorded demo requests these examples on demand. The [camera tests](tests/range.test.js) cover signed coordinates, 3D separation and ground markings. The [emulated replay](tests/fallback.mjs) checks the measured split and rewind.

Each surface trial has its own unchanged control. The six disturbance-free alternatives share the same samples and retain separate event metadata. The [Run mode camera check](tests/run-worker.mjs) projected 6,416 frames at each of nine sizes with at least 9.75 px clearance. This checks camera geometry only.

The mesh test verifies binary equality and the bit pattern of every indexed vertex in triangle order. The archive check verifies all 40 robot files, 120 unique recordings, all deferred payloads and rejection of missing data. The worker exercised the three disturbance types at both timing limits and matched both sides of 26 controller losses. Nine camera sizes covered 449,469 projected frames with at least 8.17 px clearance from the image edges. This does not measure overlay placement, viewport layout or GPU timing. The Chromium launch, Docker daemon, native MuJoCo comparison and first-time visitor study remain open.

## Controlled speed intervention · Hold

[Protocol](experiments/request/protocol.md) · [Per-case results](reports/requests.csv) · [Source and trace hashes](reports/requests.json) · [Replication](experiments/request/README.md)

The [pre-intervention observation](#when-did-the-speed-request-change) led to two separate tests. Both kept New and the 60 ms lag, replacing only the forward request with 20 cm/s from the trigger to the last decision. The local protocol was fixed in 9a776d2 before intervention runs. All 25 nulls matched. All 18 triggered walks changed the action immediately, the applied target at +20 ms and the first physical state at +40 ms. Seven no-trigger alternatives matched exactly.

| Trigger | Cases | Falls, original → override | Completions, original → override |
|---|---:|---:|---:|
| Historical final zero sequence, selected after scoring | 5 | 5 → 5 | 0 → 0 |
| First exact zero, fresh lag onsets 181–200 | 20 | 1 → 1 | 15 → 14 |

All five historical fall ticks stayed the same. Of the 13 new walks that triggered, tick 195 lost 8.2 mm and missed the 45 cm goal. Tick 200 fell 40 ms later. Across all 20 new walks the paired completion change was −5 percentage points with a 95% timing interval of −15 to 0. No paired fall outcome changed, so the observed bootstrap interval collapses to zero. Only one new timing produced a fall. This does not establish equivalence.

The repeated run matched every triplet digest and derived file. Eight altered triplets failed the consistency checks. Python independently reconstructed the scores, triggers, control matches and paired intervals. The CPU ONNX graph matched all 22,500 effective inputs within tolerance. These inputs include repeated controls. Keep them separate from the existing application parity counts.

## Frozen follow-up · Can it finish after regaining balance?

The [plan](experiments/recovery/followup.md) and runner were committed in `79b570c` before the runs. Each of three frozen controllers faced a 5 N push for 100 ms, 0.30 friction or 60 ms lag at each of 20 new timings. Every trial used a fresh reset. All 180 unchanged reruns matched. Each of 60 clean resets served three disturbance comparisons, for 420 six-second simulations. Each controller passed its clean task. Repeated clean runs add no independent evidence.

| Controller | Push | Friction | Lag | Total | Wins / losses vs Base | Paired 95% difference in points |
|---|---:|---:|---:|---:|---:|---:|
| Base | 4/20 | 14/20 | 8/20 | 26/60 | — | — |
| Rule | 4/20 | 15/20 | 8/20 | 27/60 | 3 / 2 | −5.0 to +8.3 |
| New | 4/20 | 6/20 | 4/20 | 14/60 | 7 / 19 | −33.3 to −6.7 |

[Raw outcomes](reports/followup.json) use the same six-second goal. The rule gained one net completion and still lost two baseline successes. Keep Base. Intervals resample 20 timing blocks across conditions 10,000 times. The new timings interleave the pilot schedule on the same gait. They test sensitivity within this model. Changing both disturbance strengths and timings between studies precludes attributing the reversal to either alone.

| Controller | Sustained lean | Stable progress after lean | Median confirmation among returns | Threshold falls | Returned after a fall |
|---|---:|---:|---:|---:|---:|
| Base | 19/60 | 2/19 | 1.34 s | 10/60 | 1/10 |
| Rule | 18/60 | 2/18 | 0.85 s | 10/60 | 0/10 |
| New | 22/60 | 2/22 | 0.72 s | 14/60 | 0/14 |

All six walks with confirmed returns missed the finish. Loss, return and completion together occurred on 0/60 attempts per controller. Return times are censored at six seconds. Three of ten Base, three of ten Rule and seven of fourteen New falls started after tick 270. This left insufficient time for five fall samples and 26 subsequent upright samples by tick 300. Each controller lost balance on a different subset. Two observed returns per controller cannot establish a speed advantage.

### When did the speed request change?

Both sides of all 19 follow-up losses are available under **Compare policies**. Fourteen finished short without a threshold fall. In the other five, all with 60 ms sensor lag, the new controller requested zero forward speed through the final control interval. These are the five falls in the lost subset. The full candidate study recorded 14 falls. The [illustration](docs/request.svg) uses the earliest disturbance onset among the five, selected after scoring.

| Lag begins | Final sequence of zero requests begins | Tilt at that request | Fall begins | Gap |
|---:|---:|---:|---:|---:|
| 3.16 s | 4.98 s | 31.3° | 5.14 s | 160 ms |
| 3.36 s | 5.08 s | 41.6° | 5.16 s | 80 ms |
| 3.48 s | 5.70 s | 42.0° | 5.90 s | 200 ms |
| 3.52 s | 5.08 s | 55.7° | 5.12 s | 40 ms |
| 3.60 s | 5.48 s | 25.5° | 5.68 s | 200 ms |

Tilt is the simulated physical state at the request. The controller sees delayed sensor data. The robot can keep moving after a zero request. Across all 26 lost walks in both studies, speed requests first differed at 0.08 s, applied targets at 0.10 s and sampled poses at 0.12 s. The two policies had already reached different states before the disturbance. The [subsequent controlled experiment](#controlled-speed-intervention--hold) tested the late request from the same state. No training or release decision uses this retrospective pattern.

### Balance example

The illustrated Base walk was selected after scoring. The push starts at 3.32 s. Motion diverges at 3.34 s, sustained tilt begins at 3.94 s and stable progress returns at 5.46 s. The walk finishes 36.7 cm forward and 22.5 cm sideways. The undisturbed alternative finishes on course. This case cannot demonstrate a reliable get-up maneuver.

## Investigation checks

[Contact agreement](reports/contacts.json) compares the tilt alarm to a separate measurement in the same simulator. The [criterion](experiments/contact-check.md) was fixed in `226881b` before measuring contacts. All 15 originals ran with recorded actuator targets and exact state checks. Five had both sustained tilt and 100 ms of continuous non-sole floor contact. Nine had neither. One met only the tilt rule. No contact-positive episode lacked a tilt alarm. Precision against this proxy is 5/6, recall is 5/5 and the false positive rate is 1/10. Keep the 90% precision check on hold. These examples include deliberately chosen outcomes and cannot substitute for independently labeled incidents.

In the 6 N push trial, first body contact came at 2.530 s. The longest stretch was 85 ms. The tilt alarm began at 2.62 s. The interface flags the different classifications, preserving the original outcome. Contact evidence uses 5 ms substeps and links to the nearest 20 ms pose.

The [diagnostic audit](reports/claims.json) accepted 36/36 matching claims across 14 comparisons and rejected 365/365 unsupported suggestions. The reviewer checks identity, tick, type, value and paired reading against verified recordings. Only local templates produce text. No free-text model or human assessment was involved.

## Separating task mix, policy and compute

[Reweighting](reports/drift.json) holds each of 80 paired moderate outcomes fixed. Moving delay-only exposure from 25% to 70% while splitting the remainder equally reduces Base completion from 51.25% to 41.50%. Switching to New at that mix gives 38.50%. This ordering assigns −9.75 points to the mix and −3 points to the controller. The paired 95% interval for the latter is −20 to +13 points. The mix is hypothetical. The ranking of point estimates flips near 57% lag exposure.

A [separate timing run](reports/drift-benchmark.json) measured the cost of a redundant prediction. Five fixed archived examples, three successful, ran in six alternating rounds per mode. All 27,000 outputs matched archived actions. Inference time per recorded completion increased from 449 to 979 ms on this CPU. The slider estimates calls per completion, including failed attempts. It does not extrapolate those timings.

## Study 2 · Hold the new supervisor

The new controller completed the most walks and raised worst-slice success from 5% to 25%. It also lost **seven** previously successful baseline tasks. The preregistered gate requires zero such regressions. The stable fallback remains the unmodified VelStand policy. No hardware release is proposed.

| Six-second completion | VelStand | Rule | Prior learned | New learned | New wins / losses vs VelStand |
|---|---:|---:|---:|---:|---:|
| Clean | 1/1 | 1/1 | 1/1 | 1/1 | 0 / 0 |
| Lateral push, 3 N for 100 ms | 14/20 | 14/20 | 13/20 | 12/20 | 0 / 2 |
| Contact friction 0.25 | 1/20 | 1/20 | 0/20 | 11/20 | 10 / 0 |
| Observation lag 40 ms | 7/20 | 5/20 | 9/20 | 5/20 | 2 / 4 |
| Combined, 2 N, friction 0.50, lag 20 ms | 19/20 | 19/20 | 17/20 | 19/20 | 1 / 1 |
| **Total** | **42/81** | **40/81** | **40/81** | **48/81** | **13 / 7** |

No sustained falls occurred in these 324 episodes. All seven losses exceeded the absolute 20 cm lateral limit. Three also finished below the forward target. In the lag trial at tick 129, the new endpoint was 20.014 cm sideways, close to the boundary. We retained the original threshold and used unrounded values. Combined uses milder individual magnitudes and was absent from selection. Its high completion rate does not imply that adding disturbances improves performance.

| Matched difference on 80 disturbed tasks | Wins | Losses | Change in percentage points | Paired 95% interval |
|---|---:|---:|---:|---:|
| New vs VelStand | 13 | 7 | +7.5 | −2.5 to +16.25 |
| New vs rule | 13 | 5 | +10 | +1.25 to +17.5 |
| New vs prior learned | 15 | 7 | +10 | 0 to +20 |

We resampled the 20 onset blocks 10,000 times, preserving pairing across four disturbances. Intervals describe variation in sampled timings. They exclude clean, training-seed uncertainty and hardware variation. The baseline interval includes zero. Per-slice Wilson intervals are in the [results](reports/recovery.json).

### Selection and reproduction

- Local preregistration `769af30` fixed the [protocol](experiments/recovery/README.md), [timings, parameters and seeds](experiments/recovery/protocol.json). All 29 onsets are disjoint from earlier studies, the exploratory sweep and the playground onset.
- Cross-entropy policy search optimized three bounded speed-control coefficients over 182 training episodes. The first eight candidates determined the proposal distribution for six more. Three finalists ran 16 validation tasks each. The top two mean returns were 0.19677 and 0.19286. Candidate 0 was frozen in `e278f1c` with the [selection evidence](reports/recovery-training.json) before locked evaluation.
- The frozen supervisor reads only sensed trunk tilt and angular speed and scales forward speed within 0–100% of the request. The reward penalizes lost speed, poor progress, drift and tilt. The task decision uses independent physical criteria. This is one small policy search with one training seed. VelStand weights stayed frozen.
- Reproduce with `npm run recovery:train` followed by `npm run recovery:evaluate`. The build recomputes the candidate ranking, trial summaries and decision, then independently simulates the map examples and every lost task on both policies. In the app, select **Compare policies → Inspect a lost walk**. Policy comparisons are matched from reset. Only the playground uses a shared pre-intervention prefix.

## Study 1 · Original severe stress cases

**Hold.** The learned supervisor lost a previously successful slip and did not improve overall completion. No policy passed any combined trial. The hand rule and baseline succeeded on different slick-floor trials.

| Six-second completion | VelStand | Rule | Learned |
|---|---:|---:|---:|
| Clean | 1/1 | 1/1 | 1/1 |
| Side push | 0/20 | 0/20 | 0/20 |
| Slick floor | 1/20 | 1/20 | 0/20 |
| Observation lag | 0/20 | 0/20 | 0/20 |
| Combined | 0/20 | 0/20 | 0/20 |

These are stress cases. The low success rates leave little room to distinguish policies. This schedule remains frozen as a regression suite. Study 2 used different magnitudes and fresh timings. Only compare policies within each study.

### Original study design

Freeze the VelStand network. Both supervisors multiply requested forward speed by a bounded linear function of sensed tilt and angular speed. They cannot see true friction, event time, fall labels or future observations. An eight-candidate episodic search scores progress, lateral deviation and mean tilt. Two finalists advance to validation. This is direct policy search, without PPO. See [implementation](experiments/evaluate.js).

The seeded shuffle selects two training onsets, two validation onsets and 20 locked evaluation onsets from ticks 65–140. The combined scenario appears only in evaluation. Clean is deterministic, so it counts once per controller. Success requires at least 0.45 m forward, absolute final lateral displacement below 0.20 m and no five consecutive samples with trunk tilt ≥1.2 rad. The simulation runs through falls. Standing still fails.

[Study data](reports/robustness.json) includes trial metrics, schedule, candidates, wins and losses, plus Wilson intervals by slice. For 0/20 the approximate 95% interval is 0–16.1%. One success in 20 gives 0.9–23.6%. These descriptive intervals reflect onset variation only. There is no interval for one clean run. One search seed cannot estimate training uncertainty. No conclusions extend to hardware.

## Graduated baseline check

A [separate sweep](reports/severity.json) ran 60 more simulations at five fixed onset ticks outside training, validation and evaluation. Only the disturbance under study was active. Each cell below counts completed walks. For traction, the runner checked the measured foot contacts against the requested friction.

| Disturbance | Mildest | Second | Third | Strongest |
|---|---|---|---|---|
| Push for 100 ms | 2 N · 5/5 | 4 N · 0/5 | 6 N · 0/5 | 8 N · 0/5 |
| Sliding friction | 0.80 · 5/5 | 0.40 · 5/5 | 0.20 · 1/5 | 0.05 · 0/5 |
| Lag | 40 ms · 1/5 | 80 ms · 0/5 | 120 ms · 0/5 | 160 ms · 0/5 |

All five 6 N runs stayed below the sustained fall criterion and still missed the task. Tracking and balance require separate checks. These observations motivate new tests between levels. Five timings cannot establish a safe threshold. No sweep result enters training or the release recommendation.

## Timing sensitivity in the playground

The [twelve matched comparisons](reports/playground.json) start each disturbance at tick 100. The timing sweep above uses five other onsets. A 4 N push at tick 100 yielded 46.3 cm forward and 10.4 cm sideways with no sustained fall. The same force produced zero completions across the five other onsets. A 6 N push at tick 100 caused a fall at tick 131, while the 8 N push at tick 100 missed the goal without meeting the fall criterion. A stronger push need not imply a larger peak tilt. These observations are specific to this model and schedule.

For sensor lag the first policy output difference was at tick 100, the first applied motor target difference at 101 and the first sampled physical difference at 102. For push and traction trials physical differences appeared at tick 101. All timings refer to 50 Hz samples. The tilt gap marker requires at least 5° over three consecutive samples and reports the first of those samples. A missing marker means this threshold was never met.

## Reference experiments

[Reference measurements](reports/microduck.json) use a 0.20 m/s command from reset. Onset is at 2.00 s. Forward displacement in the clean trial was 0.651 m, short of the requested 1.20 m. This is measurable tracking error.

| Trial | Peak tilt | First physical divergence from clean |
|---|---:|---:|
| Clean | 3.18° | — |
| 8 N lateral push for 100 ms | 26.64° | 2.02 s |
| Friction 0.05 | 151.64° | 2.02 s |
| 160 ms sensor lag | 130.54° | 2.04 s |

All four unchanged reruns matched row-for-row in Node. The compiled worker reproduced the exported rows under a Node harness. Both controller traces for each of the seven lost tasks matched the corresponding locked digests in that harness.

## Regaining balance and finishing the walk

The [playground measurements](reports/playground.json) show why completion alone misses important behavior. The undisturbed walk finished on course at 65.1 cm, only 54.2% of the requested 1.2 m. Forward speed RMSE was 0.0971 m/s against the original 0.2 m/s request across 300 intervals. A supervisor changing its command leaves the reference speed fixed. Distance-normalized falls use the trunk’s horizontal path, including movement after a fall. Zero path gives an undefined rate.

A sustained lean starts on the first of five consecutive samples at or above 20°. A fall requires five samples at or above 1.2 rad. To confirm stable progress, the trunk must stay within 10° for half a second and move forward at least 2 cm net in that window. The clock stops at confirmation. A second fall counts only after stable progress resumes. These are exploratory definitions. The locked task scores are unchanged.

Six of the twelve playground disturbances produced a sustained lean, five reached the fall threshold and none regained stable progress by six seconds. To look for less severe outcomes, the [balance pilot](reports/balance.json) moved a 5 N, 100 ms lateral push across 20 previously unused onset ticks from 2.82 to 3.58 s. Each timing has an original, unchanged control and no-push comparison. All controls matched and all undisturbed walks finished on course. A second complete sweep reproduced the report byte for byte.

| Frozen VelStand outcome | Walks |
|---|---:|
| Completed the task with a push | 4 / 20 |
| Sustained lean | 6 / 20 |
| Regained stable progress after a lean | 3 / 6 |
| Completed after regaining stable progress | 0 / 3 |
| Regained stable progress after a fall | 0 / 2 |

The timings share a reset and sample nearby points in the same gait. These counts describe this sweep only. There is no independent recovery-rate estimate or evidence for releasing a different controller.

![Forward travel after a push at 2.94 seconds ends at 18.6 cm versus 65.1 cm without the push.](docs/balance.svg)

The illustrated trial had the middle stabilization time of the three returns. The push began at 2.94 s, physical state diverged at 2.96 s and a sustained lean began at 3.14 s. At 3.96 s, Microduck had regained stable progress and reached 33.9 cm. It finished at 18.6 cm, below the 45 cm minimum. Neither walk fell. Selecting this example after the sweep makes it descriptive only.

## Controller cross-check

The Python verifier covers the clean original, 12 disturbance settings, 35 representative map episodes, both sides of 26 regressions and both illustrated balance triplets. Some examples repeat the same episode. It reads actuator names from the pinned MJCF and the home pose from the upstream Python source. From recorded generalized position and velocity it reconstructs gyro, projected gravity, joint offsets, command, sensor lag, previous action and delayed motor targets. All 106 episode entries passed. The verifier also rejected altered positions, velocities, sensors, commands, actions, motor targets and an incorrect observation lag. This checks the signal contract inside the recorded simulation.

NumPy 2.5.4 and ONNX Runtime CPU 1.31.1 evaluated the same 31,800 observations (16,365 distinct inputs). The 445,200 action values passed with relative and absolute tolerances of 1e-5. Maximum absolute error was 3.34e-6 using extracted tensors in NumPy and 3.82e-6 using the original ONNX graph. These are repeated inputs from a deterministic simulation. Native MuJoCo trajectories, browser inference and Rust deployment remain unverified.

The [WASM probe](reports/runtime-check.json) replayed the recorded motor targets and perturbations for clean walking, push, slip and delay. Both continuous and per-interval restoration matched physics time, positions, velocities and solver warm starts exactly for 1,200 intervals each. The check isolates open-loop physics. The interactive fork still starts at reset and recomputes policy feedback. A matching native build is a separate validation step.

## Performance and presentation

### Menu response · December 19, 2026

**Target under one second.** In this [desktop worker sample](reports/walk-latency.json) all 15 requests made a genuine pose available in under a second. The full verified result took over a second twice, once for a push and once for low traction. Repeat requests all passed verification within a second.

| Warm measurement | Median | p95 | Under 1 s |
|---|---:|---:|---:|
| First usable pose at tick 55 | 60 ms | 96 ms | 10/10 |
| Full integration and verification | 558 ms | 1,137 ms | 9/10 |
| Recheck an exact session replay | 35 ms | 44 ms | 10/10 |

Run `node tests/walk-latency.mjs` after a build. The [harness](tests/walk-latency.mjs) uses two Node workers and three rounds, each with a fresh cache. Each round requests the five menu settings in order and immediately repeats each. The first round is excluded from the warm table. At ten samples the nearest-rank p95 is the maximum. This is a latency sample, not independent robustness trials.

Opening clean simulation took 7,578 ms in this run, excluding HTML and robot decoding. The first surface request came fourth, allowing background preparation. An immediate surface click may still wait for compilation. With a single worker (`--single`) the contact model loads on demand. CPU contention can lengthen the time to a verified result considerably. The timing sample excludes comparisons, WebGL rendering and browser scheduling. The browser touch test separately logs the next frame opportunity and readiness in `walk-latency.json` inside the private captures directory. No browser performance claim is established.

In a separate UI test under concurrent build and test load, the real worker delivered the first drawn top-view sample after 209 ms in DOM emulation. Full verification took 4,111 ms. The exact repeat took 126 ms. This single push demonstrates why the measurements are separate. Neither test establishes subsecond completion on every machine. The private build manifest is `8a737e75c2fc917b83a42af22e142a8140d1ba0ef71e2358ad2ff19bd3f3f5f7`.

### Control loop

[Node benchmark](reports/performance.json) on the recorded Linux x64 host used a warmup round followed by five rounds of the five baseline scenarios. All 25 measured resets matched their warmup traces. Repeats measure runtime variability and add no independent policy evidence.

| Measurement | Result |
|---|---:|
| Runtime and model initialization | 7.45 s |
| Inference p95 | 1.05 ms |
| Physics p95 | 5.99 ms |
| Control interval p95 | 9.37 ms |
| Intervals at or above 20 ms | 23 / 7,500 |
| Slowest interval | 29.92 ms |
| Simulation throughput including reset, validation and hashing | 4.05× real time |

The 515 MiB WASM linear memory capacity stayed constant across six samples after forced garbage collection. Node resident memory ranged from 748 to 800 MiB. The short run cannot establish long-term memory stability. Startup and mobile memory need attention. Browser frame rate, control, scrub latency and rendering cost remain unmeasured.

The camera audit projected each CAD mesh's local bounding box at every tick of 28 single runs, 26 comparisons, 35 map examples and 52 regression entries. Across 449,469 projections at nine canvas sizes, the smallest clearance was 8.17 px on the new 320 × 140 stress case. The original six sizes still cleared 15.76 px or more. These are candidate canvas dimensions, independent of CSS layout. A local software rasterization of recorded CAD poses also informed camera and ghost visibility changes. The preview used approximate lighting without browser compositing or shadows. DOM emulation with WebGL unavailable checked all 12 comparisons, their controller links, rewind before onset, all 35 map cells and switching to the baseline at the same tick for all 26 losses. Chromium layout and GPU rendering, container execution, incident precision/recall against independent labels and the 60-second comprehension test remain open.

A complete rerun after the replay and release checks changed reproduced every one of the 243 trial outcomes under Node 22.22.0. Source hashes changed as expected. Repeating the same schedule checks reproducibility and adds no independent samples.

## Audit regressions

The earlier comparison gate accepted a modified alternative after the fork. Regression cases now cover altered commands, previous actions, actuator queues, poses, missing tilt and a recomputed checksum on an edited recording. The trace verifier reproduced all three 301-frame runs in both the slick-floor comparison and a 4 N comparison extracted from the standalone file. Matching hashes exclude wall-clock latency.

The archive check verifies the 40 embedded robot files, all 24 paired comparisons across the two durations, both balance examples, 35 map examples and 52 regression entries. For the slick-floor example, contact changed at 2.00 s, motion diverged at 2.02 s, and the largest synchronized tilt gap was 150.5° at 4.48 s. This differs from the original run's 4.46 s peak. The reduced-motion view opens on the synchronized gap.

The CAD packing test checks every position and winding across 431,750 source triangles. CPU-side geometry attributes and indices changed from 31,086,000 to 5,173,992 bytes. This does not measure browser memory or GPU frame time.

## Intervention and graph checks

The stronger gate rejects resealed changes to the solver warm start, sensor state, body pose and first motor command. The twelve archived comparisons still pass. An independent rerun of the offline slick-floor export matched all three 301-frame digests. The chart compares 151.4° with 0.9° at 4.48 s. The [export](docs/slick-floor.svg) embeds both complete trace digests in its description.

Graph tests cover signed travel, absolute drift, close threshold readings, flat traces, common controller scales, alignment at four widths and the zoom window. The DOM fallback test advances a controlled playback clock. It checks autoplay, a change to reduced motion, the fall at 4.30 s, and quarter-speed playback that stops at the end of the selected window. These checks establish sample alignment only. Browser layout, frame delivery and human comprehension remain open.

The replay audit also checks reconstructed gravity, gyro and driven joint samples through the terminal pose. The graph and exported SVG increase precision together when ordinary rounding hides the first difference. Selecting a lateral course exit switches to the matching sideways trace. A failed load disables export until a verified trial is restored. DOM emulation exercised both the standalone archive and the built live interface with a separate Node worker. An independent rerun of the live slick-floor export matched all three trajectories and their motion measurements.

## Inspecting the split

The guided replay has a separate presentation clock. In the six-second slick-floor example, **Watch split** rewinds to 1.50 s, slows before 2.00 s, holds at 2.02 s and stops at 4.48 s. The default lag trial instead holds at 2.04 s. Automated checks cover the 600 ms hold, pause, cancellation on reduced motion, manual inspection and continuing past the gap. A delayed render callback can skip presentation frames. The input tape and physical timestamps stay fixed.

The six-second [three-signal comparison](docs/signals.svg) uses the same cursor on every plot. At 4.48 s the original had 151.4° tilt, 2.0 cm forward travel and 45.3 cm sideways drift. The normal-grip walk had 0.9°, 47.6 cm and 3.5 cm respectively. Those are simultaneous readings. Completion uses the final position and fall history.

At the archive optimization checkpoint the offline file went from 70,833,806 to 43,342,680 bytes (38.8% smaller). A direct comparison with the previous build matched all 87 metadata entries and every decoded sample table byte for byte. The serialized trial archive dropped from 59.74 MB to 32.24 MB. The archive test checks the block digests and original JSON row digests across all 57 distinct sequences reconstructed from 403 blocks. A smaller file alone cannot establish startup speed or memory use in a browser.

### First visit test · proposed, no participants yet

Give ten new visitors the same starting view. Include desktop, phone and keyboard use. Record device, mode and time to first walking frame separately. Once controls are ready, ask “Can you make Microduck fall, then show what would have happened if one thing had stayed the same?” Give no directions. Stop at 60 seconds or when they finish explaining.

Score unaided experiment start and correct explanation separately. For the latter, require a comparison on screen and a description of the shared starting point, the one change and both outcomes. Record the first obstacle, the elapsed time and any help. Count assisted attempts as misses. The target requires 9/10 on each measure, raised from the original proposed 8/10. Use the [private scoring worksheet](docs/visitors.md) and report aggregate counts by device. This small formative test cannot estimate population success rates.

## Controller response order

The [response report](reports/responses.json) compares the baseline with and without one disturbance. Each time below is the first unequal sample relative to onset, measured at 50 Hz. There were no changes to policy weights, physical parameters outside the selected intervention or scoring.

| Disturbance | Comparisons | Raw sensors | Policy sensor input | Output offset | Applied motor target | Physical state |
|---|---:|---:|---:|---:|---:|---:|
| Push, including both balance examples | 6 | +20 ms | +20 ms | +20 ms | +40 ms | +20 ms |
| Lower friction | 4 | +20 ms | +20 ms | +20 ms | +40 ms | +20 ms |
| Sensor lag | 4 | +40 ms | 0 ms | 0 ms | +20 ms | +40 ms |

These are deterministic examples with the same controller and delay model. Events grouped within one tick cannot be ordered more finely from these samples. The target is a commanded position. The log does not measure actual servo torque, thermal state or hardware bus delay.

![Four aligned controller response plots showing unequal motor targets and the same measured knee angle at 2.02 seconds](docs/response.svg)

For 160 ms of lag, the controller first read the 1.84 s sample at 2.00 s. At 2.02 s the delayed and reference targets for the left knee were −3.6° and 37.9°, respectively. Both driven knee angles were still 4.6°. By that cursor time the sensor sources had advanced to 1.86 s and 2.02 s. The first difference in physical state was at 2.04 s.

After building, `python3 -B tests/response_reference.py` reconstructs the report from the raw arrays. It checks the actuator order and default pose against pinned upstream files and verifies all 34 sensor entries and all 56 target entries at their respective first changes. The archive check independently binds each displayed response to the same report. The trace audit rejects changes to the reported joint even when all physical hashes still match.

The CLI reproduced all three 301-frame runs from a live worker export. Changing only the reported sensor source by one tick caused the audit to reject the export. The previous version 1 export also passed the physical rerun. These checks ran locally under Node with DOM emulation. Browser layout, scrolling and touch remain unverified.

## Does a successful controller change generalize?

The [worked slick-floor case](docs/slick-floor.md) is explicitly selected on the playground. Its 12-second result, five examples and 80 development missions remain separate. On the development fleet Current finished 36 and Low tilt gain finished 33. The rule gained six finishes and lost nine. Its separate single-walk success cannot outweigh those losses. The [additional 76-setting screen](docs/rule-example.md) gives counterexamples or no-gain evidence, never a population estimate.

The regression suite checks the selected tape, refusal of a similar but different recording, the bounded coefficient change, preview units, de-duplication of loss and fall, paired replay hashes and both exported decision pages. The standalone archive check reads the packed poses for all three rules. The optional DOM check in `tests/slick-lesson.mjs` substitutes the renderer while exercising real simulation. Human comprehension still needs a visitor study. Ask participants to identify which rule finished the first walk, how a rule could finish more missions and still be rejected, and why the published Update has different totals.

## Path training

The [protocol and outcomes](docs/warehouse.md) cover one drawn route, a clear floor and four separate disturbance settings. Run `npm run warehouse:check` after local setup. The check reproduces 120 MuJoCo integrations across five training studies. These include 60 training attempts, 30 paired evaluation attempts and 30 identical repeats. Repeats detect numerical changes and never increase sample size.

The useful interaction test starts with the first timeout. Ask a visitor why the robot in the bay still missed, which settings changed, and whether training for a push helped on slick flooring. A correct answer distinguishes a sustained zero command from physical position, steering from gait, and separate training runs from a general-purpose fix. The last question requires a separate transfer test of the push-trained settings. The published warehouse measurements only compare each independently retrained policy to the clear-floor one.

Local validation includes the live worker in a DOM harness, the standalone replay, and an independent source review. The review led to separate actions for challenging a saved controller and retraining it. The placement review found two ambiguous interventions. Changing type and site simultaneously now blocks paired tests. A move with identical trigger ticks withholds verification. The epoch rows identify each winning speed and gain. The browser measurement captured zero states on this machine. No browser speed, layout, axe or human-completion result follows from the DOM tests. The CI browser walk checks keyboard editing and dialog width on live and recorded pages.

### December 21 · Route decision audit

The walkthrough in [tests/warehouse-path.mjs](tests/warehouse-path.mjs) exercised the bundled worker and the offline example. It selected the starting run at tick 141, opened the published study with 160 trajectories and returned to the same run and tick. The live check placed sensor lag at the second turn, switched between setup and the clear replay, then tested timed hazards. It verified the following outcomes against the exported settings and trace hashes.

| Sequence on the example route | Evidence | Expected decision |
|---|---|---|
| Train on a clear floor | 2 to 3 finishes. Mean time fell by 2.58 s on the two shared finishes. | Use the trained controller here. |
| Add low traction | 3 to 1 finishes with identical settings. | Challenge failed. |
| Retrain on low traction | 1 to 0 finishes. Test 02 entered a red zone. | Keep the saved settings. |
| Reopen saved training, test a push and retrain | The push test used the earlier clear-floor settings. Retraining reproduced all three pre-change hashes and took finishes from 2 to 3. | Use the new settings for this route. |

The [decision tests](tests/warehouse.test.js) cover equal totals with different failed pairs, new hazards despite a time gain and withheld comparisons. The [event walkthrough](tests/event-path.mjs) checks a 29-edit history, two successive undos, original hash restoration after a mixed comparison and entry to Path training. The [control-loop check](tests/loop-scope.mjs) verifies 1.80–4.30 s on the reference fall, full-range inspection and joint selection.

An independent source review found two faults. A losing retrain could become the next test's reference. Leaving the editor could display the wrong hazard on a paused replay. The reviewer confirmed both fixes in source. The browser walk recorded zero states. The DOM harness exercises physics and interaction logic with a rendering fallback. Layout, touch hit testing, keyboard focus in a real browser, axe, WebGL and human task completion remain unmeasured for this revision.

For the next observed usability session, ask a visitor to find the saved route, identify the lost delivery, say which controller will be tested next and explain whether the 80-mission decision includes their route. Record the first wrong turn, elapsed time and whether they recover unaided. The success criterion requires all four answers, including the study boundary.

Local checks passed with 336 JavaScript tests and 37 Python tests. The build, lint, formatting, Python lint, route reproduction and 136-file delivery check passed. The broader live DOM walkthrough matched 40 staged traces before the switch was held. Offline checks covered 35 map cells, 26 paired regressions and 12 comparisons. These are software checks, separate from visitor success rates.

### December 21 · Combined hazards and route investigation

| Job | Regression and evidence |
|---|---|
| Keep the route through investigation | [Display walkthrough](tests/warehouse-display.mjs) checks follow camera dispatch, epoch, selected motor and cursor, then jumps backward through two out-of-order spatial triggers. |
| Test the controller under combined hazards | [Worker walkthrough](tests/warehouse-path.mjs) changes all four settings. The stress test withholds attribution. The subsequent retrain uses the same policy as its starting point and reproduces all three stressed reference hashes. |
| Identify which sensor changed | [Physics checks](tests/warehouse-hazards.test.js) exercise a directed push, friction, contact adhesion and a placed gyro-only delay. The reference sensor tape remains current outside the selected group. |
| Explain the learning algorithm | The search plot shows cruise speed versus steering gain. The training winner is marked by reward. Fresh-seed results drive the decision. No visitor comprehension score has been measured. |
| Trace a motor | [MuJoCo parity test](tests/feedback.test.js) checks 14 motors at five signed target offsets including saturation. [Full trace parity](tests/servo-trace.mjs) compares 8,400 samples after the build. [Control interaction](tests/loop-scope.mjs) exercises the four blocks, delayed command handoff and terminal frame. |
| Verify framing | [Numerical camera check](tests/warehouse-framing.mjs) projects CAD bounds for 145 poses, four aspect ratios and two cameras. All 1,160 projections fit. The tightest clearance was 2.04 px on the 320 × 140 wide view. |

Run `npm run warehouse:check` for the pinned results, all 18 reference overlays and the projection check. After a build, `npm run live:dom` uses the project DOM harness and `npm run fallback` exercises the recorded experience. The display probe checks arguments to a renderer. The browser test in `tests/browser.mjs` separately requires a real canvas and switches cameras.

An independent review found a timed hazard could disappear when leaving a pending move. The first trigger also remained marked after jumping to a later one. Both were corrected, along with restoring the active pane and selected joint. The independent reader confirmed these in source. No browser states were recorded. Real-device whitespace, contrast, focus, WebGL draw latency, axe results and the effect on first-time task completion remain open. The recorded pose overlay adds roughly 1.31 MB compressed to the initial live page. Recheck startup time on the target device.

The combined-hazard revision passed 345 JavaScript tests, 37 Python tests, lint, the build, the 136-file delivery check and the live and offline route walkthroughs. The packaged live resources measured 11,040,652 bytes on the local transfer check. The standalone file measured 88,220,676 bytes. The full servo trace had 560 samples at the torque limit. Maximum absolute error was 2.22 × 10⁻¹⁶ N·m.

### Factory run and motor limits

The [worker walkthrough](tests/warehouse-path.mjs) checks the handoff from setup to the main screen and custom starting speed, steering gain and epoch count. It selects epoch 1, attempt 1 at tick 102, adds a timed push in a draft, investigates the committed trial, resumes the draft and checks that the timed push remains. It also checks cancellation of a second setup and the explicit return to walking. The [display probe](tests/warehouse-display.mjs) cancels the first run before a worker response.

[Pinned training budgets](reports/warehouse-budgets.json) cover 1, 3 and 5 epochs with disjoint training and evaluation seeds. Each budget repeats its evaluations and checks the exact same starting trajectories. Independent calculations in [the factory physics tests](tests/warehouse-hazards.test.js) check all 363 speed and turn requests in the first trained delivery to within 10⁻⁷, followed by a 25-interval stop within the drift bound. The [servo tests](tests/feedback.test.js) check joint stops, servo gain, clipping, command queue and physical torque independently of delayed sensors.

An independent review found a selected training attempt could silently revert to the default test while an edit was pending. This led to the draft regression above. The review of the source passed after the correction. Zero browser states were measured. The DOM suite exercises the map fallback. The [camera check](tests/warehouse-framing.mjs) projects 145 poses through two cameras at six sizes, including short desktop stages. This checks geometry only. WebGL pixels, spacing, keyboard focus visibility and screen reader behavior remain open.

The full suite passed 348 JavaScript and 37 Python tests during development. The subsequent 13-test controller run included the added out-of-range target case. The initial offline walkthrough caught a navigation leak from the published fleet study into the paused walk. The final live and offline DOM walkthroughs both verify that **← Walk → Investigate** opens that walk’s incident again. The final build, lint, 136-file delivery check, 18 recorded overlays and 1,740 numerical camera projections passed locally.

### Four views of a single delivery · December 21

The [bundled worker walkthrough](tests/warehouse-path.mjs) exercised the [40 ms example](docs/product-evidence.md). With the same two successful starts the mean saving was 0.87 s. The third retrained delivery entered the keep-out area at 9.78 s. The verdict stayed **Keep the saved controller** despite the lower cost. The selected trial, reported hash and tick matched the export. At the delay trigger, tick 93, the gait decision was at 1.86 s, the encoder reading at 1.82 s and the tracker reading at 1.84 s.

The [cost tests](tests/warehouse-cost.test.js) cover equal or zero delivery counts, a break-even point, unverified repeats and multi-hazard challenges. With a 10 s reset, time per clear-floor delivery was 20.82 s starting and 7.25 s trained. The same test pairs supply both the route decision and the cost calculation.

An independent review found a state loss. Discarding edits silently restored the default 10 s assumption. A second independent source and DOM check reproduced the corrected behavior at 55 s and 0 s. No browser states, accessibility scores or human timings were collected. The camera test passed 1,160 geometric projections. It does not measure text or layout.

The local suite passed 353 JavaScript tests and 40 Python tests. A new [concurrent reader test](tests/write-artifact.test.js) passed separately after a verifier encountered a partially written archive during a parallel build. Use `npm test` to include it in future runs.

Run `npm run build`, `npm run delivery:check`, `npm run fallback`, `node tests/live-dom.mjs --warehouse` and `npm run run:check` in sequence. These checks passed with cached simulator inputs. The offline walkthrough used DOM emulation. The live walkthrough used the bundled MuJoCo worker with a map fallback. See [release checks](docs/release-readiness.md) for the remaining browser, distribution and container requirements.

### Factory telemetry and motion review · December 21

The prior route trace was 58 CSS pixels high on desktop and 42 on a phone. The [new timeline](frontend/warehouse-scope.js) uses the walk’s 107 px chart class and spans the full laboratory grid. Its expanded height is 32% of viewport height, bounded to 188–356 px. At 1100 px and above, both workspaces use the same column definition. These are stylesheet dimensions. No rendered measurements were available in this session.

The [trace tests](tests/warehouse-scope.test.js) check independent endpoints, units, all 14 physical joint indices and the applied target clock. The [display walkthrough](tests/warehouse-display.mjs) checks hover without seeking, signal and joint changes, round inspection, expansion, Escape and state restoration. The [interaction guide](docs/warehouse.md#read-the-full-width-timeline) includes a sample timing exercise.

An independent reader reproduced a mismatch at tick 362. The same knee appeared to have two targets. The graph now stamps each channel, while the panel identifies the pose held from tick 360. The reader confirmed the fix and the restored direction cue using DOM emulation. No browser states were measured. Native popover behavior, touch, motion, accessibility scans and visual placement remain open. The [browser walkthrough](tests/browser.mjs) contains the checks to rerun with `npm run browser:both`.

### Factory fleet graph and decision scope · December 21, 2026

The previous Factory header opened the published straight-walk study. Its 41 and 47 finishes out of 80 say nothing about navigation on a drawn route. **Route fleet** now uses the active report. The independent study remains available under **Other study · 80 published walks**.

The following checks used the production worker under Node with a simulated DOM. The timed push used the default two-turn route, 3 N from 90°, three rounds and 12 training attempts. The screenshot supplied for review did not include a full route export. These measurements apply to the reproducible setup below.

| Test | Before | After | Decision on this route |
|---|---:|---:|---|
| Recorded clear floor | 2/3 | 3/3 | Test more starts |
| Live timed side push | 8/10 | 10/10 | Test more starts |
| Same settings widened to 20 pairs | 15/20 | 20/20 | Recommend the trained controller |
| Separate live four-hazard retraining | 0/10 | 0/10 | Keep the saved settings and recheck the route |

All 40 runs in the 20-pair test matched their repeats. The widened test preserved the trace hashes on both sides of all ten earlier starts. The trained settings gained five deliveries and lost none. The mean saving of 2.35 seconds uses only the 15 shared finishes. These are independent simulations of one robot. No hardware, multi-robot traffic or unseen route was tested.

**Reproduce locally** after `npm run build`

- `node tests/warehouse-display.mjs` opens the recorded route. The left trace of test 01 ends in the dock but times out. The stop request lasted 18 ticks (0.36 s) of the required 0.50 s. Inspect the other trace to see the trained run dock at 7.26 s.
- `node tests/live-dom.mjs --factory-fleet --from-ten` opens the Factory graph on ten timed pushes and requests the wider test from that graph. The [worker walkthrough](tests/warehouse-path.mjs) checks bar values and every plotted point against the exported runs. `node tests/live-dom.mjs --factory-fleet` runs twenty pairs directly.
- `node tests/live-dom.mjs --warehouse` covers challenges, retraining, combined hazards, saved drafts and cancellation. `npm run fallback` checks the offline edition and the separate study.
- For a visual check, choose **Factory route → Side push → Use timing**, select ten pairs, train and open **Route fleet**. Pick test 01, inspect either endpoint, reopen the graph and close with Escape. Check the replay cursor and the route advice. Open **Other study · 80 published walks** separately and return. The [browser script](tests/ux-review.mjs) checks the recorded navigation and captures the graph. Browser geometry, WebGL rendering and user comprehension remain unverified.

### Factory training choices · December 21, 2026

The original plan joined attempts and tests with an arrow. The two counts answer different questions. Training selects a navigation controller. Testing freezes the settings and repeats each side. Setup now shows the total simulation cost. Mission control recommends the next experiment from the actual paired outcomes. A round button replays the best-scoring practice run. Extra training is explicit and reversible.

| Example route experiment | Measured docking outcomes | Interpretation |
|---|---|---|
| Clear floor, three versus five rounds | 3/3 → 3/3, 0.19 s faster across all three shared finishes | No added deliveries. Check additional starts. |
| Same clear-floor winner, timed side push | 3/3 → 2/3, then 3/3 after retraining | The fixed controller went off the map on test 01. Recovery on three starts is preliminary. |
| Same clear-floor winner, timed slick floor | 3/3 → 1/3, then 0/3 after three rounds of retraining | Training lost the only delivery the saved controller finished. |
| Same slick floor, three versus five retraining rounds | 0/3 → 1/3 with one new safety failure | Five rounds still lost test 02 against the saved controller. The one gain elsewhere leaves the same aggregate count as saved. Keep the saved controller. |
| Separate timed push training from the original starting settings, widened from 10 to 20 starts | 8/10 → 10/10, then 15/20 → 20/20 | The first ten pairs repeated. This supports a switch only on this route under these conditions. |

These are simulations through the bundled worker in a DOM harness. The additional search reuses development starts. No held-out release claim follows. The published 80-walk study, gait network, optimizer and promotion criteria are unchanged.

- Run `node tests/live-dom.mjs --warehouse` for practice, undo, challenge, retraining, draft preservation and isolated investigation logs. The longer search originally leaked spans into subsequent hazard checks. Each experiment now exports its own log.
- Run `node tests/live-dom.mjs --warehouse --training-challenge` for the slick-floor sequence. In the app choose **Load example route & results → Challenge trained settings → Slick floor → Use timing → Test trained settings**. Retrain, open **Review training**, try five rounds and compare the route decision with the practice result. Undo should restore the three-round result.
- Run `node tests/live-dom.mjs --factory-fleet --from-ten` for the independent wider push check. Run `node tests/warehouse-display.mjs` for recorded controls, cancellation at a selected sample and the completed-results header after leaving a pending 20-start draft.
- No browser states were measured. Source review prompted clearer controller labels, explicit test-cost arithmetic and accessible practice counts. Visual fit, screen-reader behavior, keyboard operation in a real browser and first-time comprehension remain unmeasured.

### Training effort and transfer to new starts · December 21, 2026

Question — Should we automatically spend more simulations on clear-floor training? Freeze the [one-, three- and five-round winners](reports/warehouse-budgets.json) and run the same two-turn route under five conditions. Include the untrained navigation settings. All four use the same frozen walking network.

| Condition | Starting | 1 round | 3 rounds | 5 rounds |
|---|---:|---:|---:|---:|
| Clear floor | 5/5 | 5/5 | 5/5 | 5/5 |
| Side push, 3 N | 2/5 | 5/5 | 5/5 | 5/5 |
| Grip 0.35 | 0/5 | 1/5 | 0/5 | 1/5 |
| Adhesion, 2 N | 4/5 | 5/5 | 5/5 | 5/5 |
| Sensor lag, 40 ms | 0/5 | 3/5 | 2/5 | 1/5 |
| **Docked** | **11/25** | **19/25** | **17/25** | **17/25** |

The biggest difference between the trained settings appears under sensor lag. On seed 8404 the delayed feed began at 2.50 s. The five-round winner crossed a keep-out boundary at 7.14 s. The three-round winner docked at 10.30 s and the one-round winner docked at 11.72 s. This is one failure witness. The screen cannot establish its cause or rank training budgets generally.

**Decision.** Retain three rounds as the reproducible reference. Offer one for quick feasibility and five for a deliberate follow-up. Test more operating conditions before expanding the search. Training used one optimizer seed and the existing per-round noise schedule. No outcome here updated any parameters. These five new development seeds are disjoint from both the five training seeds and the 20 route starts. The seeds repeat across conditions. Treat the 25 results as a balanced scenario table with five noise sequences, without assuming independent random sampling or reporting a population confidence interval.

**Reproduce.** After setup run `npm run warehouse:check` to reproduce the reference, then `npm run warehouse:screen`. The [script](experiments/warehouse-generalization.js) checks the clear-floor recipes and runs 100 deliveries with one independent reset and repeat each. It checks matched prefixes, changes in command and policy output, effective hazards and identical repeat hashes. [Outcomes and trace hashes](reports/warehouse-generalization.json) are fixed. This is a separate development check. It cannot qualify a drawn route or change the published study.

**Computation.** A running delay previously sampled the full model once before and again after looking up the sensor queue on every tick. A second sample is necessary only at onset. The optimized path eliminated 17,496 redundant reads across the 40 delayed simulations, including repeats. Replaying the full screen before and after gave byte-identical reports. The count describes avoided reads, with no claim about browser latency.
