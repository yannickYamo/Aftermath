# Aftermath lab guide

[Back to Aftermath](README.md) · [Build locally](#build-locally) · [Run a fleet test](#try-the-rollout-that-looks-successful) · [Check the results](#what-the-results-support)

## Pick a question

**Can I knock it over?** Choose **Run mode** in the live lab. Keep walking and add disturbances as you go. Leave Run mode to design a repeatable experiment.

**Can I teach it to deliver?** Choose **Draw a Factory route** and keep the example for a first run. Select **Train controller**. Three rounds try 12 speed and steering settings. **Test on this route** then checks the winner against the starting settings on three matched starts. Each delivery runs twice to check repeatability. The offline edition replays the recorded example.

**Would more practice help?** Open **Review training** in Mission control. Select a round to replay its winner. In the live lab, choose **Try 5 rounds on this route** to compare against three rounds on the same test starts. Check lost deliveries before comparing time. **Return to the 3-round result** restores the earlier replay.

**Can it handle a hazard?** From the example result, choose **Challenge trained settings → Side push → Use timing → Test trained settings**. Watch what changes with the controller held fixed. Then retrain under that push to see whether changing speed and steering recovers any deliveries.

**Which deliveries changed?** Open **Route fleet** above a Factory result. Compare the two docking counts and select a test to highlight both paths. Choose the outcome under either map to inspect its final pose. **Back to route** keeps the original replay position. The separate **Other study · 80 published walks** uses its own straight walks.

**Does it still work on more starts?** Choose **Test more starts** to widen from 3 to 10, then 20 total. The lab keeps the same route, conditions and settings and runs a wider test. An early win lets you **Challenge trained settings** while keeping your default. A switch requires 20 verified pairs, all 20 docks, added deliveries and no regressions on this route. Speed alone never changes the default.

[Follow a timed sensor-lag experiment](docs/product-evidence.md) where a faster controller crosses a restricted zone. The same route stays in view through four questions.

| Question | Where to look |
|---|---|
| Why did this duck miss the dock? | **Black box** jumps to the hazard, peak sampled lean or last pose. **Sensors & motors** follows a signal to a selected joint. |
| What did training change? | **Policy lab** replays each attempt. Try a new search starting from a selected duck. One epoch tests four speed and steering settings. The walking network stays fixed. |
| Should I switch on this route? | **Mission control** compares 3, 10 or 20 paired tests with repeat checks. A new boundary violation can outweigh faster deliveries. |
| How expensive is a miss? | **Design space** includes time spent on failed attempts. Adjust the assumed reset time and inspect the run behind the difference. |

**Challenge the controller** with a push at one turn and a slick patch at another. **Test saved policy** measures the effect of that combination. **Retrain** holds the hazards fixed to compare settings. [Read the method and limitations](docs/warehouse.md).

**Investigate run** pauses at your selected duck and time. **Resume edits** returns to a pending draft. **← Walk** restores the previous walk. The separate published study evaluates a different controller over straight walks.

**Would you ship a controller that finishes six more walks?** Open **Would you ship it? → Compare mission 22** to inspect a sensor-lag failure. To find out how soon you could catch a regression, choose **Replay the first 4 missions → Replay 16 more missions → Compare mission 08**. Both robots stay upright. Current finishes 19.4 cm off center. Update finishes 22.4 cm off center, outside the 20 cm limit. Across 80 matched missions Update gained 13 finishes and lost seven. One lost finish blocks release. [Read the one-page decision](docs/release-decision.svg).

**Can you save the duck on the same slick floor?** Choose **Slick floor → Can it finish? → Test the rule that finished** on the default walk. Live mode tests the rule against your own run. Offline, replay the [reference walk used to select the setting](docs/slick-floor.md). At 4.30 s the ghost falls. The solid duck stays upright and finishes 71.5 cm forward.

**Would you keep that fix?** Check five examples and test the same rule on the development fleet. It gained six finishes and lost nine. [Save the decision](docs/slick-decision.svg), watch a gain in 3D or try changing one setting. In contrast, [Early slowdown](docs/rule-decision.svg) gained 15 finishes and lost five. Both rules are held. The published Update above has a separate model and schedule.

**Can a robot stay upright and still fail?** Choose **Sticky floor → Compare walks → Inspect finish**. Both walks stay upright. With 4 N of adhesion per contacting foot, Microduck ends **21.4 cm off center**, outside the 20 cm limit. Without adhesion, it finishes **1.6 cm off center**. Follow the two bodies from the first difference at 2.02 s. [Inspect the measured outcomes](EVALS.md#run-mode).

**Change the experiment.** Select **Sticky floor** or **Moving platform** in the main menu. Choose **Adjust** for the pull per foot or the sideways (Y) and vertical (Z) motion. These six-second walks apply the change at 2.00 s by default. The recorded edition offers **Presets** and **Replay** for three recorded settings per surface. Adhesion and platform motion are idealized physical inputs.

**Edit a live walk on the graph.** Drag an event label to shift its start between 1 and 4 seconds. Click it or press Enter to change settings, then choose **Rerun this walk**. Use **Undo edit** for the last two changes. From the second edit onward, **Restore original** returns directly to the first walk and its playback position. Simultaneous conditions move together. The second push stays six seconds after the first. Recorded examples and published missions stay fixed.

**Inspect the walk beside the robot.** On the opening walk, choose **Lab tools → Inspect**. The panel plots both ankle heights relative to the floor in millimeters. The model tracks each ankle’s origin. The sole can still touch the ground. Drag the graph or use the arrow keys to move the robot and both charts together. **Focus 1 s** shows one second around the cursor. Choose a joint in the **Ankle height (mm)** menu to compare its target and measured angle at the same time. Use **Control loop** to follow the selected joint’s next command.

**Compare all 14 motors.** Open **Lab tools → Motor graphs** from any walk. Select a joint to compare the dashed teal target with its measured angle in gold. The 14 smaller traces show actual angles over the same interval. Each has its own scale. Use the numbers for comparisons between joints. Switch to **Control loop** to follow the request at the same joint and time.

**Trace a command.** Choose **Side push → Lab tools → Inspect → Push 2 → Control loop**. At 8.00 s select **Gait network** to read the request, then **Follow this request**. At 8.02 s the motor receives that target. The measured joint can still be somewhere else. Use **−20 ms** to go back. At the final pose choose **Inspect last command** to see the last recorded inference.

**Watch the controller.** Open **Control loop** after the slick-floor fall. The graph starts 0.20 s before the disturbance and ends at fall onset. Choose **Watch event · ¼×** to replay the response or **Full timeline** to inspect the impact. Select **Encoder → Gait network → 20 ms queue → Position servo**. Pick any of the 14 motors to see its target, angle error, simulated actuator torque and measured motion. **Peak demand** jumps to the largest requested torque magnitude in the visible window. **Servo curve** shows why a larger error eventually stops producing more torque. Open a paired replay to see which joint requests changed most.

### Which changes first, the motor target or the body?

Choose **Sensor lag → Compare walks**. Offline, choose **Compare recordings**. Under **First response → Sensor and motor readings**, read down the two columns. In the 160 ms trial the controller reads the body’s turn rate from 1.84 s at 2.00 s. The other walk uses the current reading. The left knee shows the largest change in the controller’s first differing request.

| Simulated time | Signal | 160 ms lag | Current input |
| --- | --- | ---: | ---: |
| 2.00 s | Gyro X used by the controller | −11.6°/s | 15.1°/s |
| 2.00 s | Requested left knee angle | −3.6° | 37.9° |
| 2.02 s | Target received by the motor | −3.6° | 37.9° |
| 2.02 s | Measured left knee angle at the same instant | 4.6° | 4.6° |

Choose **Compare signal traces** to step through the queue. Motion first differs at 2.04 s. The last row in the app samples the joint at that later instant, after one control interval. Repeat with **Side push**. Motion now differs at 2.02 s, before the target differs at 2.04 s. [See the recorded response evidence](reports/responses.json). The timing describes these simulations. It cannot isolate a single sensor as the cause.

### Aim a push or delay one sensor

Open **New experiment → Walk** in [Live simulation](#build-locally). The top bar still opens the fixed examples. The offline edition plays saved experiments.

- **Push**. Tap or drag around the overhead duck, or use the direction slider. Pick where the push **comes from**. At 180° a push comes from behind and accelerates the duck forward. Set 0.5–8 N. Try a six-second walk for one 100 ms push. Twelve seconds gives two pushes at 2 and 8 s from the same direction.
- **Sensor lag**. Choose gyroscope, gravity estimate, joint positions, joint velocities or all readings. Set 20–160 ms of lag. Try **Joint positions** at 60 ms, then **Compare walks**. At 2.00 s the policy receives angles from 1.94 s. Check when its request, the motor target and the body first change.
- For a surprise choose **Push from 2 random directions** or **Delay 3 random sensor groups**. Each starts a 12 s experiment at your chosen strength. Click the time of each event to inspect it. The comparison removes the full sequence. To investigate one event, use its direction or group in a separate manual experiment.

Try **3.5 N from the left** and **3.5 N from the right** on separate six-second walks. At the same point in the stride, the duck stayed up both times but only one walk reached the goal. [See the evidence and reproduce eight examples](EVALS.md#aim-and-sensor-tests).

### Combine up to five disturbances

1. Open **New experiment → Walk**. Choose **Push**, **Sticky floor**, **Slick floor** and **Sensor lag** together, or **Add all five** to include the moving platform. A check marks each selected condition. Use **Edit** to adjust it or × to remove it. Adding it again restores your settings.
2. Set **For comparison, replay without** to **Push**. Choose **Run all 4 conditions**. All selected disturbances start at 2 s. A second push follows at 8 s. The 12 s result shows the outcome, forward progress and distance off center.
3. Choose **Compare walks**. The dashed original and solid replay share the same starting state. Both still have the same floor and lag settings. **Check the setup** shows the exact change. Use **Change setup or comparison** to try a different removal.

The example **Side push + Sticky floor + Slick floor + Sensor lag** is available live and offline. In the recorded edition choose **Compare recordings**. Both walks fall. Removing the pushes delays the fall by 0.32 s. [See all four removals](EVALS.md#four-conditions-one-change). A slick surface reduces friction along the surface. Adhesion pulls each contacting foot toward it.

**Could a different speed rule help?** After a live walk, choose **Test a speed rule → Test rule on this walk**. [Policy lab](docs/policy-lab.md) keeps the original floor, push, sensor settings, timing and duration, even if you already tried removing a disturbance. The two paths show where Microduck went under each rule. The five reference examples live under **Separate examples**.

Use [Black box](docs/incident.md) to save the experiment. Random directions and random sensor programs remain separate single-condition experiments.

### Two pushes, one change

Open **New experiment → Side push + Sticky floor**. In live mode, choose **Run both conditions**. Both 2 N pushes stay in the replay. Choose **Compare walks** or, offline, **Compare recordings**. The robot stays upright both times. With adhesion it ends 79.9 cm off center. Without it the robot finishes inside the 20 cm limit.

The **dashed blue-green line** follows the original walk. The **solid yellow line** follows the replay. Each number is a measurement at the same instant. Choose **Explore → Check the 20 cm side limit** to inspect the finish. Open **What was trained? Show the math** for the difference between a fixed walking network and a learned speed command.

Try **Slick floor + Moving platform** next. Does stopping the platform prevent the fall, or only change the timing? [Check the evidence](EVALS.md#two-disturbances-one-intervention).

All ten pairs work locally in live mode. Offline mode includes the two examples above and the four-condition walk.

### Try the rollout that looks successful

Open **New experiment**. Use **Walk** to test a fault or a pair. Use **Fleet test** to evaluate the walking controller update. **Investigate walk** opens the walk evidence. After a fleet rehearsal, **Investigate fleet** returns to that study.

1. Choose **Fleet test → Replay the first 4 missions**. Both controllers face a push, sensor lag, a slick floor and all three together. Only the update succeeds on the slick floor. The first group passes the check.
2. **Replay 16 more missions**. The first four stay in the test. The update finishes 11 of 20 walks, up from 7. Select **Current only**. One walk used to work and now fails. The test stops.
3. **Compare mission 08**. Both ducks stay upright. The original finishes 19.4 cm from the centerline. The update finishes 22.4 cm away, beyond the 20 cm limit. Open **Black box** to verify the pair or save its 902-byte recipe.
4. Return to Mission control. Choose **See full study** and select **Current only** to step through all seven lost walks. Try **Latest first** in the timing settings. A different walk now stops the same update.

The instant route uses saved MuJoCo simulations. The live edition also offers **Run both controllers again in MuJoCo**. It repeats eight walks on your device, then 32 more if you expand the group. Each new result must reproduce its study trace. The app uses independent simulated missions throughout.

![Mission 08 shows two trunk paths at the 25 percent rehearsal. Current finishes inside the goal and Update misses laterally.](docs/mission-control.svg)

This rehearsal uses 140 paired missions from two simulation studies. Nothing is deployed. [Follow the investigation](docs/engineering.md).

- **[Design space](docs/design-space.md)** compares 16 grip and latency targets. Change the mission mix, cost of failure or fall constraint. Inspect the 40 underlying walks and see whether leaving out one timing changes the decision.
- **[Policy lab](docs/policy-lab.md)** lets engineers bring a bounded ONNX speed rule, apply it to the current walk and reproduce the separate development benchmark through a local SDK. The development example clears one goal by just 4.43 mm.
- **[Black box](docs/incident.md)** rebuilds an incident from its recipe and checks the trace digests before opening it. [Download a sample](tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath).

### Run the playground

**Choose the step.** In [live Run mode](#build-locally), push the duck, delay readings, make the floor slick, add adhesion or move the platform while it walks. A fresh lap starts after 12 seconds of clean walking or four seconds after the last disturbance begins. **Push** and **Sensor lag** each offer a single event or a random sequence. Choose **New lap at 2.00 s** to start at a repeatable step. Choose **Compare walks** to repeat that lap. Open **Sensor and motor response** and select a reading to pause on its step. Export the original, unchanged repeat and alternative.

![The slick floor and normal grip walks start together. A motion print shows body origins at five instants and full tilt curves. At 4.48 seconds the original tilts 151.4 degrees and the alternative tilts 0.9 degrees.](docs/motion-print.svg)

The floor changes at **2.00 s**. Motion first differs at **2.02 s**, when the right ankle positions are **2.32 mm apart**. This measures the difference between two simulated walks. It does not measure how far a foot slid. At **4.30 s** the original begins a sustained fall. The print above shows the [six-second pair](reports/playground.json). Its largest tilt gap came at 4.48 s. In the [12-second walk](reports/playground-long.json), the gap peaks at 10.70 s. Both runs share the same first split and fall onset. The unchanged control reproduced the original. [Open the full tilt plot](docs/slick-floor.svg).

In the [field lab](frontend/DESIGN.md), choose **Slick floor → Compare walks**. In recorded mode choose **Compare recordings**. Select **Watch split** to slow down at the first difference. The camera shows the distance between the two trunks. Use **Motion print** to save five moments and the tilt trace together.

**Lab tools** pauses the current walk. **Adjust** changes a preset or duration. In live mode a timing edit stays a draft until you choose **Simulate this step**. **Inspect** lines up the graph, robot and control loop. **Export** saves a graph or trace. Use **Back to walk** or Escape to leave one level at a time. The first comparison works with tools closed.

**Speed-request study** — [Trial data](reports/requests.csv) · [Reproduction guide](experiments/request/README.md)

## Would you ship a controller that finished more walks?

Open **Compare policies → Release review → Replay the loss at 1.38 s**. Under combined disturbances both controllers finished 19/20 walks. Slide across the 20 start times. A new success concealed a lost one. At the lost start time VelStand finished 19.4 cm off center and the candidate finished 22.4 cm off center.

**Keep the current controller.** Current finished 41/80 disturbed missions. Update finished 47/80, gaining 13 walks and losing seven. It failed two of the five release criteria. [The follow-up](#what-the-results-support) found more losses at new timings. Investigate delayed observations before investing in another controller. The [release report](docs/release-api.md) connects that decision to each lost walk and gives developers a versioned JSON interface to the evidence.

## Did the motor target or the body change first?

1. Open **New experiment → Sensor lag → Compare 4 strengths or edit the speed rule**. Keep the 12-second walk and 2.00 s start. Choose **Run 4 comparisons** in live mode or **Compare 4 recordings** offline.
2. **Finish position** shows how far each robot walked and which ones fell. Switch to **Motor response** to see all 14 driven joints at the same instant across four settings. Choose **Play · 1/20×** to inspect the 100 ms response in slow motion. In Control loop and Motor graphs, **Play graph · ¼×** follows the visible interval. **Play walk** uses the full timeline.
3. At **2.02 s**, select **−41.6°** where **Left knee** meets **160 ms**. The motor targets differ by that much, yet both knee angles are **4.6°**. Choose **Policy input**. The delayed walk used a reading from **1.84 s** at **2.00 s**. **Follow this request** shows it reaching the motor one step later.
4. Return with **← Motor response**. Choose **Actual angle** and advance **+20 ms**. At **2.04 s** the knees are **2.3° apart**. Select a reading and close the inspector to see that pose in the lab. **Save motor plot** exports the current comparison.
5. Try **Change settings → Side push**. Here, motion differs first. [Inspect all 12 outcomes](reports/experiment-sweeps.csv) and [check the timing evidence](EVALS.md#what-moves-first).

[![Applied targets at 2.02 seconds. Four delays by 14 joints, with the largest difference of −41.6 degrees at the left knee under 160 ms delay.](docs/motor-response.svg)](docs/motor-response.svg)

In live mode, move the onset one control step at a time to test a different point in the gait. To change the recovery strategy, choose **New experiment → Compare 4 strengths or edit the speed rule → Or change the controller’s speed rule**. That experiment holds the disturbance fixed and compares controllers from reset. The locked studies stay unchanged.

## Try a fall

1. Open **dist/index.html** after building, or start the local server below. The playground loops a 12-second walk from reset. Pause at any time, turn looping off or select **Lab tools → Adjust → 6 s** to reproduce the study duration. Reduced motion starts paused.
2. Select **Slick floor**. Read the hypothesis and choose **Fall began** to jump to the first sustained tilt. Reduced motion opens at this instant.
3. Choose **Compare recordings** offline or **Compare walks** in live mode. **Watch split** slows the change, holds the first physical difference and stops at the largest tilt gap. Reduced motion starts paused. Teal shows the original and yellow shows the alternative. The automatic comparison continues after the highlight when looping is on. Both poses use MuJoCo body transforms. The trails show up to one second of trunk movement after divergence.
4. Open **Motion print**. Choose a pose pair to return to the same instant on the graph, or save a self-contained SVG with both trace digests. Switch to **Top view** to see the two paths from above. Each square is 10 cm. Open **How did it respond?** to jump between the first change in the policy output and the first change in the motor target.
5. Try **Side push → Lab tools → 4 N**. The two 100 ms pulses start at 2 and 8 s. Choose **Inspect**, select the six-second checkpoint, switch the graph to **Off center (cm)** and follow the walk to 12 s. It stays upright but ends outside the 20 cm band. The glove marks applied force, the wet sheen marks lower friction and the clock shows sensor lag. These illustrations follow the physics samples. The model has no hand collisions or fluid dynamics.
6. Open **Compare policies → Replay a loss**. Choose **Update leaves the band**, then select the **Current** row. The controller switches at the same instant. The graph now tracks sideways movement. The dashed line marks 20 cm and the score uses the finish position. Both controllers ran from reset with the same disturbance.
7. **Next lost walk** cycles through the seven regressions. To see the original study, choose **Compare policies → Severe**. Select any score to inspect falls and uncertainty. Choose **Replay this walk** for its representative episode.

### Explore the study or change the controller

**Compare policies** shows completed, gained and lost walks for each controller. Choose **Moderate**, **Severe** or **Follow-up**. Open **Inspect 80 missions** in Moderate, filter by condition and result, and save the selected pairs as CSV. Under **Follow-up**, choose **Lost** and select a loss to replay that exact pair. All 19 follow-up and seven moderate losses for Update have verified replays.

In **Live simulation**, choose **Compare policies → Edit a speed rule**. Change how much tilt or angular velocity reduces the requested speed. **Run both walks** simulates Current and your settings separately from reset. Inspect the requested speed and trunk tilt on the same timeline, then save the settings and measurements as JSON. The recorded edition supports the response preview and settings export only.

This is a development experiment at 1.56 s with a fixed six-second goal. Both controllers can differ before the disturbance. A single pair cannot qualify a change for release. The walking network, training data and locked studies stay unchanged.

### Does the timing matter?

In **Live simulation**, choose **Lab tools → Adjust → 6 s**, then **Side push → 4 N**. At the default time of 2.00 s Microduck walks 46.3 cm forward. Open **Change the timing**, set 2.38 s and choose **Simulate this step**. It stays upright again but travels only 30.4 cm, short of the 45 cm goal. [Inspect both trials](reports/timing.json). **Compare walks** runs a matched control and a fresh undisturbed alternative. The first physical difference is at 2.40 s in the pinned runtime. Selecting Side push from the main controls restores the 2.00 s default.

The slider selects the next experiment. It leaves the current evidence untouched. Each live onset from 1.00 to 4.00 s is selectable in 20 ms steps. The other study timings remain fixed.

### What did the controller ask for?

Choose **Compare policies → Follow-up study → See Update fall with 60 ms lag**. The replay opens at 5.14 s, the start of a sustained fall. Select **Update requests 0 cm/s**, then **Current**. At 4.98 s Update asked for zero forward speed while Current still requested 20 cm/s. Update was already tilted 31.3°. [See the speed graph](docs/request.svg).

**First request difference** goes back to 0.08 s. The poses differed at 0.12 s, well before sensor lag began at 3.16 s. Both controllers ran from reset. This comparison cannot establish whether asking for zero caused or prevented a fall. **Inspect 19 lost walks** opens every follow-up regression. **Next lost walk** stays within the selected study.

### Would continuing to walk prevent the fall?

On the same review, choose **What if Update kept asking for 20 cm/s?** The inspector shows the learned controller in both arms. **Override** jumps to the request change, **Motion split** to the first physical difference and **Fall onset** to the sustained tilt. These are recorded simulations, including in live mode. Close the inspector to return to the paused walk.

All five historical falls persisted at the same sample. On 20 new timings the first-zero override prevented no falls and lost one completion.

### Read the graph

**Expand** opens a full-size plot. Point to read both traces, wheel or pinch to zoom, and drag to pan. Arrow keys move by 20 ms. Press **0** to reset the time range. **Save view SVG** includes the selected interval, cursor, full-walk maximum and trace digests. The small opening plot tracks both ankle origins in millimetres above the floor. It cannot determine foot contact.

![The first sustained fall begins at 4.30 seconds. The normal-grip walk stays upright. The largest gap in the 12-second walk occurs at 10.70 seconds.](docs/expanded.svg)


In a comparison, **Largest tilt gap** and **First divergence** sit together above the disturbance controls. Choose either to pause at that sample. The current moment is underlined.

Drag across the graph or use the arrow keys to move 20 ms at a time. Switch between **Trunk tilt**, **Off center** and **Forward** at the same instant. Under **Lab tools → Inspect**, **Zoom in** isolates one second around the disturbance. Press play to inspect that window at quarter speed. **Full walk** returns to the selected duration. Both bodies always follow the same clock.

Choose **Compare all signals** during a comparison. Drag across any of the three plots or use the arrow keys. All three cursors and the robot follow one instant. **Split** returns to the first physical difference. **Save all three** exports the current comparison with that instant marked. [See a six-second example](docs/signals.svg).

Under **Lab tools → Export**, **Save graph** exports the selected time window, readings, units and trace digests as a standalone SVG. **Export trace** saves the underlying episode or counterfactual comparison as JSON. In a controller comparison the graph shows both runs and the trace contains the selected controller only.

The standalone file opens offline and replays recorded MuJoCo experiments. It embeds representative walks from both maps, both sides of seven moderate and 19 follow-up regressions, and two balance cases (about 67 MB in this build). **Live simulation** requires the isolated localhost server. Its worker runs fresh six- or twelve-second episodes and recomputes the unchanged control and single-variable alternative on demand. The interface labels these modes separately.

### Did motion or the motor target change first?

Choose **Sensor lag** and compare the walks. Under **First response**, open **Compare signal traces**. Step through **Input**, **Target** and **Motion split**. At 2.02 s, the two motor targets differ by over 41°, while both measured knee angles still read 4.6°. The first physical difference arrives one sample later. Try **Slick floor** and the order reverses.

[Inspect the synchronized knee trace](docs/response.svg) or [read the 14 reference comparisons](reports/responses.json). The lab selects the joint with the largest output difference at the first changed decision. That observation alone cannot diagnose a faulty joint.

### Can it regain balance and still miss the goal?

Open **Compare policies → Balance pilot** or **Side push → Explore a walk that regained balance**. Select **Sustained lean**, **Stable progress** and **Forward at finish**. The graph follows each event. Microduck steadied at 33.9 cm and ended at 18.6 cm. Remove the push to see the [same walk reach 65.1 cm](docs/balance.svg).

Open **Motion & timing** to inspect the balance rule, command tracking and local measurements. The [pilot](reports/balance.json) varies push timing across 20 walks using the frozen controller. These exploratory runs do not affect the policy rankings.

For a more difficult case, open **Compare policies → See stable steps after a fall**. Jump from **Fall threshold** at 3.94 s to **Stable progress** at 5.46 s. The walk still failed. Test it again without the push. In **6 s → Side push → 6 N → Why did it fall?**, inspect where the tilt and body-contact rules disagree.

### Why did the better controller lose?

![On the matched moderate trials the projected ranking reverses as the share of sensor lag increases. At 70% lag the baseline completes 41.5% and the candidate completes 38.5%.](docs/drift.svg)

In **Compare policies → What if sensor lag becomes common?**, move the slider from 25% to 70%. These are the same measured walks under different hypothetical mixes. The new controller goes from a 7.5-point lead to a 3-point deficit. The paired interval includes zero. Open **Inspect a lost walk with lag** to see why a 20.014 cm finish counts as a miss.

## Where the idea came from

The [Gemini Multimodal AI Agent](https://github.com/Shubhamsaboo/awesome-llm-apps/tree/main/starter_ai_agents/multimodal_ai_agent) in [Awesome LLM Apps](https://github.com/Shubhamsaboo/awesome-llm-apps) combines video analysis, Gemini and web search to answer questions about uploaded footage. It inspired a question for Aftermath. **What if you could test the explanation by running the scene again?**

| Original experience | Aftermath |
|---|---|
| Upload footage | Disturb a walking robot in MuJoCo |
| Ask what happened | Detect an incident and locate its onset |
| Read a generated explanation | Inspect a hypothesis against measured signals |
| Watch footage | Scrub synchronized 3D poses and telemetry |
| Receive an answer | Change one condition and compare two simulated futures |
| | Train and evaluate a recovery supervisor |
| | Separate drift in the trial mix from policy regressions |

The engineering foundations are [Microduck](https://github.com/pollen-robotics/microduck), [Microduck RL](https://github.com/pollen-robotics/microduck_rl) and [MuJoCo](https://github.com/google-deepmind/mujoco). The investigation runs locally without Gemini or a search service. [Sources and implementation decisions](RESEARCH.md) · [Licenses and restrictions](THIRD_PARTY_NOTICES.md)

## Build locally

[Review the source release checklist](docs/release-readiness.md) before distributing a build. A successful local test run cannot clear the model or generated pages for redistribution.

Use Linux x64 with Node 22.22.0 and Python 3.12. The first two commands require downloads unless dependencies are already present. Review [third-party notices](THIRD_PARTY_NOTICES.md) before obtaining the external files. Do not redistribute the generated bundle until its third-party terms are cleared.

    npm ci --ignore-scripts
    npm run assets
    npm run verify
    python3 -B backend/serve.py --open

The server opens the live lab in your default browser. It tries port 8765 and automatically selects a free port if another app is using it. Use the exact URL printed beside **Aftermath** in the terminal. Leave the terminal running during your review and press Ctrl+C to stop. Omit `--open` to start without launching a browser.

To reopen a bookmarked address, use `python3 -B backend/serve.py --port 45695 --open`. An explicit port stays fixed. If it is occupied, the launcher exits without opening a tab.

Live experiments stream movement and trunk tilt as MuJoCo integrates. Findings and exports appear after the full walk passes verification. **Session replay** reopens a recently simulated walk with identical settings. Testing an explanation still runs fresh physics. Use `node tests/walk-latency.mjs` after building to time the worker. Add `--single` to measure the lower-memory path.

If an older tab reports a worker timeout, reload with **Ctrl+Shift+R**. The live lab now shows its startup stage. **Open recorded trials** is available while it loads. On failure, **Save failure log** identifies the last stage reached. **Retry** starts a fresh worker after a timeout.

For a smaller recorded first visit, append `demo.html` to the printed URL. It contains the entire slick-floor example and loads other episodes on demand. Open `dist/index.html` directly for the complete offline lab. **Live setup** explains how to start the local simulator. If you open `dist/live.html` directly, choose **Open full offline edition** to reach all recordings without a server.

Arrow keys on the timeline move one control tick. Reduced motion starts comparisons paused on the largest tilt gap. Use npm run dev to rebuild and serve. The asset script checks SHA-256 before accepting files. For a local container use docker build -t aftermath . and docker run --rm -p 127.0.0.1:8765:8765 aftermath.

- `npm run lint` checks JavaScript across the lab, backend tools, experiments and tests, plus formatting in the engineering workspace. `npm run lint:python` uses Ruff 0.17.0 on the Python sources. CI runs both before simulation.
- `npm run fleet:check` regenerates 280 measured paths in memory. `npm run incident:check` replays the regression fixtures. `npm run delivery:check` verifies a private staged build including its deferred recordings. See [delivery and rollback](docs/delivery.md).
- For an issue in Engineering, open **Session diagnostics → Save diagnostics**. The bounded log includes operation names, outcomes and relative timings. Model bytes and file contents stay out of diagnostics.
- For full Python coverage, run `npm run request:check` and `npm run build` first. Use `python3 -B -m backend.check_tests` with NumPy available. The post-build check fails on any skipped test.
- `npm run verify` runs the tests, regenerates the build, checks the worker against Node, decodes the standalone recordings and independently checks the response report in Python. It also verifies diagnostic claims, task mixes, physics tapes and contact evidence.
- `npm run readiness` shows [measured KPIs](reports/readiness.md) and local browser and [visitor](docs/visitors.md) evidence. CI runs `npm run readiness -- --software` after both Chromium journeys. Add `-- --strict` instead to require all listed checks including device latency, visitor and research goals.
- `npm run compound:check` rebuilds all 20 directed comparisons and checks their results against [the reference traces](reports/compound-matrix.jsonl).
- `npm run timing:check` reruns both 4 N push timings with matched controls, checks the identical undisturbed trajectories and verifies the recorded results.
- `npm run request:check` reproduces the 75 speed-intervention simulations, their CSV and plotted curves. It checks modified copies and independently recomputes the results in Python.
- `npm run recovery:followup` repeats the frozen 420-run study without training. `npm run drift` recalculates exposure shifts. `npm run drift:benchmark` repeats the local duplicate-inference timing experiment.
- `npm run contacts` checks body contact at 200 Hz. `npm run runtime:check` verifies continuous and restored physics. With matching MuJoCo 3.5.1 Python bindings, `python3 -B backend/verify_runtime.py --native` also measures native differences.
- `npm run study` repeats the original severe study. `npm run severity` regenerates the separate exploratory baseline sweep.
- `npm run balance` repeats the exploratory push pilot. Add `-- 147` to also save the illustrated triplet for `npm run audit:trace -- .artifacts/balance-147.json`.
- `npm run recovery:train` repeats the frozen second search protocol and writes the validation winner. `npm run recovery:evaluate` checks that selection and reruns the 324 paired evaluation episodes. These commands overwrite research reports. Normal builds verify the published local results without retraining. Keep the locked outcomes out of future tuning.
- `npm run run:check` compares eight Run mode pairs against the checked-in outcomes, exercises a last-step disturbance and verifies that a fresh 2.00 s lap reproduces the default sticky-floor trial.
- `npm run release:check` checks the frozen records and decision. `npm run --silent release:report` emits the same JSON as **Download decision**. A valid report can recommend **Hold**.
- For a surface experiment, export the trace from **Lab tools**. In Run mode, choose **Export proof** and use `npm run audit:trace -- path/to/proof.json` to re-simulate all three walks and verify the split, physical hashes and outcome summaries.
- `npm run audit:trace -- path/to/export.json` reruns an exported experiment from reset. It checks physical rows, experiment labels, motion, response and inference summaries. Compare digests only within the same runtime. If the lab withholds a trial, **Save failure log** captures local stage timings and error status without exporting the previous walk. That file is for troubleshooting and cannot be replayed.
- `npm run evaluate` regenerates the clean baseline, all 12 controlled settings at [six](reports/playground.json) and [twelve seconds](reports/playground-long.json), and representative map recordings.
- `python3 backend/parity.py --ort` checks the controller inputs and applied targets against recorded joint state, then evaluates the original graph. The local check used NumPy 2.5.4 and ONNX Runtime 1.31.1. Omit `--ort` for the NumPy check alone.
- `npm run benchmark` measures a warmed Node simulator, including inference, physics, whole control periods and reset memory. See the [performance report](reports/performance.json).
- After `node node_modules/playwright-core/cli.js install chromium`, use `npm run browser:both` to exercise the standalone file and a temporary loopback server. For one mode, run `npm run browser` offline or set `LAB_URL` to the URL printed by the running server. Browser runs write startup and scrub samples to `dist/scrub-<mode>-<width>.json`. Set `CHECK_SCRUB_BUDGET=1` on a representative desktop to enforce the 100 ms p95 target. A successful suite saves a build-specific receipt in `.artifacts`, including desktop renderer heap samples after resets. The two-frame measure estimates a rendering opportunity after synthetic input. It cannot measure physical display latency.

### Review the first visit

Run `npm run browser:both` on a desktop with Chromium and loopback available. The runner checks both editions and prints a local gallery link after both journeys succeed. Compare the first fall, split, rollback and missed mission at 320, 390, 900 and 1440 px. Each run has its own directory under `.artifacts`. A failed run can leave partial screenshots. No screenshot counts as a participant.

Rehearse with `npm run observe -- --practice`. For a real visitor, use `npm run observe` in a separate private terminal. The [first visit protocol](docs/visitors.md) includes the exact prompt, stopwatch controls, scoring and interruption handling. Readiness accepts only a complete ten-person cohort for this build.

### Graphics checks without a browser

The archive check compares the motion print and all four timeline graphs to actual exports. It checks every on-demand episode against the complete archive and rejects missing data. Unit tests separately compare the mix chart to the live slider function. After a deliberate visual change, regenerate them with `node tests/archive.mjs --write-figure` and inspect the diff.

The development install includes Happy DOM for local bundle tests. Only run these checks on your own trusted build.

- `npm run framing` projects CAD bounds through the production Three.js camera for nine render sizes. Use `npm run run:check -- --framing` to repeat this check on the Run mode pairs.
- `npm run fallback` runs the trusted local bundle in DOM emulation and saves the recorded slick-floor comparison at 4.48 s to `dist/slip-overhead.svg`. Run this only on your own build.
- `npm run live:dom` exercises the built live interface in DOM emulation with the production worker in a separate Node thread. It writes a comparison to `.artifacts/live-comparison.json` for `npm run audit:trace -- .artifacts/live-comparison.json`.

These checks do not measure browser layout or GPU performance.

## What the results support

**Hold the new supervisor.** On [20 fresh disturbance timings](reports/followup.json), the learned supervisor finished 14/60 walks, the rule 27/60 and VelStand 26/60. The rule lost two previously successful walks. VelStand remains the default.

The moderate study covers 80 disturbed missions per controller. Update completed 47, Current 41, the rule 39 and the first learned supervisor 39. The historical JSON includes one additional successful clean check for each, giving 48/81 and 42/81 for Update and Current. It gained 13 successes but lost seven that VelStand passed. The change in completion rate on disturbed walks was +7.5 percentage points with a paired 95% interval of −2.5 to +16.25. None of these moderate runs reached the sustained fall threshold. The original severe study remains separate. These results cannot establish a hardware benefit. See [evaluation](EVALS.md), [raw results](reports/robustness.json), [architecture](ARCHITECTURE.md), [research](RESEARCH.md), [roadmap](ROADMAP.md) and [hardware boundaries](docs/HARDWARE.md).
