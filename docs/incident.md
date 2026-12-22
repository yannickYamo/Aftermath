# Black box

After a failure, keep a case an engineer can open, challenge and run again. The [sample incident](../tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath) is 902 bytes. It opens the combined disturbance at 1.38 s in the moderate study. Both controllers stayed upright. VelStand finished 19.4 cm from the centerline, the candidate 22.4 cm. The limit is 20 cm.

## Follow a release decision back to one walk

In the moderate rehearsal, the earliest start times expose this loss when the group grows from four to twenty missions. Open the paired replay and choose **Black box**. This tab uses the walk in the playground. If you only selected a mission on the fleet map, open its replay first.

- Read the event time and the actual disturbances. The sample applies a 2 N push, 0.50 floor friction and 20 ms sensor lag together at 1.38 s. The controllers can already differ by this point because they ran separately from reset.
- The dashed mint and solid yellow traces show sideways position over the entire walk on one scale. The shaded band spans ±20 cm. A walk must finish strictly inside it, advance at least 45 cm and avoid falling. Endpoints come from the original samples, before rounding. In this case New traveled farther forward than Base, but missed laterally by 2.4 cm.
- Use **Rerun and check** in live mode or **Check recording** offline. This checks the current case without first saving it. The lab opens the replay only on a match. For a controlled change, the vertical line on the plot marks the first motion difference. The policy comparison has no intervention marker because both controllers started from reset.
- A match confirms the expected behavior, including any recorded failure. The recorded edition checks existing data. A live rerun also tests whether the physics and controller reproduce the original evidence.

## Reproduce a case

1. Choose **Sticky floor → Compare walks → Black box**. In the recorded lab choose **Compare recordings**.
2. Choose **Keep as regression** to retain a case on this browser. Select **Check** to run it again, or **Remove** to forget it. The button changes to **Regression kept here** and the saved list marks the current file. Storage depends on the browser and origin. There are 12 slots. Nothing is stored until you choose to keep a case.
3. Choose **Save .aftermath** for a durable file. On another matching build open **Engineering → Black box** (on a phone, **Results → Black box**). Drop the file or select **Choose file**.
4. The live lab runs the experiment from reset. The recorded edition checks matching local or on-demand recordings. A mismatch leaves the prior walk in place. A verified comparison opens paused at its first split. A policy regression opens at the candidate's fall or finish.

## Reproduce a fall with four simultaneous conditions

Open the [four-condition case](../tests/incidents/ee3969ea951570b4d16651e3.aftermath) in Black box. The original has two pushes, low sliding friction, foot adhesion and observation lag. The replay keeps both floor properties and lag. The falls start at 2.58 s and 2.90 s. Both the live simulator and the recorded edition can open this exact case. For a different comparison choose **Check the setup → Change setup or comparison** in the live result.

## Reopen a random program

In the live builder, run a random sequence and compare the walks. **Black box → Save .aftermath** preserves its strength, schedule seed, duration and expected evidence. Use **Rerun and check** to repeat that exact sequence. Starting a new random experiment draws a new seed. Custom programs require the live worker. In Run mode, **Export proof** produces a full JSON comparison for `npm run audit:trace -- path/to/proof.json`.

## Make a permanent test

After [building locally](../README.md#build-locally), use the CLI to replay a file, promote it after review, or check the entire suite.

```sh
npm run incident:check -- case.aftermath
npm run incident:check -- --promote case.aftermath
npm run incident:check
```

Promotion reruns the case before writing to `tests/incidents/`. Filenames use the first 24 hexadecimal digits of the SHA-256 file digest. Existing files are never overwritten. Review and commit the new fixture to share it with CI. The suite checks both the filename and the reconstructed evidence. Passing confirms that the simulation reproduced the expected behavior, including a failure. Treat changes to an expected outcome as review decisions. Retain the old case and its original runtime revision when evaluating a fix.

## Trust and limits

The [v1 reader](../frontend/incident-core.js) accepts a single canonical UTF-8 JSON file up to 8 KiB. It checks the robot revision, physics and policy digests, control rate, allowed settings and full trace hashes. It reconstructs labels, measurements and explanations locally. A recorded walk is a verified replay. Only the live worker and CLI recompute physics.

- Playground comparisons require the original, exact unchanged repeat, identical prefix, effective intervention and later motion split. Surface traces preserve the deck frame. Endpoint readings use world coordinates.
- Policy pairs are different controllers running from reset. A lost walk identifies a regression. Establishing the cause needs a separate controlled experiment. A single walk carries no comparison claim.
- The standalone archive covers shipped presets and study examples, including all paired losses. Custom onsets, custom surface settings and additional fleet missions require the live worker or CLI. Streaming laps have a separate **Export proof** and `npm run audit:trace` path.
- Saving an expected digest instead of a scene, executable or trajectory keeps each case small and forces independent reproduction. It also requires a compatible model checkout. Files cannot name URLs, policies to install or user code to run. A successful check provides no authentication of the sender, hardware validation or guarantee that a new simulator version will reproduce the same contacts.

[Targeted tests](../tests/incident.test.js) exercise paired losses, altered outcomes, malformed packages, live fleet missions, custom timing, contact replay and moving-platform frames.
