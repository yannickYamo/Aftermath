# What did the controller learn on the Factory route?

**Local development experiment · December 21, 2026.** The duck has 12 seconds to visit each turn and park in the bay. A quicker finish only counts if the duck respects the boundaries and stops. Each fleet member runs independently. They share a navigation policy. There is no traffic simulation.

## Try the investigation

1. Choose **Draw a Factory route** from the opening walk, select **Factory route** after a comparison or open **New experiment → Factory route**. This starts a separate navigation experiment. Drag from the start toward the dock or tap to add turns. Drag a number to move it. Keyboard users can focus the map, move the cursor with arrows, add a turn with Enter and undo with Backspace. The straight path after **Clear** crosses a keep-out zone.
2. Open **Training settings** to adjust the starting cruise speed, steering gain and epoch count, or keep the defaults. **Train controller** closes setup and puts the route on the main screen. Open **Policy lab** to see four selectable attempts in each row. The score and controller settings belong to the best attempt in that epoch. **Load example route & results** opens the recorded clear-floor run. The standalone edition offers that recording only.
3. In **Mission control**, select the starting duck in the first pair. Gold follows the selected run, dashed teal the other. The plot shows requested yaw rate. Above zero asks for a left turn. The vertical red line marks the scheduled disturbance. Scrub or press Play.
4. To reproduce the timed experiment below, select **Challenge trained settings → Side push → Use timing → Test trained settings**. Both sides use the same learned settings. The only change is the disturbance program. Then **Retrain for side push**. Now the disturbance stays fixed while the two navigation policies compete. A new route clears prior results. Save the JSON first if you need the old record.

When you add or move a hazard, pick a point on the path or choose **Use timing** before running training or testing saved settings. You can also remove the hazard. The message beside the run controls names the hazard waiting for a trigger.

## Read the route fleet

After training, open **Route fleet · Compare paths** in the Factory header. The two bars count deliveries that reached the dock and stopped successfully. A test number represents one matched start, with separate simulations for each side. The two maps share a scale, route and keep-out zones. A dashed line shows the plan. The other lines connect sampled trunk positions through each run’s own endpoint.

- **Trained only** means training recovered a delivery. **Starting only** means it lost one. **Both docked** and **Both failed** account for the other starts.
- **!** flags a new fall, map exit or keep-out violation. A lost delivery may also have this flag. Count that start once.
- Select a number to highlight the same start on both maps. Choose the outcome below either map to inspect its endpoint in Mission control. **Back to route** or Escape leaves the original trial and time in place, paused.
- **Reference** and **Challenge** compare hazard programs with one controller. **Starting** and **Trained**, or **Saved** and **Retrained**, compare settings under the same conditions. Unverified comparisons show raw outcomes only.

The fleet describes independent simulated deliveries. The robot runs alone on the floor. No traffic, dispatch or multi-robot coordination is modeled.

## Decide what to try next

Start with the standard three rounds and three test starts. Four attempts per round plus two settings run twice per start cost 24 simulations. With 20 starts the same training costs 12 attempts plus 80 test runs, or 92 simulations. A hazard challenge skips training and repeats each condition twice per start.

| What you see | Next experiment | What you learn |
|---|---|---|
| A delivery was lost or a new failure appeared | Inspect the flagged test in **Route fleet** | Where the change hurt, even if the average improved |
| Neither controller docks | Replay the first miss and inspect the turn or stopping distance | Whether the route itself deserves attention |
| Some starts still miss | **Review training** and try a longer search | Whether eight extra attempts change which deliveries finish |
| The winner docks on every start in a small test | Run 10 pairs, then 20 | Whether the same settings work on additional tracker noise |
| The route check looks good | Challenge the settings with one hazard, then retrain separately | How much the hazard changed the outcome and whether the controller can adapt |

A quick search uses one round. Standard uses three and extended uses five. These are bounded experiments. None proves that the winning speed and steering gain are optimal. The lab never feeds test results into the search. Choosing settings after looking at these starts makes them development evidence.

In **Policy lab**, each round button shows practice docks out of four. Select it to replay the highest-scoring attempt, which can itself be a miss. **Try 5 rounds on this route** restarts the same three rounds and adds two more. The side-by-side counts compare those two winners. Mission control and Route fleet still compare starting versus trained settings. Stop during the search to recover the earlier result, or use **Return to the 3-round result** immediately afterwards. This undo holds one prior search in memory.

