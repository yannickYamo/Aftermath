# Which upgrade is worth the cost?

**Investigate a 40 ms observation delay and a 0.40 friction target.** This is the lowest illustrative cost among the designs that passed the no-fall check at the default mission mix. Four of its five delayed walks still missed the goal. The next experiment should investigate that gap before any hardware purchase.

## Reproduce the trade-off

1. Open **Design space**. Leave grip and lag missions evenly split, a miss at 20 credits, and **Exclude any design with a fall** checked. The estimate of 19 credits per walk includes 11 for upgrades and 8 for missed tasks.
2. Select the bottom right cell, grip 0.80 and 40 ms. That extra grip costs four more credits per walk with the same 60% weighted completion. Choose **Back to pick**.
3. Uncheck the fall constraint. The estimate drops by one credit. Inspect the five falls in the new recommendation at 160 ms. The 50% weighted completion hides five failed delay tests.
4. Restore the constraint and reduce the cost per miss to 10. Open **Timing check**. Dropping just the 2.06 s onset changes the preferred grip at that price.
5. Open either walk at the selected setting. Live mode reruns one of the five measured starts. The recorded edition offers a separate example at 2.00 s. **Export design study** saves the observations, assumptions, sensitivity and decision as JSON.

## Read the design map

Each row is a friction target and each column a delay target. Press an arrow key to move one row or column, or select a cell directly. A diamond marks the cheapest eligible design. The outline follows the design being inspected. Selecting a cell never changes the recommendation. Changing a price, mission mix or fall rule recalculates the choice and moves inspection to the new pick.

A percentage is weighted completion. A cross followed by a number gives the observed fall count for an excluded design. Inspect either kind of cell for the weighted result, cost arithmetic and separate counts of finishes and falls. **Inspect the ten walks** reveals the underlying endpoints. **Which designs finish more walks within budget?** shows the same 16 targets by upgrade spend. Each budget on its horizontal axis corresponds to one design. The stair line shows the best eligible completion at or below the budget. Its slider and the design map share one selection.

Showing the 16 targets together makes it possible to change just one requirement and see what the extra spending buys. The budget view answers a different question about the best attainable result within a spending cap. The two views use the same measured walks. A design target pairs rates from two separate groups of tests. To observe slippery ground and sensor delay at the same instant, build a two-disturbance experiment in the live playground.

| Selection at default prices | Friction μ | Lag | Upgrade | Weighted completion | Falls in ten tests | Cost per walk |
|---|---:|---:|---:|---:|---:|---:|
| Lowest total cost | 0.40 | 160 ms | 8 | 50% | 5 | 18 |
| Lowest cost without an observed fall | 0.40 | 40 ms | 11 | 60% | 0 | 19 |
| Lower spend without an observed fall | 0.20 | 40 ms | 7 | 20% | 0 | 23 |
| Highest grip | 0.80 | 40 ms | 15 | 60% | 0 | 23 |

The stronger grip target costs four additional credits with identical completion in this sample. At the default prices, all five checks that omit one matched start still select the same targets. Completion across those subsets ranges from 50% to 62.5%. These are sensitivity checks on five fixed timings, with no estimate of field reliability.

## Decision rule

Each point assigns one grip target and one lag target to a robot. Separate mission types expose it to either a traction change or delayed observations. The model uses five measured walks for each type, sharing the same onset times. The mix slider weights their completion rates. For example, a 50% share of each means 5/5 grip successes and 1/5 lag successes yield 60% weighted completion.

Both upgrades count on every walk. Grip costs 0, 4, 8 or 12 credits as μ rises from 0.05 through 0.20 and 0.40 to 0.80. Lag costs 0, 1, 2 or 3 credits as delay drops from 160 through 120 and 80 to 40 ms. Total cost equals upgrade cost plus the weighted miss fraction times the assumed penalty. Ties favor lower upgrade cost. With the fall check on, a fall in either test group excludes a design even if that group has zero weight. A Pareto point offers higher completion than every less expensive eligible design.

Credits are hypothetical. All 16 choices reuse the same 40 MuJoCo episodes. There is no estimate of simultaneous faults. A specific material, sensor or procurement price would require independent measurements. The controller stays fixed. Mixing in learned-controller results from other schedules would confound hardware targets and software changes.

## Evidence

[Recorded endpoints](../reports/severity.json) include onset, first altered contact, final forward and sideways position, fall onset, and success. [The sweep](../experiments/severity.js) checks mixed contact friction and sensor lag in the VelStand simulation. Each walk lasts six seconds. Success requires at least 45 cm forward, less than 20 cm off center and no sustained fall. No individual repeat hashes were recorded in this sweep. Use the playground's verified single-disturbance comparison for a controlled branch. Keep these exploratory data outside release scores.

Run `npm run severity` in a prepared checkout to regenerate the source, then check for changes to `reports/severity.json`. Run `node --test --experimental-test-isolation=none tests/design-space.test.js` to verify the [ranking and onset pairing](../frontend/design-space-model.js). The export carries the sweep's input digests. Tick values are at 50 Hz. [The interface](../frontend/design-space.js) uses one selection for the design map, the budget chart and the export. The [shared walkthrough](../tests/engineering-path.mjs) exercises the recommendation and trial handoff in both editions. The numeric fields `pick`, `guarded`, `unrestricted` and `selected` index `points` by upgrade spend.

## Interface checks

A local DOM emulation exercise checked all 16 cells for 24 settings. It crossed grip shares of 0%, 50% and 100% with miss prices of 0, 10, 20 and 60 credits, each with the fall rule on and off. All 384 selections kept one tab stop, selected the same design on the budget slider and exported the selected design alongside the model’s unchanged pick. An additional keyboard check kept the cursor at the right edge before moving up one grip level. This checks interaction and data agreement. It leaves browser rendering and human comprehension open.
