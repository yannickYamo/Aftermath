# Bringing a speed controller into Aftermath

## Test your own walk

1. From a clean start, open **New experiment → Single walk**, add **Slick floor** and **Push**, and select **Run both conditions**. To reproduce the regression case, first set friction to 0.20, force to 3.5 N and source to 315°. Two pushes arrive at 2 s and 8 s.
2. Open **Investigate → Policy lab** or **Test a speed rule**. Check the original settings, duration and outcome. Both disturbances stay in this test, even after a replay that removed one.
3. Choose **Early slowdown**, **Gentler slowdown**, a compatible ONNX file or **Adjust how quickly Microduck slows down**. For your own settings, set the three gains and choose **Apply settings**. Click **Test rule on this walk**. A fresh repeat must match your original. The lab runs the speed rule twice from reset and checks that the two traces match. Only the speed command law changes. All policy decisions use the sensors the robot receives, including any delay.
4. Compare falls, finish, forward progress and distance off center. Scrub the dashed mint original and solid yellow alternative together. Read requested speed separately from actual movement. The rule runs from reset. Earlier changes in gait can alter how Microduck enters a disturbance.
5. Save the JSON comparison for its original identity, gains, model and trace hashes, first speed, motor and motion changes, paired positions and sampled speed requests. The last speed sample holds the final nonterminal request. The current-walk format `aftermath-current-walk-v1` is distinct from the SDK development report. Keep the original walk in Black box to rerun it later.

The live worker accepts manual combinations, individual settings and seeded programs. In recorded mode you can review your walk and open separate examples. Scored fleet missions and curated study cases stay outside this interactive test. Results from one walk cannot change the release decision.

**Try one change.** A missed walk suggests a bounded change to one coefficient. The question is a hypothesis. A short walk suggests keeping more speed, an off-center walk tests tilt response, and a fall tests angular speed feedback. The editor computes requested speed on three example IMU readings. Changing a field hides the previous result and blocks testing or exporting the previous rule until you apply or discard the draft.

**Can it finish?** offers a rule on the default 12-second slick floor before or after comparing grip. The live lab checks the experiment settings and measures the result on your machine. The recorded edition requires the exact [reference trace](slick-floor.md). Custom live experiments keep the general speed-rule editor.

## Does the result hold on five other missions?

After testing your walk, choose **See this rule on 5 more missions**. Both presets and the [selected slick-floor rule](slick-floor.md) have saved MuJoCo results. For another compatible ONNX file, **Run this rule on 5 more missions** runs 20 simulations locally. Each of five conditions uses Current and the selected rule, each twice. The check requires matching repeats and verifies the rule digest, gains, conditions, simulation versions and finish scores. The JSON export retains both the rule identity and the evidence.

Keep your original verdict in view. Early slowdown passed all five examples but lost the custom slick floor and push walk. One start per example cannot establish reliability. Choose **Test this rule on the development fleet** for the next step.

## Test this rule on the fleet

**Does one success survive a different part of the stride?** The development fleet in Policy lab keeps the rule's ONNX identity and changes the start time of the disturbance. Four conditions at 20 start times give 80 paired missions. The [schedule](../frontend/policy-lab-schedule.js) uses the moderate study's disturbance magnitudes. Its onset ticks are separate from training, validation and the moderate, severe and follow-up evaluations. All runs start from reset. A rule can change the gait before the disturbance.

| Separate comparison | Current | Tested controller | Gained | Lost | Verdict |
|---|---:|---:|---:|---:|---|
| Development fleet · Early slowdown | 36/80 | 46/80 | 15 | 5 | Hold |
| Development fleet · Gentler slowdown | 36/80 | 36/80 | 2 | 2 | Hold |
| Development fleet · Low tilt gain | 36/80 | 33/80 | 6 | 9 | Hold |
| Published moderate study · learned Update | 41/80 | 47/80 | 13 | 7 | Hold |

Compare within each row. Current is the same walking policy throughout. The times differ across the development and published fleets. Comparing 46 directly with 47 would confound controller and timing. Choose a condition or mission to inspect the two measured paths and endpoint margins. Each mark represents one start. The chart replays sampled coordinates from measured simulations.

**Try your own settings.** A bias of 1.15, tilt gain of 0.5 and turn gain of 0.02 exercises the live path. Both controllers run twice per mission. Start with four missions, add 16, then add 60. A full custom test requires 320 local simulations after the five checks. Stopping drops the incomplete group. Save the completed result before switching rules. The built-in presets open their [recorded pairs](../reports/rule-fleet.json) immediately, including in **Separate examples** offline.