## Test more starts on this route

**Test on this route** sets the number of paired trials. Start with three for a quick check or select 10 or 20 before training. Each pair consists of two simulated deliveries with the same tracker noise. Each delivery runs twice to check repeatability. A 20-pair test takes 80 simulations plus any training attempts. Only the 20 pairs count toward the result.

After a result, choose **Test more starts**. These counts include the previously checked starts. The settings stay fixed. A wider test reruns the original seeds and the added seeds in the current worker. It replaces the previous totals. For a saved-policy challenge, the settings stay identical across both hazard programs. For a trained-controller comparison, the route and hazards stay identical across both controllers. New failures can change the advice. Stop to return to the last completed result.

The recorded edition opens its three saved pairs. In the live edition, even a recorded example can start a wider route test. Its original practice runs remain labeled separately. **80 published walks** exercises other controllers and scenarios. Those results never count towards a Factory verdict.

## Read the same experiment four ways

The result is the active experiment. Its controller comparison, test traces, trial scores and export all come from the same run. **Black box** follows the selected attempt, including a losing practice run. Open **Sensors & motors** to follow that trace through the control loop. **Mission control** returns to the last selected test when you leave a practice run. The verdict always uses the test pairs.

In **Policy lab**, choose a practice attempt or leave the selected test in the camera. **Start from this duck’s settings** copies its speed and gain into an editable new search. The route and hazards remain in place. Discard the edits to restore the previous run. A challenge holds the controller fixed, so its Policy lab shows the saved settings without any training scores.

In **Design space**, charge all three runs to the deliveries that succeeded. For the clear starting controller the simulation took 31.64 seconds across three attempts. With one assumed 10-second reset, two successful docks cost (31.64 + 10) / 2 = 20.82 seconds each. The trained controller costs 21.74 / 3 = 7.25 seconds each. Drag the assumption between 0 and 60 seconds. No successes means no time per successful delivery. Unverified comparisons and multiple simultaneous changes withhold the comparison. The cost never changes the safety decision.

**Save trials** includes the measured report and the inspection context, including the selected trace hash, timeline tick, joint index and downtime assumption. The chart uses simulated mission time. It excludes training, repeat checks, compute, energy and real recovery labor. See [the timed-delay case](product-evidence.md) for a failure that makes a controller look cheaper.

## Read the full-width timeline

**Inspect delivery 01** jumps to the selected outcome behind the example recommendation. Select either controller in any row of **Mission control** to inspect another delivery. The recommendation stays with the three tests even when you watch a different pair or practice attempt.

With reduced motion, Test 01 opens paused when Trained docks at 7.26 s. The dotted line marks the earlier endpoint. Starting continues to 12.00 s. Choose **Graph** to replace the camera with a larger plot. On compact screens you can open **Graph** beside **Inspect delivery** above the camera. Graph keeps your current replay. Inspect jumps to the test behind the recommendation. Pick a test and controller or change the signal. **Back to replay** and Escape restore the camera at the selected time.

Drag directly on the trace, or focus it with Tab and use the arrow keys. Each step moves the replay by 20 ms. Hovering previews values without moving the robot. Click the selected result under the plot to jump to that duck’s finish. A shorter run ends at its own time, even if its partner keeps going.

The default **Turn request** shows the rate the navigator requested in radians per second. Positive means left. Switch to **Speed request** for the requested pace or **Body lean** for the measured tilt. For those three signals solid gold follows the selected duck and dashed teal shows its paired run. A practice plot shows the selected attempt only.

Choose **Motor angle** for a different comparison. Both lines now belong to the selected robot. Solid gold shows the joint angle. Dashed teal shows the applied motor target. The selector follows the joint chosen in **Sensors & motors**. Use **Inspect this motor on the timeline** to enlarge it directly. Escape restores the compact graph.

The cursor follows simulation time. Dots and timestamps identify the latest available samples. Connecting lines guide the eye. On the clear route, choose Test 1 · Trained, jump to its finish and step back once. At 7.24 s the last recorded pose is from 7.20 s, while the last motor target is from 7.24 s. The sensor panel explicitly marks that held pose.

In **Policy lab**, choose **Enlarge search plot**. Inspect an epoch, focus one of its four trials to locate its settings, then select it to replay. The highlighted score uses practice data. Only the selected evaluation pairs feed the route decision.

## What the settings change

