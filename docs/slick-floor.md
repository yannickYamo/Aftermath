# One finish that did not generalize

**Microduck fell at 4.30 s. Keeping the same slick floor and changing the speed rule produced a finish.** That setting also lost nine walks that the original controller finished in a broader development check.

## Follow the experiment

1. Choose **Slick floor** on the default 12-second walk. To isolate traction first, optionally compare it with normal grip.
2. Choose **Can it finish?** and **Test the rule that finished**. Offline, choose **Replay the rule that finished**. This starts from the original slick-floor trial, even with the normal-grip alternative on screen.
3. In 3D, jump to the original fall. Follow the solid duck through the end. The ghost shows the original walk. Requested speed is a command sent to VelStand. Forward progress is a separate measurement of body position. Without WebGL the same comparison has a top view and exact outcomes.
4. Check five examples and open the development fleet. Inspect a gain and a regression. **Save decision** exports a [one-page SVG](slick-decision.svg) that opens in a browser. **Save evidence** retains the machine-readable record.

**What counts as the same walk?** The live shortcut checks the complete input settings, including the controller, assets, timing and friction. A different numerical result on another device can still be tested. Your own original must match its local repeat exactly, and the rule must match its repeat. The offline shortcut requires the archived original digest and verifies the entire comparison against the saved report. Only the reference run establishes the result below.

For the longer path, try **Early slowdown** first. Current asks for 20 cm/s. At the same illustrative 5° tilt and 1 rad/s angular speed, Early slowdown requests 10.6 cm/s. Lowering just the tilt gain from 4 to 0.25 raises the request to 17.2 cm/s. Both use bias 1 and turn gain 0.12. These are example sensor inputs. The simulator recomputes the next observation after every step.

## What happened

The friction coefficient changes to 0.05 at 2.00 s. Each controller starts from reset. The bounded rule changes the requested speed at 0.04 s, motor targets at 0.06 s and motion at 0.08 s. It changes the approach to the slick surface. This cannot establish that it recovered after slipping.

| Check | Current | Low tilt gain | What the result supports |
|---|---:|---:|---|
| [Selected playground walk](../reports/slick-walk.json) | Fell at 4.30 s | 71.5 cm forward, 12.0 cm off center, no fall | A repeatable finish on this tape |
| [Five development examples](../reports/policy-lab-slick.json) | 3/5 | 3/5 | Same successful missions |
| [Development fleet](../reports/slick-fleet.json) | 36/80 | 33/80 | Six gains, nine lost finishes, zero new falls |
| Slick-floor subset of that fleet | 1/20 | 0/20 | No gained finish at these timings and friction 0.25 |

The change was −3.75 percentage points with a paired 95% bootstrap interval of −12.5 to +3.75 points, resampling the 20 onset groups. Five of nine losses occurred under combined disturbances. A lost finish blocks advancement, even with no new falls. The rule did not advance. The published Update uses a different model and different times. No release scores were changed.

## How we chose the example

This is an exploratory demonstration with selection bias. We changed one coefficient at a time around Early slowdown. A coarse check covered bias, tilt and turn. A finer pass swept tilt in 0.05 increments and turn in 0.001 increments. We kept [all distinct settings and Current](../reports/slick-screen.json), deduplicating overlapping points. Among **208 rule settings**, 18 stayed upright and **one** finished. These neighboring settings on one tape do not estimate a probability of success. The search recorded each result once. We verified the selected comparison independently with a repeat for each controller. The later fleet evaluation contains 320 simulations including repeats.

A separate [screen of 76 further settings](rule-example.md) asked whether any would preserve every finish and add one. None qualified. These development trials cannot establish that such a controller is impossible. Any future proposal needs a fresh evaluation schedule before a release decision. We trained no model, used no held-out observations to tune the rule and made no hardware measurements.

## Reproduce locally

With the pinned assets prepared, run from the repository root.

```sh
node experiments/prepare-long.js
node experiments/slick-screen.js
node experiments/slick-rule.js
node experiments/rule-example.js --demo
node experiments/rule-example.js
```

The first simulation script checks each exploratory digest against the screen. The second reruns the successful comparison, the five checks and the entire development fleet. The demo isolates a one-coefficient trade-off on mission 65. The last command audits the separate rejection screen. To inspect the browser interaction without GPU rendering, use the optional Happy DOM installation described in the repository and run `node tests/slick-lesson.mjs` and `node tests/rule-cinema.mjs`.
