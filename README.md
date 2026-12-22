# Aftermath

### Know which robots get worse before you ship the update.

[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Aftermath is an open-source reliability lab for robot fleets: break a walking robot in simulation, trace the failure back to a motor command, train a fix, and decide whether the update is ready to roll out.**

It is for robotics engineers who have to reproduce a failure, and for the product owners who decide which change earns a wider test. Both work from the same replay. A simulator shows one run and a benchmark gives one score. Aftermath runs the new controller and the old one from the same start, every time, so you see what the average hides: **the robots that got worse.**

It runs in your browser, on your own machine, with [Pollen Robotics' Microduck](https://github.com/pollen-robotics/microduck) and [MuJoCo](https://github.com/google-deepmind/mujoco). There is no account, and nothing here drives hardware.

![Factory route in Aftermath, on the 3D floor. The starting robot lies where a side push knocked it over. The trained robot stands in the dock. The verdict, the three paired tests and the steering commands share one screen.](docs/images/factory.png)

*One delivery, two controllers, the same start. The original fell after 2.58 seconds. The trained one docked in 8.52.*

[Run it](#run-it) · [Ask it a question](#ask-it-a-question) · [How it works](#how-it-works) · [Results](#results) · [Lab guide](LAB.md)

## Six more finishes. We kept the old controller.

We trained an update to the walking controller and ran both on the same 80 disturbed walks. The current controller finished 41. The update finished 47.

**On the total, you ship it.** Pair the walks and the decision changes:

| On the same 80 starts | Walks |
| --- | ---: |
| Both finished | 34 |
| Only the update finished | 13 |
| Only the current controller finished | 7 |
| Neither finished | 26 |

The update rescued 13 walks and lost seven the robot used to finish. If one of those seven is the route you run every morning, six more finishes somewhere else don't help you.

The rollout rehearsal catches it early. The first four missions pass. At 20 missions the update leads, 11 finishes to 7, and then you reach mission 08. Both robots stay upright. The current controller ends 19.4 cm off the centerline and the update ends 22.4 cm off. The limit is 20. **Three centimeters stopped the rollout.**

![Mission control after 20 simulated missions. The update gained five walks and lost one. The highlighted loss is in the combined disturbance row.](docs/images/rollout.png)

That is what Aftermath is for. A score tells you how many robots finished. A release decision needs to know which ones. ([Read the decision](docs/decision.md))

## Run it

Use Linux x64, Node.js 22.22.0 and Python 3.12. Review the [third-party notices](THIRD_PARTY_NOTICES.md) before downloading the simulation inputs.

```sh
git clone https://github.com/yannickYamo/Aftermath.git
cd Aftermath
npm ci --ignore-scripts
npm run assets
npm run build
python3 -B backend/serve.py --open
```

The first setup downloads the robot model and the simulator and checks each file against a pinned hash. The server prints the local address and opens the lab. With no server, open `dist/index.html` to explore the recorded experiments offline.

### Your first five minutes

1. **Break it.** Choose **Slick floor**. The robot falls in one press.
2. **Ask why.** Choose **Compare walks**. The same walk runs again with normal grip. Stop at the first moment the two differ.
3. **Try a fix.** Choose **Can it finish?** A rule that slows the robot as it tilts runs on the same walk. The robot stays up and finishes.
4. **Ask if the fix lasts.** Test that rule on the development fleet. It gains six finishes and loses nine. Keep the current controller.
5. **Rehearse the release.** Open **New experiment → Fleet test**. Replay four missions, then 16 more, and open mission 08.

### Check the decision without the simulator

With Node.js in the checkout, `npm run release:check` verifies the frozen analysis and `npm run --silent release:report` prints the decision. The [report](docs/release-api.md) includes one clean reference walk beside the 80 disturbed ones, so its totals read **42 and 48 out of 81**.

### Build locally

The six commands above are the whole build. `npm run verify` runs every check, and the [lab guide](LAB.md#build-locally) covers the container, the recorded edition and each check by name.

## Ask it a question

Each part of the lab answers one question a team asks before a release.

| You want to know | Where to look |
| --- | --- |
| **Why did this robot fall?** | **Black box** jumps to the disturbance, the largest lean and the last pose. **Control loop** follows one request through the 20 ms queue to the servo. |
| **Was it really the push?** | Remove one disturbance and rerun the same walk. The lab checks that everything else stayed equal. |
| **Does my fix hold beyond one walk?** | **Policy lab** runs your speed rule on the development fleet and shows the finishes it loses beside the ones it gains. |
| **Can it learn a delivery?** | **Factory route → Train controller**. Twelve practice runs around two corners, then matched tests against the starting settings. |
| **Is an early win enough to switch?** | **Test more starts** widens from 3 pairs to 10, then 20. A switch needs all 20 docks, at least one added delivery and no new failure. |
| **Does it survive a hazard?** | **Challenge trained settings** adds a push, a slick patch or a sensor delay with the controller held fixed. Then retrain and compare. |
| **Where should the next dollar go?** | **Design space** prices a missed job against a hardware upgrade, on walks you can open. |
| **Would I ship it?** | **Fleet test** rehearses the rollout in stages and stops at the first lost finish. |
| **Can I just knock it over?** | **Run mode**. Keep walking and add disturbances as you go. |

![Motor graphs for a side push. The left knee's requested and measured angles share a timeline with both pushes and the other 13 joint traces.](docs/images/motors.png)

## What your team gets

- **A failure you can explain.** One timeline from the fall back to the disturbance, the sensor reading, the request and the motor that followed it.
- **An explanation you can test.** Change one thing and run the scene again. Take the pushes out of a four-condition walk and the robot still falls, 320 milliseconds later. Removing them bought time. It didn't solve the problem.
- **The regressions an average hides.** Every result is a pair on the same start. Under combined disturbances both controllers finished 19 of 20, and they missed different walks.
- **A release rule you can rehearse.** Four missions, then 20, then 80. A new fall or one lost finish sends the fleet back to the current controller.
- **Failures that stay fixed.** Any pair saves as a file of about 1 KB that reruns the case and checks the outcome. Keep it as a regression test.
- **A view of where to invest.** What a miss costs, and whether more grip, fresher sensor readings or more training is the better buy.
- **Two depths.** A plain verdict first. The pair, the signals and the score behind it are one press away.

## How it works

One simulation carries a question from a single step to a fleet decision.

| Layer | What it does |
| --- | --- |
| **The robot** | Microduck, 14 motors. The frozen VelStand walking network runs at 50 Hz on inertial readings, joint positions and speeds. Physics advances at 200 Hz. |
| **Disturbances** | Side push, slick floor, sensor lag, sticky floor and a moving platform. Combine up to five and place each on the timeline. |
| **Paired replay** | Every comparison reruns the same start with one change. The lab confirms that the unchanged run reproduces the incident and that both runs agree up to the change. After it, the controller reacts to fresh feedback at every step. |
| **Training** | On a factory route, a simulated overhead tracker at 25 Hz gives position and heading. A cross-entropy search tunes cruise speed and steering gain, four attempts a round. The walking network stays fixed. |
| **Fleet evaluation** | The winner is frozen and tested against the starting settings on matched starts. Each delivery runs twice, and the simulator scores the true position, independent of the noisy tracker. |
| **The decision record** | A one-page decision, a JSON report and replayable incident files, all checked from the command line. |

![Route fleet compares three matched starts. The first delivery improved, the other two finished with both controllers, and the next action widens the test to ten starts.](docs/images/paths.png)

## Results

**The update that did not ship.** 47 finishes against 41 on 80 paired walks, a gain of 7.5 points. It gained 13 walks and lost seven, so the current controller stays.

**A route controller that earned its next run.** On a factory route with a timed side push, the starting settings docked on 15 of 20 starts. The trained settings docked on 20 of 20 and lost none. All 40 repeats matched.

**A faster controller, held.** Retrained under sensor lag, the controller was quicker on two deliveries and entered a restricted zone on the third. The saved controller stays.

**More training did not buy more deliveries.** Five rounds saved 0.19 seconds over three on the example route. On a separate 25-case screen both finished 17 deliveries, and the five-round winner entered a restricted zone that the shorter searches avoided. The next week goes to floors and sensor delays.

**A fix that saved one walk and lost the fleet.** The slow-down rule that rescued the slick-floor walk gained six finishes and lost nine across the development fleet.

**Evidence that reproduces.** 180 of 180 unchanged replays matched. Four of four saved incidents rerun from reset. None of 365 unsupported diagnostic suggestions was accepted.

Every number, how it was taken and what it does not establish is in [EVALS](EVALS.md).

## How it compares

| | A physics simulator | A benchmark score | Aftermath |
| --- | --- | --- | --- |
| What you see | One run | One number | Two runs from the same start, side by side |
| Which robots got worse | Yours to find in the logs | Hidden in the total | Listed, each one press from its replay |
| Testing an explanation | Rerun by hand | Out of scope | Change one thing; the lab checks the rest stayed equal |
| The release decision | Yours to work out | A threshold | A staged rehearsal with a stop rule and a saved record |

## How far to trust it

Aftermath is early and exploratory. Every result is from simulation, on one small robot and a handful of routes. Nothing here shows that a controller transfers to hardware, and the timings for a first-time visitor have not been measured with people yet. One target is missed today: the tilt alarm raised one false alert in ten quiet cases, against a goal of under 5%.

[EVALS](EVALS.md) has every study, including the ones that failed. [docs/HARDWARE.md](docs/HARDWARE.md) says what would have to be true on a physical robot.

## Why we built it

Robots are leaving the lab faster than the ways we have to judge them. A learned controller arrives with a score, and a score cannot tell you which robot got worse.

Aftermath started with a question about AI that explains video: what if you could test the explanation by running the scene again? In simulation you can. Start from the same instant, change one thing, and the explanation holds or it doesn't. Once that works for one fall, it works for a fleet, and the release decision can rest on evidence anyone on the team can replay.

**Aftermath is our answer to one question: how do we know when an autonomous system is ready for the real world?**

## More

- [LAB.md](LAB.md): every experiment, step by step, and every check.
- [docs/decision.md](docs/decision.md) and [docs/product-evidence.md](docs/product-evidence.md): the decision to hold the update, and when a faster robot should stay in the lab.
- [docs/warehouse.md](docs/warehouse.md), [docs/policy-lab.md](docs/policy-lab.md), [docs/design-space.md](docs/design-space.md), [docs/incident.md](docs/incident.md): factory routes, writing a speed policy, hardware trade-offs and regression cases.
- [ARCHITECTURE.md](ARCHITECTURE.md), [EVALS.md](EVALS.md), [RESEARCH.md](RESEARCH.md), [ROADMAP.md](ROADMAP.md): how the simulation and replay are built, the evaluation protocols, sources and what comes next.

The repository holds source, experiment records and screenshots. The robot model, meshes, compiled simulator and generated app are separate local downloads or build outputs.

## Author

Aftermath is designed and maintained by Yannick Maurice.

## License

Aftermath's original code and documentation are available under the [MIT License](LICENSE). Fonts and other third-party materials keep their own licenses. See the [third-party notices](THIRD_PARTY_NOTICES.md) before redistributing a build.