Each independent simulation starts with a one-second straight request at 20 cm/s. The first trial then uses your starting speed and steering gain. The other three settings come from the same seeded search distribution as the default experiment. Raising the starting speed does not set a maximum for the search. A test of the saved controller holds both settings fixed. A retrain after a challenge starts from that controller and keeps the saved epoch count.

For a target 30° to the left, the heading error is π/6 radians. A steering gain of 0.6 per second requests +0.314 rad/s. A gain of 3 would request +1.571 rad/s, so the controller limits the command to +1.2 rad/s. Forward speed falls to about 87% of cruise at this bearing. These commands enter the gait network. The body can turn at a different rate.

**Sensors & motors** shows the selected joint at a recorded sample. The servo calculates position error from the applied target and current hinge angle. Its first 5 ms torque sample is reconstructed from these values. The final frame shows the previous request with its own timestamp and omits the drive calculation. A replay only samples about ten poses a second. Use a single walk’s **Control loop → Servo curve** for the finer 20 ms command history.

## What more training bought on the clear route

The [budget comparison](../reports/warehouse-budgets.json) uses the same starting controller, optimizer seed, floor, route and three development tests. The starting controller docked in two. All three trained controllers docked in three. Timing compares only the two starts that both controllers finished.

| Epochs | Training attempts | Simulations including repeat checks | Cruise speed | Steering gain | First test | Mean time saved |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 4 | 16 | 24.5 cm/s | 4.120/s | 7.36 s | 2.53 s |
| 3 | 12 | 24 | 25.0 cm/s | 4.047/s | 7.26 s | 2.58 s |
| 5 | 20 | 32 | 26.7 cm/s | 4.422/s | 7.08 s | 2.77 s |

In the live three-to-five-round comparison both winners docked on all three starts. Across those three shared finishes, five rounds saved 0.19 s on average. The table above uses the starting controller as its reference and therefore has only two shared finishes.

With five epochs instead of one, the total simulation count doubled and the mean time saving grew by 0.24 s. Completion stayed unchanged. Extra search did not establish reliability on a new floor or route. The three-epoch default preserves the earlier reference.

Run `npm run warehouse:check` to reproduce the three-epoch reference and transfer experiments. Then run `node experiments/warehouse-budgets.js` to reconstruct the other two budgets and verify shared training prefixes, baseline hashes and exact repeats.

## Read the decision

Open **Review training** and open **Training scores & sensor inputs** for practice docks, mean reward and best reward. Choose an attempt for its score. **What the robot senses** explains which signals drive the robot and why the replay cameras are separate. In **Route fleet**, use the outcome buttons to step through misses by type, then inspect either path. Expand **How we checked this result** for matched starts and repeats.

For example, if Starting finishes 0/20 and Trained finishes 4/20, completion rises from 0% to 20%. Sixteen starts still fail under both controllers. Keep the default while investigating. Even 40/40 matching repeats would only show that the outcomes reproduced. No starts finished under both controllers, so there is no paired time saving to report.


**Tests** opens on the pair behind the headline. The replay and sensor clock stay together. Choose a trial in **Policy lab** to see all four attempts, then **Sensors & motors** to follow the selected duck from tracker reading to joint response. Return to **Tests** for the matched runs.

| Evidence on this path | What happens next |
|---|---|
| A repeat or starting trace disagrees | Stop the comparison. |
| An ineffective change, missed trigger or unchanged trigger time on a move | Withhold the verdict and suggest a different test. |
| A lost delivery, new fall, new zone violation or new exit | Keep the earlier settings, even if another pair improved. Inspect the affected run. |
| A gain on 3 or 10 pairs | Keep the default. Choose **Challenge trained settings** for a practice test, or widen the comparison. |
| All 20 verified pairs, more deliveries and all 20 docks, no regressions | Recommend the new settings for the next challenge on this route only. |
| A gain with misses at 20 | Keep the earlier settings. Inspect the misses before changing the controller. |
| The same deliveries finish, with no new failures | Lead with the mean time change over those pairs. Review any time saving separately. It cannot change the default. |
| No deliveries finish | Revisit the route or settings. |

This threshold is a conservative product decision for one simulated path. It does not establish reliability on other routes or authorize a release. The published study remains independent.

On the three-pair example, **Edit path** uses the starting settings at 20 cm/s. **Challenge trained settings** explicitly tests 25 cm/s in practice. Choose **Discard edits** before running or **Reopen saved training** after a challenge to return to the saved comparison.

