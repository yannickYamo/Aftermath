# Would you ship six more finishes at the cost of seven lost ones?

**Decision — Hold the walking update.** In 80 paired simulated walks, the current controller finished 41. The update finished 47. It rescued 13 misses and lost seven previously successful walks. A team looking only at the total would never see those seven regressions.

Aftermath is for robotics engineers investigating a failure and product owners deciding which changes deserve a wider test. The product bet is that both can use the same replay to understand a trade-off. Actual team adoption and time saved are unmeasured.

## The release rule

Keep the existing controller when a new one loses a known finish or causes a new fall. This conservative choice gives up some potential gains to protect repeatable behavior. A different risk tolerance would require evidence about the consequences of each type of failure. Check the [decision record](release-decision.svg).

## Where to spend the next experiment

Factory tests autonomous navigation. The 80 straight walks above cannot qualify settings for a drawn route. We froze Microduck’s walking network, searched only over cruise speed and steering gain, and compared the winners under new tracker noise and hazard timings.

| Clear-floor training | Attempts | Example docks | Fresh development screen |
|---|---:|---:|---:|
| Starting settings | 0 | 2/3 | 11/25 |
| One round | 4 | 3/3 | 19/25 |
| Three rounds | 12 | 3/3 | 17/25 |
| Five rounds | 20 | 3/3 | 17/25 |

**Invest in testing under stress before expanding training.** Five rounds saved 0.19 seconds over three on the three example finishes. In the separate screen, the five-round controller entered a keep-out zone at 7.14 s with delayed sensors on seed 8404. Both shorter searches docked on that start. The one-round controller had the highest count here but still missed four of five slick-floor deliveries.

Keep the three-round reference reproducible. Use the quick search to screen a new path cheaply. For a route-specific recommendation, test frozen settings on 20 verified paired starts. Require all 20 docks, at least one additional delivery and no new safety failures. Speed alone cannot justify a switch. The [screen](../reports/warehouse-generalization.json) uses one route, one training seed schedule and five starts reused across conditions. It cannot establish an optimal training budget or hardware reliability.

## Four-minute review

1. **First minute.** Choose **Slick floor** and compare the same walk with normal grip. Stop at the first difference. Ask what changed and what stayed fixed.
2. **Second minute.** Open **Would you ship it?** Replay four missions, then 16 more. On mission 08 both robots stay upright. One finishes 22.4 cm off center against a 20 cm limit. Explain the hold.
3. **Third minute.** Open **Factory route** and load the example results. Inspect delivery 01. Starting timed out while Trained docked at 7.26 s. Open **Route fleet · Compare paths** and return to the same replay.
4. **Fourth minute.** Show why a small early gain needs more starts. Compare the [timed push](product-evidence.md#widen-a-factory-test) with the [delayed-sensor regression](product-evidence.md#challenge-the-saved-controller). Ask which test should receive the next unit of simulation budget.

## What comes next

This work demonstrates technical decisions in a simulated product. It supplies no evidence of commercial adoption or hardware deployment.

The [first-visit study](visitors.md) is the next check. A confident claim that the published walks validated a Factory route would be a serious comprehension failure even if the visitor finished every step.