A lost finish or new fall in your originating walk, the five examples or the development fleet blocks advancement. More runs can help diagnose the failure. A rule that adds finishes and preserves every previous finish without new falls can advance to independent testing. The lab never promotes it automatically. Repeated trials on these starts are exploratory. A release requires freezing the rule and testing unseen starts.

**Inspect the outcome.** The verdict names the condition with the most regressions. A new fall and lost finish on one mission count once here. Inspect the first such mission or a gain. Live mode re-integrates both controllers from reset on demand and checks their full digests against the fleet evidence. Offline, each saved rule includes one gain in 3D. The remaining missions have their measured top views. Save a one-page SVG or the paired JSON at any completed stage. [See a complete example](rule-decision.svg).

**Reproduce.** Run `npm run rule-fleet:check` to regenerate the 160 pairs in memory and compare every result byte for byte. With the optional Happy DOM setup, `node tests/rule-fleet.mjs` exercises editing, cancellation, all three stages and the exported report. The JSON contains the original walk summary if present, five example results, paired mission evidence and the decision. The fleet evidence uses `microduck-rule-fleet-v1`. It includes the model digest, runtime revisions, repeated trace hashes, unrounded scores and paths sampled every 100 ms.

## Inspect the separate examples

Open **Engineering → Policy lab → Separate examples** (on narrow screens, **Results → Policy lab**). The early slowdown example finishes all five development walks. Select **40 ms lag**. The duck reaches 454.43 mm forward, only 4.43 mm beyond the goal. Inspect the path with the slider. The first different request comes at 0.04 s, the first motion difference at 0.08 s, and lag starts at 1.56 s. Slowing down changed how the duck *entered* the disturbance. This comparison cannot establish that the rule sensed a problem and recovered.

**Keep VelStand as the default.** These are hand-written examples on a known development timing. No training, fleet deployment, changes to the [release decision](release-api.md) or hardware actuation occur here.

## Read the two walks

**Current** asks the walking network for 20 cm/s. **Speed rule** can reduce that request based on the observed tilt and rate of rotation. The same frozen network turns the request and sensor readings into targets for all 14 joints. Both controllers are active from reset.

1. Choose **Early slowdown** and select **40 ms lag**. The base walk passes the forward goal but ends 91.64 mm outside the lane. With the rule, the duck makes less forward progress but stays in bounds. The lateral limit explains why the longer walk failed.
2. Keep that condition selected and choose **Gentler slowdown**. This is the SDK’s hand rule. It and the base controller finish three of five tests. Both miss the lane in this case. Switch back to **Early slowdown** and select **0.25 grip** to see a different gain.
3. Move the chart slider to compare positions at the same time. The dashed mint path is Current. The solid yellow path is Speed rule. The first request and motion differences are measured at 50 Hz, so a difference may precede the first 100 ms chart step.
4. In the live lab choose one condition or all five and select **Run example checks**. Check the source label. Selecting a built-in rule opens a recorded result even on the live page. A completed live check replaces it with measurements from this device.

The result opens on a lost finish or new fall when present. Otherwise it keeps the condition being inspected if available, with the delay example as the default. A successful finish shows its smaller clearance to the forward or sideways boundary. A failed finish identifies a fall first, then a forward miss, then a lateral miss. The report retains both coordinates, including when a walk crosses both limits. A before-disturbance motion difference means the comparison alone cannot demonstrate recovery from that disturbance.

**What to carry forward.** A gain suggests a fresh test with more disturbance timings. The measured differences can arise before the disturbance starts. These developer examples have one onset, separate from Mission control’s learned supervisor and rollout. The sample report, model and runtime identity are reproducible development evidence. Their scores never enter fleet rollout decisions.

## Repeat the check

