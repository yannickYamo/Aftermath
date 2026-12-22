# Roadmap

Aftermath asks one question: how do we know when an autonomous system is ready for the real world? Today it answers it in simulation, for one small walking robot. This page says where it stands and what comes next.

## Where it stands

| Question | Evidence | Decision |
|---|---|---|
| Can we repeat the failure? | 180 of 180 matched follow-up controls, 2,400 exact physics intervals, 31,800 reference input vectors | Pass within the pinned runtime |
| Can someone inspect a single change? | Twelve settings, two balance cases, a synchronized ghost, linked motion print, motor response and trace export | Automated flow passes. Observation with people is open |
| Can we trust the explanation? | 36 supported facts accepted, 365 unsupported candidates rejected. Tilt agreed with sustained contact on 14 of 15 walks | Hold the 90% precision claim |
| Does a successful fix generalize? | [Low tilt gain](docs/slick-floor.md) saved the slick walk and lost nine earlier finishes across 80 development missions | Hold |
| Should we switch policies? | 47 of 80 against 41 of 80 disturbed completions, with seven lost walks. Follow-up 14 of 60 against 26 of 60 | Keep VelStand |
| Can a route controller earn a switch? | [Factory route](docs/warehouse.md): 15 of 20 to 20 of 20 docks under a timed push, no delivery lost | Use the trained settings on that route |
| Is it fast? | Warmed Node p95 inference 1.05 ms, control period 9.37 ms | Node budgets pass. Browser and device checks are open |

[Evidence table](reports/readiness.md) · [Study results](EVALS.md) · [What was built and why](docs/engineering.md)

## Next

1. **Watch first-time visitors.** Ten consecutive people, at least nine unaided starts and nine correct explanations within 60 seconds, following the [first-visit protocol](docs/visitors.md). Unsuccessful visits are kept.
2. **Stress before more training.** Test unseen layouts, different floors and sensor delays before adding training rounds. Five rounds bought no extra deliveries over three.
3. **Tighten the incident detector.** Review the cases where tilt and contact disagree on independently labeled walks. The false-alert rate is 10% against a 5% target.
4. **Measure in real browsers.** Startup, scrub latency under 100 ms and memory on a phone and a desktop, in both the 3D and the top view.
5. **A new supervisor, on fresh data.** Choose the recovery objective first: avoiding a fall, returning to stable progress, or finishing the requested motion. Freeze the candidate and register held-out trials before scoring. Never tune on the locked studies.
6. **Perception.** Before onboard vision, define a detection task, independent labels, unseen routes and a comparison against the overhead tracker.

## Later

Native simulator and shadow hardware traces are [future work](docs/HARDWARE.md). No real robot has been connected, and nothing here actuates hardware.

## Distribution

The source is MIT. Generated pages, container images and hosted demos contain third-party material and need their own review. See the [release checklist](docs/release-readiness.md) and the [third-party notices](THIRD_PARTY_NOTICES.md).