A challenge changes the hazard while the controller stays fixed. Its headline describes the effect on deliveries. Retraining holds the new hazard fixed and compares settings. A losing retrain stays available to inspect and export. The next challenge still uses the prior policy and its original reference condition. Training from scratch starts a new comparison against the starting settings.

**Investigate run** stays on the selected test or training attempt. Check turns, dock entry and stop duration, then jump to a measured trigger, peak sampled lean or finish. **Map**, **3D floor** and **Follow** share the same replay clock. The solid duck is the selected run. A verified pair adds a translucent peer once the body transforms diverge. The red boxes visualize trunk exclusion zones. The score checks boundary crossings, with no box collision forces.

While training, each row shows one round of four attempts. A time means the duck docked. Fall, Zone, Exit and Time mean a fall, a keep-out violation, leaving the map and a timeout. The gold underline marks the best reward in the round, even if no attempt docked. Each filled test bar counts a completed pair, regardless of its outcome. Only the final report makes a recommendation. On smaller displays the graph becomes available after training. Choose **Policy lab** to replay a completed attempt.

The header **Investigate run** action pauses at the chosen sample. While editing, it opens the last completed trial. **Resume edits** restores the draft, including an unplaced hazard. **Discard edits** returns to the completed trial. **← Walk** restores the previous walk. One completed route is retained in page memory. Use **Other study · 80 published walks** in setup or beside the trial export in results to open the independent study. Compare a mission on its overhead plot. For a full walk replay use **New experiment → Fleet test** from Walk. **Back to your route** restores the trial, time, joint, evidence pane and camera. A page reload clears this memory.

## Move a hazard and inspect the response

Choose **Edit path** after a result. Select **Sensor lag**, then tap the second turn. A dashed ring marks a 7 cm trigger radius. Drag the label to relocate it, or choose **Move**, focus the map and use the arrow keys and Enter. The point snaps to the nearest path segment. **Use timing** returns to the original seeded schedule. **Remove** clears only the selected hazard. Select another type to add it. Up to four can overlap. Timed hazards on the same run start together. Each placed hazard has its own first-entry time.

| Hazard | Settings | Physical effect |
|---|---|---|
| Side push | 0.5–8 N, 0–359° | 100 ms on the trunk, source clockwise from initial forward |
| Slick floor | 0.05–0.95 grip | Sliding friction coefficient from activation onward |
| Sticky floor | 0.5–8 N per eligible foot | Contact adhesion from activation onward |
| Sensor lag | 20–160 ms | Gyroscope, gravity, joint angles, velocities or all 34 gait readings. Tracker stays current. |

The circle triggers a change that persists for the specified duration. The surface properties do not switch back when a foot leaves the circle.

Choose **Test trained settings** in practice or **Test saved policy** for the default. The map uses the measured trunk center at each 20 ms physics sample to decide when to activate a placed hazard. The ring marks the activation region. Slick, sticky and lag persist after entry. A push lasts 100 ms. The red diamond follows the latest activation, including after a backward scrub. A missed trigger withholds the comparison. Moving a hazard must change its trigger time for each pair. Changing multiple settings creates an exploratory stress test. The headline reports docking counts without attributing a cause. Retraining holds the hazard program fixed for a paired controller comparison.

**Jump to hazard** synchronizes the selected duck, steering trace and sensor readings. On the example route, placing lag at the second waypoint triggered it at 4.60, 4.54 and 4.58 seconds for the saved policy in a local run. The gyroscope and knee encoder inputs were two ticks old. The tag tracker stayed current. This is a test of sensor delivery latency. A yaw request and a gyro measurement describe different quantities.

Choose **Sensors & motors** for a worked control step. The tracker supplies a position, heading and angle to the next target. The navigator requests speed and yaw. The gait network consumes those commands and the sensor vector. Choose any of 14 joints. The left knee is initially selected. The display adds the action offset to the home angle and plots the applied target against the physical angle. The new target waits one control step while the motor follows the preceding target. The physical joint angle is displayed for evaluation. At the terminal pose the last inference is shown with its own timestamp.

Each epoch shows its four attempts, their outcomes and scores, plus the winning cruise speed and steering gain. The top two settings inform the next sampling distribution. Replay any attempt to inspect a failure before comparing outcomes on the separate test seeds.

## What happened