Use Node 22.22.0 in the checkout. [Prepare the pinned local assets](../README.md#build-locally) before running MuJoCo. The SDK creates files with exclusive access. Choose a new destination when repeating the sample command. The following example uses the same parameters as **Early slowdown**.

```sh
npm run --silent policy -- sample .artifacts/mine.onnx 1 4 0.12
npm run --silent policy -- check .artifacts/mine.onnx
npm run --silent policy -- run .artifacts/mine.onnx > .artifacts/smoke.json
npm run --silent policy -- replay .artifacts/mine.onnx .artifacts/smoke.json delay
npm run --silent policy -- replay .artifacts/mine.onnx reports/policy-lab-cautious.json
```

- `sample FILE` exports the hand rule by default. Pass all three numbers to change it.
- `check FILE` validates the graph envelope and bounds and prints the profile, digest and gains. It makes no behavioral judgment.
- `run FILE [case]` evaluates one of `clean`, `push`, `delay`, `slip`, `combined` or the default `all`. Each condition needs four MuJoCo walks. A valid report exits zero even if performance got worse.
- `gate FILE` runs all five conditions. Exit 2 indicates a lost baseline success or an additional fall, even if another case improved. Exit 1 means the run failed or the inputs were invalid. Exit 0 only means this smoke check found no such regression. This check has no release authority.
- `replay FILE REPORT [case]` runs physics again. Full replay requires the same serialized evidence including all physical digests and summaries. Selecting a case checks the model, runtime metadata and requested pair only. It cannot attest to the aggregate. Measured timings can vary and stay outside physical equality. Use the SDK's own JSON field ordering. Cross-runtime disagreements should be investigated with the original runtime.

From JavaScript in the project root, the same SDK is available without npm.

```js
import { exportSupervisor, evaluate, replay } from './experiments/policy-lab/index.js'

const model = exportSupervisor([1, 4, 0.12])
const report = await evaluate(model, 'delay')
console.log(report.evidence.outcome)
await replay(model, report)
```

Expand **Bring your own speed rule** to inspect the three gains and the local SDK example. **Load ONNX** validates the model on the device. Rejection leaves the previous rule and evidence intact. Successful import clears the previous evidence until the new model is tested. In the live lab choose **Test rule on this walk**, or switch to **Separate examples** and **Run example checks**. **Save ONNX** writes the active profile. **Save this comparison** exports the current walk report. **Download evidence** exports the SDK example report. The recorded edition supports inspection, model validation and the two sample reports. Custom simulations require the live worker or SDK. Closing the tool stops scheduling new walks. One in-flight walk may still finish.

## Model contract

[The exporter and loader](../frontend/policy-lab-model.js) share the `microduck-imu-gemm-v1` contract. This 164-byte ONNX model uses IR 8, opset 13 and one DOUBLE Gemm. Only three coefficients may vary. The loader checks exact length, reads the three fixed slots, validates bounds and re-encodes the whole envelope. Every byte must match. Unknown operators, metadata, alternate encodings, external tensors and other layouts fail closed. Export through this SDK even if another model computes an equivalent function. The digest identifies the file. It does not authenticate the author.

| Quantity | Representation |
|---|---|
| `imu` | DOUBLE [1, 2] containing tilt in radians and angular speed in rad/s |
| Tilt | Arccosine of clamped negative observed gravity Z, from observation index 5 |
| Angular speed | Euclidean norm of observed gyroscope components at indices 0–2 |
| `W` | DOUBLE [2, 1], negative tilt gain followed by negative gyro gain |
| `B` | DOUBLE [1], starting multiplier |
| `multiplier` | DOUBLE [1, 1], the raw affine result before clipping |
| SDK parameter order | Bias 1–1.35, tilt gain 0–4, gyro gain 0–0.12, all inclusive |

The host clips the result to [0, 1], multiplies by 0.20 m/s and rounds to float32 for VelStand input 48. [The frozen controller contract](../frontend/contract.js) evaluates the equivalent formula with the imported coefficients. User-supplied graphs never execute in a general ONNX runtime. The IMU features come from the same delayed observation that VelStand receives. The supervisor has no access to future inputs, contact forces, world position or the active condition. The existing network, 14 motor channels, four physics substeps per control step and motor command queue all stay intact.

**Interoperability check.** The optional [reference test](../experiments/policy-lab/verify_onnx.py) sends only SDK-generated examples to ONNX Runtime. With NumPy 2.5.4 and ONNX Runtime 1.31.1 on CPU, all 130 synthetic input vectors produced the same clipped float32 request as the host. The largest absolute multiplier error was 2.22 × 10⁻¹⁶. This measures two graph examples on common inputs. It cannot establish general graph support or trajectory parity across engines.

```sh
python3 -B experiments/policy-lab/verify_onnx.py
node --test --experimental-test-isolation=none tests/policy-lab.test.js
```

## Evaluation record

The [benchmark](../frontend/policy-lab-benchmark.js) uses the [development protocol](../experiments/recovery/protocol.json) at tick 78. All conditions use one deterministic reset and six seconds at 50 Hz. Each controller runs twice from reset. A new result requires identical per-controller repeat digests, matching reset states and physical configuration, checked inputs, actuator history and effective friction. A policy swap applies from reset. For a causal disturbance-removal experiment, use the playground and its additional prefix and intervention checks.

Each candidate has five paired tasks and ten unchanged repeats, totaling twenty simulations. The two sample reports were independently regenerated in full. The baseline appears in both reports. This duplication does not increase the number of unique baseline tasks. There is one observation per case, insufficient for statistical confidence intervals or an operational reliability estimate.

| Development case | Current | [Gentler slowdown](../reports/policy-lab-rule.json) | [Early slowdown](../reports/policy-lab-cautious.json) |
|---|---:|---:|---:|
| Clean | 650.7 | 650.7 | 581.7 |
| 3 N push for 100 ms | 630.3 | 622.8 | 500.9 |
| 40 ms sensor lag | 489.4 × | 481.6 × | 454.4 |
| Friction 0.25 | 182.8 × | 161.0 × | 518.8 |
| 2 N push, friction 0.50 and 20 ms lag | 641.3 | 644.8 | 523.6 |
| Completed | 3/5 | 3/5 | 5/5 |

Numbers above are forward displacement in millimeters. A cross marks a missed task. Completion requires at least 450 mm forward, under 200 mm absolute sideways and no sustained fall. None of these walks fell. With lag, the baseline reached 291.6 mm off center, the hand rule 280.6 mm, and early slowdown 183.9 mm. A separate check on fresh timings would be required before recommending the change.

**What to archive.** Save the original ONNX, report and checkout revision together. The versioned `evidence` object records the profile, suite, gains, asset revision, MuJoCo and VelStand digests, conditions, times, full-precision finish, first request and motion differences, hashes and 100 ms path samples rounded to millimeters. The metric `velstandInferenceMs` gives per-side nearest-rank p50, p95 and p99 over all calls including repeats. It measures the frozen network only. It excludes the speed rule, IPC, physics and rendering. No warmup correction is applied. These wall-clock samples are machine-dependent.

## Engineering decisions and limits

- The SDK reuses the pinned simulator to keep queue semantics, IMU processing and trace validation consistent. A narrowly bounded profile limits model expressiveness and keeps arbitrary operators out of the worker.
- The observer uses unrounded data for the task and first change. Scrubbing uses the 100 ms display samples. The raw physics tapes can be recomputed locally. The JSON remains small enough for a CI artifact.
- The rule profile uses [1.15, 2, 0.04]. The early slowdown example uses [1, 4, 0.12], an endpoint of the permitted development range. No parameter search or optimization was performed. Neither example is the trained supervisor.
- Changes to the graph format require a new profile. Changes to timing, cases, measurement or gates require a new suite version. Preserve the original checkout and artifacts for replay. Repeatability on one runtime cannot establish hardware readiness.

## Reproduction log · 2026-12-19

On the local Linux checkout with Node 22.22.0 and an Intel Core i7-1365U, the SDK generated and replayed both five-case reports. Other checks were running concurrently. The recorded base and candidate inference p95 values were 0.452 and 0.461 ms for the hand rule study, 0.832 and 0.832 ms for early slowdown. Both sides use the same VelStand evaluator. These numbers cannot establish a difference in supervisor cost.

The case-only replay reproduced the early slowdown delay result. Increasing the saved forward distance by 10 mm caused verification to fail. Supplying the hand rule against the early slowdown report also failed. The three [automated tests](../tests/policy-lab.test.js) cover the interchange format, malformed files, independent repeats and fresh MuJoCo execution. A presentation test caught negative zero in a rounded path point that JSON serialized as zero. The chart export now normalizes that rounding artifact. Physical state and digests were unchanged.

A separate DOM emulation walkthrough switched example profiles, saved and loaded ONNX bytes, ran a fresh delay check through the local simulator, exported the report and rejected invalid bytes. Browser file selection, visual layout and human comprehension still need direct observation.

## Interface checks

A local DOM emulation exercise selected each of the five development cases, switched to each built-in rule and moved the shared time control to samples 0, 34 and 60. All ten case and rule combinations retained the selected task across the switch. The early slowdown lag example displayed the 4.43 mm clearance from the unrounded endpoint. The exercise excludes browser layout and file picker behavior.
