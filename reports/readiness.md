# Aftermath evidence

Generated from the committed reports. Run `npm run readiness` for local Chromium and visitor checks. No overall percentage combines these measures.

| Check | Target | Observed | Status |
|---|---|---|---|
| [Unchanged control and effective fork](followup.json) | Every follow-up triple | 180/180 | PASS |
| [WASM open-loop physics](runtime-check.json) | Exact continuous and restored state | 2400/2400 | PASS |
| [Investigation trace links](responses.json) | All 14 comparison identities | 14/14 | PASS |
| [Supported facts](claims.json) | All accepted | 36/36 | PASS |
| [Unsupported structured claims](claims.json) | Zero accepted | 0/365 | PASS |
| [Tilt precision vs contact proxy](contacts.json) | At least 90% | 5/6 | HOLD |
| [Tilt recall vs contact proxy](contacts.json) | At least 90% | 5/5 | PASS |
| [Node inference p95](performance.json) | <10 ms | 1.0549 ms | PASS |
| [Node control p95](performance.json) | <20 ms | 9.3656 ms | PASS |
| [Node throughput](performance.json) | At least real time | 4.0468× | PASS |
| [Changing workload](drift-benchmark.json) | Same archived actions | 27000 outputs | PASS |
| [New controller · moderate](recovery.json) | No lost baseline walks | 7 lost | HOLD |
| [New controller · follow-up](followup.json) | No lost baseline walks | 19 lost | HOLD |

The controller decision applies to the frozen candidate. Baseline remains the default. A successful null replay verifies the simulator comparison. It gives no assurance of hardware behavior.

Node budgets exclude rendering. Diagnostic tests cover a closed vocabulary. Independent incident labels, browser reset memory, physical device checks, native parity, container health and redistribution review require separate evidence. See [evaluation details](../EVALS.md).
