# When a faster robot should stay in the lab

Two controllers each finish two deliveries out of three. One saves almost a second per successful trip. **Should the fleet switch?** Watch the third trip.

## Give the robot a job

In the [live lab](../README.md#build-locally), choose **New experiment → Factory route**. Keep the example route, clear floor and three training rounds. Select **Train controller**. Each duck runs independently in MuJoCo. Use **Run mode** for manual disturbances on a separate walk.

In **Mission control**, select **Starting** on Test 01. Scrub to **11.60 s**. Inside the bay the robot requests forward motion again. At 11.64 s it requests a stop, leaving 0.36 s to hold still. Docking requires half a second. The [trained controller docks at 7.26 s](warehouse.md#what-happened).

Open **Policy lab**. Each round, or *epoch*, tests four combinations of cruise speed and steering gain under the same tracker noise. The best two guide the next search. The 14-motor walking network stays fixed. In round two the winning settings stayed identical while the score rose on a different noise sequence. Three separate paired tests provide an early check. A promising result leaves the default unchanged.

## Challenge the saved controller

Choose **Challenge trained settings → Sensor lag**. Leave all gait readings at **40 ms**. Select **Use timing → Test trained settings**, then **Retrain for sensor lag**. Compare the [paired results](../reports/warehouse-transfer.json).

| Delivery | Saved | Retrained |
|---|---:|---:|
| 01 | Docked at 11.90 s | Docked at 10.48 s |
| 02 | Docked at 10.18 s | Docked at 9.86 s |
| 03 | Timeout at 12 s | Entered a restricted zone at 9.78 s |

In **Mission control**, select **Retrained** on Test 03. In **Black box**, jump to the hazard and open **Sensors & motors**. At 1.86 s the gait network uses joint and inertial readings from 1.82 s. The simulated overhead tracker last sampled at 1.84 s on its own 25 Hz clock. Both controllers face this delay. The comparison cannot isolate which signal contributed to the crossing.

In **Design space**, assume 10 seconds to reset after a miss. Including failed attempts and resets, the cost falls from **22.04 to 20.06 seconds per dock**. The shared finishes saved 0.87 s on average. The remaining apparent saving comes from **ending the failed run earlier**. Changing reset time cannot reverse this ranking because both controllers miss once.

**Keep the saved controller.** A new zone violation blocks the change. The red boxes mark boundaries for the simulated trunk. The lab measures entry, with no physical cargo impact model. These three [development tests](warehouse.md#protocol) cover a single layout.

## Widen a Factory test

Start a fresh live **Factory route**, leave the example path and three training epochs in place, and choose **Side push → Use timing**. Select **20 pairs** and choose **Train controller**. The bundled worker ran 12 practice deliveries and 80 evaluation simulations, including a repeat of each of the 40 deliveries. All repeats matched.

In the [worker check](../reports/factory-fleet-push.json), Starting docked on 15 of 20 starts. Trained docked on 20 of 20, gaining five finishes and losing none. Starting fell in tests 01 and 16, entered a keep-out zone in 05 and timed out in 15 and 18. **Inspect delivery 01** shows the first gain. Across the 15 joint finishes, Trained was 2.35 seconds faster on average. Use the trained settings for the next run on this path. The test uses one layout and a timed 3 N push from 90°. These development seeds do not represent unseen routes or hardware.

Reproduce with `node tests/live-dom.mjs --factory-fleet` after building. The final JSON line records the route, disturbance, decision and ordered triples of seed, Starting outcome and Trained outcome. The in-app JSON export contains the sampled trajectories. This check uses a Node worker and a DOM harness. It does not measure rendering.

In the separate `node tests/live-dom.mjs --warehouse` walkthrough, the saved and retrained settings each finished **0 of 10** paired tests with a timed 2.5 N push from 270°, 1.5 N adhesion, grip 0.4 and 60 ms gyroscope lag. All 20 repeats matched. A new failure blocked the switch. Neither setting demonstrated a workable route. These combined conditions cannot isolate a single cause.

## Rehearse a separate release

Choose **Test more starts** for a wider comparison. To explore the separate release decision instead, choose **80 published walks** above the route. Use **Back to your route** to return. From **Walk → Would you ship it?**, you can also open a published mission in 3D. This study evaluates a learned walking speed supervisor on 80 disturbed straight walks. Your factory results stay separate.

Replay four missions, then 16 more. The update finishes 11 of 20 against seven, yet **mission 08** stops expansion. Both robots stay upright. Current ends 19.4 cm off center. Update ends 22.4 cm off center, beyond the 20 cm limit.

Across all 80 missions, the update gains 13 finishes and loses seven. The estimated improvement is 7.5 percentage points, with a [95% interval](release-api.md) of −2.5 to +16.25 points over sampled disturbance timings. Losing one prior success is enough to [hold the update](release-decision.svg).

An engineer can replay the [mission 08 fixture](../tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath) against a prepared checkout and independently verify the versioned decision.

```sh
npm run incident:check -- tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath
npm run release:check
```

A passing check confirms that the evidence reproduces. The controller decision remains **Hold**.

## What can a reviewer verify?

| Product decision | Evidence to inspect | Limit |
|---|---|---|
| Translate a delivery target into vehicle requirements | [Route tolerance, stopping dwell and sensor clocks](warehouse.md) and [motor torque limits](../ARCHITECTURE.md#replay-contracts) | Simulated motor and tag model. No flight, certification or physical safety claim. |
| Prioritize a controller change or a hardware investment | Time per successful dock here and [grip versus latency sensitivity](design-space.md) in the separate walk study | Reset time and hardware credits are assumptions. |
| Give another team a reproducible integration | [Local policy tools](policy-lab.md), [incident format](incident.md) and [release contract](release-api.md) | No hosted inference or measured developer adoption. |
| Decide when to roll back | [Paired mission losses and timing order](engineering.md), [drift checks](../EVALS.md) and the preserved baseline | These simulated cases cannot estimate real fleet incident rates. |

The [first-visit protocol](visitors.md) tests whether a new visitor can explain a controlled result in one minute. No participant result is claimed here.