On the [example route](../reports/warehouse.json), the starting policy requested 20 cm/s with gain 0.6. The three winning settings requested 24.5, 24.5 and 25 cm/s with gains 4.120, 4.120 and 4.047. Their training scores were 85.32, 85.40 and 85.60 on different sensor tapes. The second epoch kept the same policy. A higher reward on a different tape alone cannot show improvement.

| Paired test | Starting controller | After training |
|---|---|---|
| 01 | Timeout in bay | Docked at 7.26 s |
| 02 | Docked at 9.62 s | Docked at 7.22 s |
| 03 | Docked at 10.02 s | Docked at 7.26 s |

Test 01 shows why the stop rule matters. At 11.60 s the starting controller requested 7.62 cm/s again. It returned to zero at 11.64 s. Only 0.36 s of uninterrupted stop time remained. The duck was inside the bay, yet its command had failed the hold requirement. That says nothing about whether a real operator would have accepted its physical motion. Among the two shared finishes training reduced mean docking time by 2.58 s.

For each [disturbance](../reports/warehouse-transfer.json), start again from the same clear-floor policy and independently retrain on that disturbance. Times below compare only pairs that both finished.

| Condition | Clear-trained policy | Retrained | Change in mean time | What to inspect |
|---|---|---|---|---|
| 3 N push | 2/3 | 3/3 | 0.12 s slower, 2 pairs | Test 01 went off map at 4.10 s, then docked at 8.08 s |
| 0.35 grip | 1/3 | 0/3 | No shared finish | Test 02 changed from a finish to a zone violation |
| 2 N adhesion | 3/3 | 3/3 | 0.08 s faster, 3 pairs | No additional finish |
| 40 ms lag | 2/3 | 2/3 | 0.87 s faster, 2 pairs | Test 03 changed from timeout to a zone violation |

**Keep the navigation policies experimental.** Three matched repeats of a task with different sensor noise can expose a regression. They cannot establish a reliable rate across layouts. Reusing these development seeds for interactive exploration also makes them unsuitable for a release gate. This separate study leaves the published 80-mission result untouched.

## Protocol

- The 1.20 by 0.72 m floor has one fixed start and a 10 cm radius bay 88 cm ahead. Up to six intermediate points must be visited in order within 10 cm. Crossing a red rectangle with the trunk center, leaving the map or tilting at least 1.2 rad for five consecutive 50 Hz samples ends the trial. Rectangles are geofences, without physical wall contacts. Routes can be impossible.
- The stop requires a zero speed request inside the bay and at most 2 cm excursion from the start of the last half-second window. The scorer checks the simulated physical state independently of what the controller senses. A zero command alone cannot earn a finish.
- The [navigator](../frontend/warehouse-physics.js) receives two ideal overhead tag readings 8 cm apart, quantized at 2 mm per pixel with independent uniform noise of ±1 pixel before rounding. This synthesized measurement assumes a calibrated tracker, continuous visibility and zero delivery latency. It has no image detector. The tracker updates at 25 Hz. The route follower filters heading, computes bearing error, requests up to 1.2 rad/s of turn and scales cruise speed by the cosine of the error with a 25% floor. It requests a stop within 8 cm of the final target. The first second is a shared straight walk.
- The frozen 61-input VelStand network consumes those commands, IMU, joint state and action history at 50 Hz. Its 14 motor commands enter the existing delayed MuJoCo loop with four 5 ms steps per command. Sensor lag delays IMU and encoder readings only. A push acts along world +Y for 100 ms. Slick changes the foot and ground coefficients. Sticky activates native adhesion on eligible sole contacts. Surface and sensor changes persist from onset. Checks require applied force, measured contact friction, positive adhesion or an actual changed sensor input.
- [Cross-entropy policy search](../frontend/warehouse.js) is episodic reinforcement learning over two parameters. It uses a scalar return from complete simulations. It fits no value network and makes no PPO or gait-training claim. The incumbent and three sampled settings run on the same tape per epoch. The two best fit the next diagonal Gaussian with a minimum spread. Speed bounds are 0.14–0.32 m/s and gain bounds are 0.4–5. The last winning settings freeze before evaluation.
- A finish earns 100 minus twice elapsed seconds. A miss earns 20 times the fraction of intermediate points visited relative to all targets, less 10 times closest distance in metres to the next target. A fall or boundary violation costs another 15. The least bad failed attempt can win an epoch. Count docking outcomes separately.
- Optimizer seed 31729. The one, three and five epoch options use the first 1, 3 or 5 seeds from 143, 271, 419, 587, 743. The first three evaluation seeds are 1601, 1823, 2017. The 10- and 20-pair schedules extend this prefix using the [routeSeeds function](../frontend/warehouse.js) with distinct timed triggers. All are reusable development seeds on this route. For timed experiments each seed determines tracker noise and a disturbance onset at tick `85 + seed % 41`. Paired evaluation repeats both policies exactly, for 12, 40 or 80 integrations beyond the 4, 12 or 20 training episodes. A changed hash or pre-intervention prefix blocks comparison. A controller comparison also requires different input commands and network outputs at tick 50. A disturbance comparison requires a shared prefix up to the earliest changed trigger on either tape. A placed controller comparison keeps the site fixed even when the controllers reach it at different times. Zero-effect tests withhold a verified verdict.
- The JSON includes sampled poses, requested controls, outcome, policy, runtime identity and full-trace digests. Replay displays 10 Hz samples plus the trigger, stop transitions and the last state. Version `path-training-3` adds hazard programs, sampled body transforms and per-motor observations and commands. The offline overlay matches each reference hash and frame tick before use. Its Float32 presentation data is excluded from full-precision simulation checks. The original timed case hashes are preserved. A digest binds full integration evidence during simulation. Reproduce full histories by rerunning the experiment with the pinned assets.

