# Would continuing to request forward motion avert the fall?

Local plan fixed before running these interventions. This is an exploratory mechanism test in simulation. It cannot promote a controller. It fixes one alternative without searching for a helpful speed, intervention time or training objective.

## Questions and populations

1. Reconstruct all five candidate sensor-lag falls that Base completed in the frozen follow-up. At the start of each final uninterrupted sequence of zero requests, would requesting the original 0.20 m/s instead avoid sustained tilt by 6 s? The concrete ticks in [plan.json](plan.json) were identified after viewing the original outcomes at revision d9b0534. This selection uses future information. Report all five outcomes individually. No population inference.
2. Test a related rule on the next 20 consecutive, previously unused lag onsets, ticks 181 through 200 inclusive. From reset trigger on the first exact zero request through tick 298. The trigger can see only the current speed proposal and its own latch. It has no access to the onset, future commands, tilt score or outcome. Tick 299 cannot affect a measured pose with this actuator queue. Report all 20 including no trigger, transient zeros, late triggers and successes of the original. This is a different rule from retrospective selection. Adjacent timings share one deterministic gait. Later disturbances leave less time until the horizon.

## One change and controls

Use the pinned MuJoCo backlash scene, frozen VelStand and candidate weights from reports/followup.json. Keep the same 60 ms observation delay after onset, 20 ms actuator queue, initial pose, task and physics. Generate the original, unchanged control and alternative from fresh resets. Replay the prefix by simulation. From the trigger through the last issued request, substitute 0.20 m/s in slot 48 at the input of VelStand. Recompute the supervisor proposal, network decision, delayed motor targets and physics each tick. The trial tests sustained substitution. It cannot identify the effect of a single pulse.

Keep the supervisor proposal in the native recording and log the actual issued speed separately. Check identities, input tapes, finite samples, previous actions, queues, outcomes and digests. Check every action against its effective network input. Require a matching unchanged trace, exact rows before the trigger and identical physical state at the trigger. Require a changed issued request, action, applied target and subsequent physical divergence for an effective comparison. With no trigger require exact equality through the horizon, count a zero paired difference and make no intervention claim. A failed check stops the report. Retain the failure for review.

## Endpoints

Primary endpoint in each group is the count of sustained falls avoided and introduced by 6 s, using the existing onset rule of five consecutive samples at or above 1.2 rad, backdated to the first. Secondary endpoints are task completion (no fall, forward displacement at least 45 cm, absolute lateral position below 20 cm), timing of first fall when both fell, final distances and the first physical divergence. A later fall still counts. Missing falls at the horizon are censored. Keep the original task even when a supervisor slows. Report paired differences as alternative minus original. For the prospective group only, resample whole pairs with replacement 10,000 times using the fixed seed and report 2.5th and 97.5th percentiles for fall and success rate differences. This describes timing sensitivity under empirical resampling, not independent robots or new training seeds. A degenerate interval does not prove equivalence.

No tuning, training, physical actuation or release on these episodes. Preserve the settings, run identities, source hashes, per-case findings and reproducible commands. Keep raw traces private.
