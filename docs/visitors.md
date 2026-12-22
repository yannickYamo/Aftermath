# First visit study

The target is **at least 9 of 10 unaided starts and 9 of 10 correct explanations**, scored separately within 60 seconds. This is a small formative test. The worksheet is empty until observers collect real visits.

## Before opening Aftermath

Use one build and the same starting view. Recruit ten consecutive consenting first-time visitors. Plan for phone and desktop, including at least one keyboard-only attempt. Confirm first use verbally. Keep failed loads, timeouts and abandoned attempts. Never replace a miss with another visitor.

Build the lab with `npm run build`. Keep the generated `build` field intact. It binds the study to these instructions, the observer, scorer, server, both entry points and the live runtime. If those change, preserve the previous worksheet separately and start a new cohort on the new build. Never transfer scores between builds.

## Guided stopwatch

Rehearse once with `npm run observe -- --practice`. This runs the same prompts in memory, without reading or writing the study. Keep practice runs separate from first-time participants.

Use a private terminal on the observer's computer and a separate screen for the visitor. Have the launch URL or offline file ready. Keep the answer, stopwatch and rubric out of the visitor's view. Run `npm run observe` once per participant from the project root. The observer uses single keys. Nothing in the visitor's browser collects data.

1. Confirm consent and first use. Choose the device, input method and edition. Open the lab and press **Enter** together. Press **W** on the first walking frame or **F** for a failed load. For a reduced-motion start, mark the first ready robot frame and use that same motion setting for the cohort.
2. Read the exact prompt shown once controls are ready. Press **Enter** at the end of the prompt. The 60-second task clock starts then. **S** marks the first deliberate disturbance choice and **C** marks the first visible comparison. Neither resets the deadline.
3. Press **E** as the visitor finishes explaining, **A** if they abandon the task or **X** for a blocking error. A timeout ends the task automatically. Grade each item against the actual replay. Record any help and the first obstacle. The observer's reaction time is part of the measurements.
4. Completed rows are saved to `.artifacts/visitors.json` with owner-only permissions. Reopen the command to continue. Check the ten visits for consecutive order before confirming the final prompt. If the cohort lacked phone, desktop or keyboard coverage it remains unscored. Never replace observations to repair coverage.

The recorder saves an open slot on launch and timings before grading. An interruption blocks the next visitor. Finish the missing fields only if you directly observed them and have reliable contemporaneous timings. Otherwise retain the sheet as incomplete. Keep a single observer process open at a time. If a crash leaves a `.pending` file, preserve both versions before reviewing them. Never share these files.

## Manual alternative

If you already have an independent stopwatch, generate a blank worksheet before the first visit. This command refuses to overwrite an existing study.

```sh
mkdir -p .artifacts
node experiments/visitors.js --template .artifacts/visitors.json
```

Use only the predefined fields. Slots 1 through 10 indicate observation order. Never add names, device identifiers, dates, recordings, quotes or free text. Keep the worksheet private and out of version control.

## One visit

1. Record `firstVisit` as true, `device` as phone or desktop, `input` as keyboard, touch or pointer, and `mode` as offline or live. Keyboard means keyboard only. Measure `walkMs` from opening the page to the first visible walking frame, or the first ready robot frame for a reduced-motion cohort. Record whole milliseconds throughout.
2. Once controls are ready, ask exactly “Can you make Microduck fall, then show what would have happened if one thing had stayed the same?” Start a fresh stopwatch at the end of the prompt. Give no hints.
3. Record `startMs` at the first deliberate selection of a disturbance and `comparisonMs` when the two outcomes first appear together. Both are elapsed from the prompt. Use null for a milestone never reached.
4. Stop when the visitor finishes explaining, leaves, encounters a blocking error or reaches 60 seconds. Record `elapsedMs` and `end` as explained, abandoned, error or timeout. A timeout is exactly 60000 ms. If loading fails before the task, use loadFailure, leave all four times null and mark all four rubric fields false.
5. Mark `helped` true for any assistance after the prompt. Record `firstObstacle` as loading, controls, disturbance, comparison, interpretation, input, error, other or none. If either task was missed, identify the first obstacle. Use other if unclear.
6. While viewing the comparison, did the visitor correctly describe the shared starting state, the single change, the disturbed outcome and the alternative outcome? Mark `sharedStart`, `oneChange`, `originalOutcome` and `alternativeOutcome` individually true or false. Check against the actual runs. A fall is not required if the observed trial stayed upright. Without a visible comparison mark all four false.

## Score once

Set `consecutive` to true only after checking all ten rows in order. First-time status and consecutive recruitment depend on the observer. A worksheet cannot establish them independently. Never guess missing observations.

```sh
node experiments/visitors.js .artifacts/visitors.json
```

A timely start earns the start point even if the explanation times out. A correct explanation requires the comparison, all four rubric elements and an explanation finished by the deadline. Assistance costs both points. Failed attempts remain in both denominators.

Exit 0 means PASS, 1 means HOLD and 2 means invalid or incomplete data with no score. Inspect raw observations by device locally. The aggregate output includes device counts, obstacles and timing medians with their own sample counts. Successful start and explanation times exclude misses. Always report the two counts out of ten alongside timings. These results cannot estimate population success rates.

## Separate follow-up on Factory

After scoring the original task, ask “What changed for delivery 01? Which settings would you keep? Find the 80 published walks. What do those results tell you about this path? Return to the delivery you were inspecting.” Avoid coaching. Score four items independently on a separate, anonymous tally.

1. Identifies the timeout and trained dock.
2. Keeps the default after only three matched starts.
3. Explains that the 80 straight walks test a different controller and cannot validate this route.
4. Recovers the same delivery and replay time.

The proposed follow-up target is eight of ten completing all four, with zero confident claims that the published study qualifies this route. Record assistance and first wrong turns separately. Keep this follow-up outside the timed task and its score. No participants have been scored here.