After local setup run `npm run warehouse:check` to repeat the example and the four independent retraining experiments. Run `node tests/live-dom.mjs --warehouse` with the project's DOM test harness after building. Run `node tests/live-dom.mjs --factory-fleet` to test 20 pairs after training with a timed push. Both checks exercise the real bundled worker and exclude browser layout and GPU rendering.

## Next sensor experiment

[Upstream duck-sim](https://github.com/pollen-robotics/microduck/blob/73e7e31dc125d616ba00f10799683a1272535f7b/docs/robot/simulation.md) documents joint state, IMU, an 8×8 time-of-flight depth stream and a rendered head camera. [Simulation design](https://github.com/pollen-robotics/microduck/blob/73e7e31dc125d616ba00f10799683a1272535f7b/docs/design/simulation.md) describes rendering cost and missing hardware properties. Reproduce the native camera and range geometry before promising browser parity. The current browser viewer is an external camera. Its controller has gyroscope, gravity estimate, joint positions and velocities. There is no validated scanning LiDAR or acoustic input in this experiment.
Test two distinguishable bays with physical obstacles, sensor dropout, camera detection and depth. Reserve unseen layouts before a new navigation evaluation.

## Precursor steering probe

[Steering probe](../experiments/steering.js) · [results and runtime digests](../reports/steering.json). The frozen policy took a 0.20 m/s forward command on flat dry ground. The only change was requested yaw rate from 2.00 s inclusive through 4.00 s exclusive. Heading is the simulated trunk's world yaw, measured for scoring. Positive yaw turns left.

![Trunk paths and measured heading before and after a two-second turn request](steering.svg)

| Request | Heading at 4 s | Heading at 6 s | Forward at 6 s | Left at 6 s |
|---|---:|---:|---:|---:|
| 0 rad/s | −2.5° | −4.4° | 65.1 cm | +1.6 cm |
| +0.4 rad/s | +23.2° | +12.0° | 60.2 cm | +17.0 cm |
| −0.4 rad/s | −24.2° | −18.4° | 64.1 cm | −10.7 cm |

Each of three six-second MuJoCo trials matched its repeat exactly. All shared the full prefix through tick 99 and the same position and applied target at tick 100. The two turn requests changed the policy output at tick 100 and motion at tick 102. No run met the fall threshold. The heading drifted after the turn command ended, which makes correcting against a visible marker worth testing. There was only one starting state. No navigation, camera, collision avoidance, docking or training was tested.

Reproduce after local setup with `node experiments/steering.js`. Add `--plot` for the SVG. The probe has a separate input contract. It sends yaw in slot 50 of the [61-value upstream input](https://github.com/pollen-robotics/microduck_rl/blob/1e79c29c97d8b38aee9eefde77a545860ba7658e/scripts/infer_policy.py#L380-L389) before each inference. It hashes the actual policy vectors, commands and physical state for repeat checks. The product's forward-only studies and release recommendation are unchanged.
