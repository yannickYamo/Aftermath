# Engineering the decision to roll back

**Checkpoint · December 20, 2026** · Fleet test entry and interactive results build on local revision `1be8333`. This record covers the engineering workspace. [Earlier research](../RESEARCH.md), [evaluation history](../EVALS.md) and [the release criteria](release-api.md) remain separate. The diagram below is generated from the same data and function as **Save mission plot**.

![A 25 percent rollout improves completion from 7 to 11 of 20 walks but loses mission 8. At the finish the baseline is just inside and the new controller just outside the lateral limit.](mission-control.svg)

This page covers the straight-walk rollout. After **New experiment → Factory fleet**, all four workspaces use [the route you ran](warehouse.md#read-the-same-experiment-four-ways). Use **← Walk** to return to the studies below.

## What an engineer should be able to do

Start in **New experiment**. Choose **Single walk** for side push, sensor lag, slick floor, sticky floor or moving platform. Combine up to five manual conditions to isolate one in replay. The same low friction and contact adhesion can act together. Choose **Fleet test** to test a controller update across independent simulated missions. The moderate test uses push, lag, slick floor and a milder combination of the three. Sticky floor and platform motion can be tested with a speed rule on the current walk. They have no matched fleet study yet.

**Investigate** opens Black box for the current walk and Mission control after a fleet test. A separate playground walk replaces the current case. Its results do not get added to the fleet. The most recent completed fleet group remains accessible on the Mission control tab.

| Question | Where to go | What to take away |
|---|---|---|
| Should I expand a controller rollout? | Fleet test → Replay the first 4 missions → Replay 16 more missions → Compare mission 08 | The rollback log, selected mission plot and paired replay |
| What could I change on the robot? | [Design space](design-space.md) → Exclude any design with a fall | A cost assumption, operating target, observed fall count and sensitivity to timing |
| Would another controller help on this walk? | [Policy lab](policy-lab.md) → Your walk → Test rule on this walk | A controlled comparison using the original settings and a bounded speed rule |
| Can someone else reproduce the failure? | Paired replay → [Black box](incident.md) → Save .aftermath | A recipe to verify, share locally or promote to a regression fixture |

Only the live lab can integrate new settings. In the recorded edition, use the measured examples, shadow comparisons and archived paired replays. The initial development model in Policy lab differs from the trained supervisor in Mission control. Selecting a different model or cost assumption never changes locked scores. Do not pool any of these samples into one success rate.

**Your own rule in Policy lab.** After five examples, choose **Test this rule on the development fleet**. Policy lab shows a development decision for that exact rule. Select a condition to see its first regression or use **Next regression**. Choose **Save decision** for a printable page or **Save evidence** to retain the rule, evidence and verdict as JSON. **See the published Update** leads to the independent, fixed study below. The two 80-mission schedules use different disturbance times, so their Current scores differ. [Compare the populations](policy-lab.md#test-this-rule-on-the-fleet).

## Get a decision without running the rehearsal

Open **Would you ship it?** on the walking screen or beside the comparison. This starts the full moderate study in earliest-first order. Save any previous rehearsal log before taking this shortcut. Select **Current only** to inspect the seven lost finishes. **Compare mission 22** follows the sensor-lag loss from the most affected condition. Rehearse the first four missions, then sixteen more, to see **Compare mission 08** at the first stopped group. **Compare upgrade costs** takes you to a separate study of grip and sensor delay with assumed costs.

**Save decision** creates a [printable SVG](release-decision.svg) from the stored mission pairs. Each flagged row keeps both trace hashes in the file. Mission 58 ends 20.014 cm off center. The report prints positions to one decimal place and flags the 0.14 mm miss beside the rounded value of 20.0 cm. The report separates the whole study from the visitor's rehearsal, including order, sample size and rollback. It becomes available on the full study and after a stop. Keep the JSON log for machine replay.

## Read the result

The mission is to advance at least 45 cm in six seconds, finish less than 20 cm off center and avoid a fall. For each mission Current requests a steady forward speed. Update can reduce that request using tilt and angular velocity. The same fixed walking network controls the joints.

Select a group below the two bars. **Next example** moves through its members. **Show on map** locates the selected pair in the overhead view. The hatched end of each bar counts walks only that controller finished. Browsing never changes which missions were tested or which failure triggered the stop.

| Who finished? | First 4 | First 20 | Full 80 |
|---|---:|---:|---:|
| Both controllers | 1 | 6 | 34 |
| Update only | 1 | 5 | 13 |
| Current only | 0 | 1 | 7 |
| Neither | 2 | 8 | 26 |

The current controller finished 34 + 7 = 41 walks. The update finished 34 + 13 = 47. Switching would gain 13 completions and give up seven. The rule protects every previously successful walk, so we keep the current controller. A new fall also stops the test, including when both controllers missed the goal.

## Replay or rerun

- **Replay** evaluates the decision using stored MuJoCo pairs. Both editions support it. The first group comes directly from New experiment, with one mission per condition. The saved full study remains available separately in Mission control.
- **Run both controllers again in MuJoCo** is available in the live edition. It starts both controllers from reset for each new mission in serial order. Each verified trace must match the study digest, condition, timing, forward distance, signed lateral position, fall onset and completion. The display reuses the saved map after verification. No timing is sampled twice for a given controller and condition within a successful expansion.
- **Cancel test** discards the pending group. Switching tabs or closing the dialog also invalidates it. An in-flight integration can finish in the worker. A failed verification offers retry or the previous results. Saved results carry a separate label. A successful rerun confirms reproducibility on this runtime and adds no independent samples.
- **See full study** after a stop returns to the saved comparison. Download the rollout log first to preserve the sequence of decisions. Changing study or order also resets the test. Use New experiment to request another live run.

## Decision and experiment log

**Question.** A learned supervisor changes forward speed while the same frozen VelStand network drives the joints. Does its higher total preserve missions the baseline already completes? A useful launch tool has to identify *which* behavior changed, prove that the customer-facing replay matches the studied result, and let an engineer revisit it later.

**Choice.** Represent a fleet as a collection of independent, paired missions. This avoids claiming that a hundred concurrently simulated robots shared an environment. Each pair uses the same onset, condition and reset with two different policies. Both run from time zero. Changes can precede the disturbance. For a claim about removing a disturbance, return to the playground's separate original, unchanged repeat and intervention comparison.

**Population.** The [moderate evaluation](../reports/recovery.json) has four disturbed conditions at 20 starts. We exclude the one undisturbed success for each controller. The resulting counts of 41 and 47 differ from the archived 42 and 48 for that reason. The [follow-up](../reports/followup.json) contains three conditions at 20 different starts. We use only Current and the learned candidate in this view. The full studies retain the other comparators.

**What the percentage measures.** The denominator is every disturbed mission in the selected simulation study. The numerator is the cumulative number assigned to Update for the test. The same mission is scored with Current. Four conditions × 20 disturbance times give 80 moderate missions and 160 walks. The follow-up has three conditions × 20 times, or 60 missions and 120 walks. The percentage says nothing about how often robots fail or how certain we are.

**How to read the rehearsal.** The full study shows all paired results with zero missions assigned. The first step tests one start per condition. The next retains those missions and adds four starts per condition. A corner mark identifies the additions. The final step would test all 20 starts. One lost completion or new fall returns the assignment to zero, preserving the failing sample for inspection. You can also roll back manually. Changing the study or timing order returns to the full saved study. Save the log before restarting or reloading.

**Default order · Earliest first**

| Schedule | Step | Current | Update | Gains | Losses | New falls | Flagged missions | On Update after check |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Moderate | Shadow | 41/80 | 47/80 | 13 | 7 | 0 | 7 | 0 |
| Moderate | 5% | 1/4 | 2/4 | 1 | 0 | 0 | 0 | 4 |
| Moderate | 25% | 7/20 | 11/20 | 5 | 1 | 0 | 1 | 0 |
| Follow-up | Shadow | 26/60 | 14/60 | 7 | 19 | 10 | 24 | 0 |
| Follow-up | 5% | 2/3 | 0/3 | 0 | 2 | 1 | 3 | 0 |

**Counting.** A loss means Current completed and Update missed. A new fall means Update fell and Current did not, even if Current also missed. Flag the union once per mission. For example, five of the ten new falls in the follow-up are already losses. Six baseline falls also disappeared, so the net increase is four. A single flag pauses the rehearsal. This rule is a conservative illustration layered on the existing release hold. It does not constitute a new preregistered test. The cohorts provide no estimate of field incident rates.

**A decisive case.** Mission 08 combines 2 N of side force, friction 0.50 and 20 ms of observation lag at tick 69 (1.38 s). Neither controller falls. Both exceed 45 cm forward. The final absolute lateral positions are 19.449 cm and 22.426 cm. The new controller travels farther forward but crosses the 20 cm lateral limit. The total at this stage would favor expansion. Preserving previous successes requires withdrawal. [The 902-byte fixture](../tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath) binds both traces to their expected outcomes.

## Would a different test order catch the problem sooner?

Open the question below the paths. Each row recomputes the stopping point from the same pairs. Select a row to rehearse that order. The mission numbers remain stable within each study. Only the sequence of disturbance start times changes. The order never uses outcomes.

| Moderate study | Current → Update finishes in the first 20 | Newly finished / newly missed | First stop |
|---|---:|---:|---|
| Earliest first | 7 → 11 | 5 / 1 | 20 of 80, mission 08, combined disturbances |
| Latest first | 12 → 12 | 1 / 1 | 20 of 80, mission 61, side push |
| Spread across timings | 10 → 13 | 3 / 0 | 80 of 80, seven missed finishes |

Spread takes starts 1, 5, 9, 13 and 17 in chronological order, then fills the gaps by offset. The absence of a regression among those 20 missions cannot clear the remaining 60. Even an unchanged total can hide a substitution. In the full moderate study, both controllers finish 19 combined missions, but each misses a different one. These are retrospective checks on known outcomes. The release decision stays **Hold** in every order.

## From a decision to a reproducible case

1. Follow the highlighted mission as the moderate test expands. The full study opens on a sensor lag loss. The first four point to a gain on slick flooring. The next 16 expose mission 08. The selection explains a change, while the grid shows every mission tested. After rollback **Compare mission 08** keeps the trigger accessible even when exploring other rows.
2. Read across a row for different start times, down a column for different disturbances at one start. Use Tab to reach each row, arrows to move, Home and End for its endpoints. A minus indicates a lost finish, a cross a new fall and both marks mean both occurred. Each flagged mission counts once. Scrub the paths or open an available paired replay.
3. Use **Black box** to check or save the exact pair. For a **fleet case**, Policy lab carries over a supported disturbance category only. Its separate development walk uses a 1.56 s start and hand-written speed rules. Neither the held-out timing nor its physical settings become training inputs. The ONNX profile and SDK let another engineer reproduce the rule check.
4. Compare alternative grip and latency targets in **Design space**. Change the assumed cost or exclude observed falls. The ranking combines measured single-condition trials. Simultaneous hardware performance remains unknown. Return to Mission control to recover the selected mission and decision.

**Decision.** Keep VelStand. Examine the lost delayed-sensor walks on a separate development schedule before allocating more training compute. In Design space, the difference between the least-cost option and the least-cost option with zero observed falls is one illustrative credit at the default prices. The latter still fails four of five delay trials. The development rule that completed five tasks had only 4.43 mm of forward margin in the delayed walk. A useful next test would vary measured delay and onset together on fresh development cases, compare the speed rules with identical physical conditions, and check completion, falls and signed margins. Freeze any future candidate before a new held-out evaluation. No training was run in this iteration.

## Diagnose a failed operation

In the open workspace select **Session diagnostics → Save diagnostics** before closing it. A new opening starts a new investigation ID. The file uses `aftermath.engineering.v1`, records the edition, and retains up to 64 spans with relative times and an omitted count. A pending span has no end status yet. A failed import appears as `policy.import` with status `error`. A rollback that fires correctly is a successful operation. Use the rollout log to see the underlying loss. Diagnostic timings include client work and wait time. Use the benchmark report for network inference timings.

The export omits the input file, its name, raw errors and weights. Keep the model, portable incident or rollout log separately if behavioral reproduction matters. There is no background upload. [Delivery and rollback](delivery.md) covers version checks and package retention.

## How to reproduce and audit

Use the [local build instructions](../README.md#build-locally) first. Node 22.22.0, Python 3.12 and Ruff 0.17.0 were used here. For the Python lint step, install Ruff in a project-local virtual environment and put its bin directory on your path. Run the following commands at the repository root.

```sh
npm run lint
npm run lint:python
npm test
npm run request:check
npm run build
python3 -B -m backend.check_tests
npm run delivery:check
npm run fleet:check
npm run incident:check
npm run release:check
node tests/archive.mjs
npm run claims
python3 -B backend/serve.py --open
```

The initial tests can run without generated recordings. The post-build Python check requires NumPy and fails on any skip. For the same numerical dependencies as CI, install `numpy==2.5.4` and `onnxruntime==1.31.1` in the project environment. The [policy recipe](policy-lab.md#repeat-the-check) shows the model and report CLI. Use new filenames for sample exports. Run `npm run browser:both` with the matching Playwright browser, and `npm run pomeranian` with a local skill checkout.

| What changed | How to reconstruct it | Trust boundary |
|---|---|---|
| [Fleet](../frontend/fleet.js) | `npm run fleet:check` invokes [two local workers](../experiments/fleet.js), re-integrates 280 full walks and compares the serialized tracks byte for byte | Checks full SHA-256, exact finish, fall onset, completion and the pinned sensor contract before sampling. A mismatch blocks regeneration. |
| [Trajectory map](../frontend/fleet-view.js) | [Stored positions](../reports/fleet-tracks.json) are 61 XY samples at 100 ms spacing per trial, keyed by full trace digest | Signed integer millimeters only for display. All classifications use full-precision endpoints. The graph shows position, not ankle contact. |
| [Mission print](../frontend/fleet-print.js) | Choose a stage and mission, save SVG, compare the example with [the fixture test](../tests/fleet.test.js) | The 10 Hz path is a projection of trunk motion. Endpoint markers use exact stored positions. The print identifies both traces by prefix. |
| [Rollout log](../frontend/fleet.js) | **Controller details and rollout log → Download rollout log** | `aftermath.fleet.v1` now includes `order`, `timingReview`, ordered `history[].missionNumbers` and Current and Update finishes by condition. Each step records `source` as `study` or `verified`. Only `verifiedAdded` lists newly rerun missions. Older logs without these fields contain saved results. Missing order means earliest first. Match across builds by study, scenario, tick and controller digest. |
| [Design](design-space.md) | `npm run severity` and a clean diff of `reports/severity.json` reproduce source observations | Forty single-condition trials support 16 combinations of targets under an explicit mix. No simultaneous grip and delay claim. |
| [Supervisor](policy-lab.md) | Save the model, keep its JSON, run the SDK replay and ONNX parity check | Exact IMU v1 profile only. No uploaded operators are executed. The CLI checks evidence. Latency is retained separately. |
| [Portable incident](incident.md) | Run `npm run incident:check -- path/to/case.aftermath` before promotion | Canonical files contain allowlisted settings and expected hashes. A successful check reproduces behavior, including failures. It cannot verify authorship. |

**Updating artifacts.** Keep an original checkout for rollback. Use `node experiments/fleet.js --write` only to regenerate map data from already verified source trials. Review every changed digest. Regenerate the print via the selected mission export. Run the tests above. A model change requires a separate study and fresh evaluation data. Changing the study files to make a replay pass invalidates the comparison. To undo exploratory work, reset the rehearsal, close the dialog and remove only the desired saved case in Black box. No deployment, external storage or hardware is involved.
