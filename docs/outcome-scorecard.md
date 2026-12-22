# How do we know when an autonomous system is ready for the real world?

Aftermath gives a reviewer a way to ask for better evidence before committing to a change. The current recommendation is to **hold the walking update**. A Factory route can qualify a setting for another simulated run on that path. Neither decision establishes physical readiness.

**Who needs this?** A robotics engineer trying to reproduce a failure and a product owner deciding where to spend the next test budget. The product hypothesis is that a shared replay lets both people explain the same trade-off. The next proof is whether new visitors can do this unaided.

## Follow one investigation, then change the scale of the decision

1. **Create and break.** Choose Slick floor. Compare the original and the replay without the grip change. Stop at the first difference. Check that the start, controller and time agree.
2. **Understand.** In Lab tools → Inspect, play an ankle or joint trace. In Control loop use Play graph at quarter speed. Follow a request to see the next applied target. State one observation before offering a hypothesis.
3. **Test a fix.** Try the speed rule on the same walk. In Policy lab, distinguish the active walk from the rule's development examples. In the [slick floor plus push test](../EVALS.md#a-rule-that-passed-the-examples-but-lost-the-walk), the rule that finished 5/5 examples stayed upright and still missed by finishing 58.5 cm off center. The limit was 20 cm.
4. **Ask whether the improvement lasts.** Evaluate that rule on its development fleet. Count lost successes before looking at net gains. In a separate Factory task, use Review training to distinguish practice scores from matched deliveries, then Route fleet to select a miss. Widen a promising comparison with the same settings. Challenge a setting by changing one condition. Retrain with the new condition held fixed.
5. **Rehearse a release.** Open the independent 80-walk study. The published candidate is a different controller. The first four missions pass the rollout rule. Expanding to 20 reveals a lost finish on mission 08. Both robots stayed upright. The full study goes from 41 to 47 finishes, with 13 gains and seven losses. Keep Current and preserve the failed mission as a [regression case](../tests/incidents/8ad2fb0fcb0c6a3cddf76cd1.aftermath).

## Ten outcomes

| Outcome | Demonstration | Evidence boundary or next decision |
|---|---|---|
| 1. Explain failure | Connect replay, event, target and measured angle in [Control loop](../frontend/feedback.js). | Test unaided explanations with newcomers. |
| 2. Test explanations | In the [four-condition experiment](../EVALS.md#four-conditions-one-change), removing the pushes delayed the fall by 320 ms. Both runs fell. | This challenges a proposed explanation on one tape. It does not identify a unique cause. |
| 3. Link hardware and software | Trace sensor age, 50 Hz walking commands, a queued target and 200 Hz physics. [Inspect the protocol](warehouse.md#protocol). | A noisy simulated overhead tracker guides steering. Rendered images and depth do not train the policy. |
| 4. Enable programmable experiments | [Combine conditions](../frontend/compound.js), save an incident and reproduce the controlled branch. | A multi-change stress test cannot attribute an effect to one change. |
| 5. Evaluate AI | Compare a fixed gait, speed rules and a learned supervisor in their respective [evaluations](../EVALS.md). Review Factory's two-parameter search separately. | Align tasks and starts before ranking controllers. |
| 6. Expose regressions | [The walking update](../reports/release-decision.json) loses ground under push and lag despite net gains. Inspect the seven losses. | Do not tune on the locked study. Investigate on fresh development conditions. |
| 7. Choose an investment | In [Design space](design-space.md), extra grip costs four more assumed credits for the same 60% weighted completion. In [Factory](decision.md), more rounds produced a new keep-out violation in a delayed-sensor test. | Prioritize timing and failure investigation over more search. Hardware and software studies use different schedules. Real prices and savings remain unknown. |
| 8. Govern release | [Rehearse expansion and rollback](../LAB.md#try-the-rollout-that-looks-successful). Changing the order changes which incident appears first. | All exposure is simulated. |
| 9. Make failures actionable | Run `npm run incident:check` and `npm run release:check`. A passing reproduction can confirm a Hold decision. | Recheck a promoted case on an independent installation before claiming portability. |
| 10. Serve two levels of expertise | Start with a plain-language verdict. Open the exact pair, signals, score and verification details on demand. | Browser checks measure operability. Human comprehension and delight require observation. |

## KPI contract

Each result belongs to its own population. Keep timings from visitors separate from performance measurements of the simulator. Report the denominator, device, edition and build with each new measurement.

| Proposed KPI | Target | Current evidence |
|---|---:|---|
| First meaningful action | <5 s | Unmeasured. Time from controls ready to first intentional disturbance. Report page startup separately. |
| Explain a failure | <60 s | Unmeasured. Require the shared start, one change and both outcomes. |
| Initiate a counterfactual | <30 s | Unmeasured. Record activation of Compare separately from when its result appears. |
| Unchanged replay consistency | 100% | [180/180 follow-up triples](../reports/readiness.md) passed the unchanged-control and effective-fork checks. Scoped to this set. |
| Unsupported diagnostic claims accepted | 0 | [0/365 unsupported structured suggestions](../reports/claims.json) accepted. This checks a finite vocabulary. |
| Policy inference p95 | <10 ms | [1.0549 ms in Node](../reports/performance.json). Browser and device latency need separate measurement. |
| False incident detection rate | <5% | **Miss.** [Tilt alarm vs simulated contact](../reports/contacts.json) produced 1 false positive among 10 negatives (10%). Precision 5/6 and recall 5/5. The proxy and sample are limited. This is a detector metric, separate from docking. |
| Reproduce promoted cases | 100% | 4/4 [promoted fixtures](../tests/incidents) reproduced from reset with the local runtime. Rerun on each release candidate. |
| Detect known critical regressions | 100% | [Endpoint check](../tests/fleet.test.js) finds 7/7 moderate and 24/24 follow-up cases. Count a lost finish or new fall once per pair. The 31 alerts are known simulated examples, not a future detection estimate. |
| Unaided investigation | ≥90% | No completed cohort yet. Score the same visitors completing both start and explanation, alongside the two existing separate measures. |

## The next decision

**Fund the next test before adding a new model.** Run the [first-visit protocol](visitors.md) unchanged. After the timed task, ask each visitor to explain the difference between matched repeats and successful deliveries, locate a miss, name the next controller and explain why the independent study cannot validate that route. Record where the visitor first goes wrong. If anyone confidently treats a repeat as a success or a simulated decision as permission to deploy, revisit the language before adding capabilities.

Compare an unavailable sensor, a delayed observation and a control error only with separate controlled evidence. Before investing in onboard vision, define a detection task, independent labels, unseen routes, a dropout test and a comparison against the existing tracker. Keep privileged simulator state in evaluation. The [decision record](decision.md) describes the release rule and its limits.
