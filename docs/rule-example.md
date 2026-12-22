# Can a gentler rule preserve every finish?

**None of the 76 additional settings screened earned an independent test.** For 66 settings we found at least one walk that Current finished and the rule missed. The other 10 gained no finishes. The separate slick-floor demonstration is outside this screen. The criteria for advancing remain unchanged.

## Try the trade-off

In [Policy lab](policy-lab.md), enter bias **1.30**, tilt gain **0** and turn gain **0.08**. The speed request stays at 20 cm/s until measured angular speed exceeds 3.75 rad/s. On the development schedule it changes 28 walks, but all 36 prior finishes and 44 prior misses stay in the same category.

Lower **only the bias** to **1.20**. Now the request starts dropping at 2.50 rad/s. Inspect development mission **65**, a 3 N push at 2.42 s. Current reaches 450.402 mm, clearing the 450 mm goal by less than half a millimeter. The first rule leaves that walk unchanged because angular speed peaks near 3.66 rad/s. With the lower bias the first different command appears at 2.48 s, 60 ms after the push begins. Motion first differs at 2.52 s. Microduck travels about 429 mm. It stays upright and still fails the task. Use full-precision endpoints for scoring.

For a tilt-only example, **1.33 / 1.5 / 0** starts slowing above 0.22 radians (about 12.6°). Only seven pushes change the request. All seven still miss.

A better follow-up than choosing gains from a leaderboard is to inspect how much forward progress and lateral margin the rule spends. Freeze the next hypothesis before collecting independent evidence.

## Reproduce the screen

With the local simulation assets installed, run `node experiments/rule-example.js --demo` for the two bias settings on mission 65. This runs eight simulations, including unchanged repeats. The times printed are ticks at 50 Hz.

For the full screen run `node experiments/rule-example.js`. This checks the [machine record](../reports/rule-example.json). The `--write` flag regenerates it. The [script](../experiments/rule-example.js) lists every tested triple in bias, tilt, turn order and groups rejected settings by one lost mission. A witness is sufficient to reject a setting. Its mission number need not be the earliest loss or the only loss.

- The screen was exploratory. We selected settings manually in batches, inspecting prior results and peak observed tilt and angular speed. We tried later onset, smaller gains, individual sensor terms and mixtures. No model was trained.
- The script uses only the [development fleet](../frontend/policy-lab-schedule.js). Four conditions at 20 disturbance times give 80 starts. Current finishes 36. Preliminary checks also inspected Current on the five separate examples. These do not enter the counts. No setting cleared the development fleet, so none proceeded to a full five-example comparison or independent evaluation.
- Each verification rebuilds 80 Current traces, checks hashes against the archived matching repeats, and runs 229 rule simulations from reset. Of those, 66 reproduce a lost finish and 163 cover every changed request path for the remaining 10 settings. In this deterministic runtime, a rule that emits identical float32 commands for every Current observation cannot change the path. Such cases need no extra integration. At the first difference we require new closed-loop simulation. No paths are edited.
- Each recorded rule check contains a one-based mission number, the first changed request tick, a trace hash and unrounded outcomes. Running the script again compares those hashes and all outcomes. This compact rejection screen omits untested pairs and cannot supply full per-rule success rates, uncertainty intervals or release decisions.

These results concern this simulator, rule family and deliberately reused development starts. They do not establish that all possible settings fail or that the controller would behave the same on hardware. Existing [preset comparisons](../reports/rule-fleet.json) and the published study remain separate.
