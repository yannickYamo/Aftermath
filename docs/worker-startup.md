# Live startup and model parity

A reviewer saw controls become ready in about 5.4 s on a software-rendered browser. Our target is 5 s. A separate measurement identified an avoidable cost during **Building Microduck**. Three.js draws the original CAD, and the simulation worker was compiling all 38 mesh assets again for physics.

## Measured locally · December 20, 2026

| Node worker preparation | Original | Revised |
| --- | ---: | ---: |
| STL files compiled by MuJoCo | 38 | 9 |
| Collision geometries including the plane | 12 | 12 |
| Base model bytes from `mj_sizeModel` | 96,057,492 | 34,984,130 |
| First compile per process, 5 runs each (ms) | 1262, 2425, 1810, 1755, 1508 | 454, 833, 620, 544, 580 |
| Median (ms) | 1755 | 580 |

The timer covers copying files into the WASM filesystem and loading the XML. Each process compiles both models to compare them. Only the first compilation in each process enters the table. The order alternated on a shared Core i7-1365U with Node 22.22.0. Other tests were running. Model size excludes other allocations, and the timer excludes downloads, asset validation, XML filtering, WASM initialization, simulation and drawing. Recheck browser readiness independently with `npm run browser:both`. The 5 s target remains unverified.

## What changes

The [worker](../frontend/worker-model.js) checks the reviewed scene and robot digests. It removes the 70 visual geometry declarations with zero collision masks from the private XML copy and skips only mesh assets left unreferenced. All 15 robot bodies have explicit inertial properties. The source assets, original visual model and reference study compiler remain intact.

Geometry and mesh array indices can change. The parity test compares collision geometry in order and follows each mesh reference to the actual vertex and triangle arrays. It checks masses, inertias, joints, friction, contact settings, sensors and actuator fields. One derived field, [dof_length](https://mujoco.readthedocs.io/en/3.5.0/APIreference/APItypes.html#mjmodel), estimates angular length scale from body size and changes with visual bounds. The test requires [sleep](https://raw.githubusercontent.com/google-deepmind/mujoco/main/src/engine/engine_sleep.c) to stay disabled. Any change to the XML, collision class or sleep configuration calls for a new comparison.

The isolated worker bundle reproduced both controller traces for 26 locked regressions, the clean walk and all three standard disturbance families at both durations. Eight Run mode comparisons verified the push, reduced grip, sticky contact and moving platform. These checks cover specific simulations and do not establish equivalence at every conceivable setting.

## Repeat

After fetching the private assets, run the paired probe. The output reports both timings for each launch.

```sh
node experiments/prepare-long.js
for i in 1 2 3 4 5
do
  node tests/worker-model.test.js
  node tests/worker-model.test.js --worker-first
done
npm run build
node tests/worker.mjs
npm run run:check
```
