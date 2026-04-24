# Testing overview

## Where results show on GitHub

After you push, open **Actions** → workflow **CI** → select the latest run. Each step (build, lint, unit tests, e2e, scenarios, coverage) logs pass/fail in the job log. The **Upload coverage artifact** step attaches `coverage/lcov.info` for download (HTML report is generated under `coverage/lcov-report/` locally when you run `npm run test:cov`).

## Commands (same order as CI)

```bash
npm ci
npm run build
npm run lint:ci
npm test
npm run test:e2e
npm run test:scenarios
npm run test:cov
```

Local one-liner equivalent:

```bash
npm run test:ci
```

## Saved run log (actual output + every test name)

To regenerate a **real** log file you can commit or attach to a submission:

```bash
npm run test:report
```

That runs the full pipeline and writes **`docs/LATEST_TEST_RUN.txt`** (build, lint, Jest summaries, coverage table, and a **per-test PASS checklist**).

## Test matrix

| Layer | Command | Suites | Tests (typical) | What it exercises |
| ----- | ------- | -----: | ---------------: | ------------------- |
| Unit | `npm test` | 6 | 12 | Health, `TimeOffService`, `TimeOffController`, **`balance-rules` (pure, no DB)**, **`HcmCircuitService`**, `HcmClient` |
| E2E | `npm run test:e2e` | 1 | 7 | Full Nest + SQLite + HCM mock: batch sync, invalid payload, request lifecycle, 409 insufficient, idempotency, reject + refund, health |
| Scenarios | `npm run test:scenarios` | 1 | 17 | Success paths plus `400` validation, `404` not found, `409` conflicts (see `test/api-scenarios.e2e-spec.ts`) |
| Coverage | `npm run test:cov` | 6 | 12 | Unit scope only; generates `coverage/lcov.info` and HTML under `coverage/lcov-report/` |

**Totals:** **36** distinct automated cases across unit + e2e + scenarios (`npm run test:cov` re-runs the **12** unit tests for the coverage report).

### Wizdaa HCM mock scenarios ↔ tests

| # | Story | Where it is covered |
| - | ----- | ------------------- |
| 1 | HCM returns success → ReadyOn saves request | E2E `creates a request after HCM validation…`; scenarios `create request: success 201…` |
| 2 | HCM returns insufficient → ReadyOn rejects, mirror stays consistent | E2E `returns 409 when HCM rejects…`; scenarios `create request: insufficient balance → 409` |
| 3 | HCM balance changes independently → batch sync updates ReadyOn | E2E `batch sync + cached balance read`; scenarios `batch sync: success 201…` + `balance GET: syncFromHcm=true…` |

## Example run summary (local)

Below is a representative summary; your machine may differ slightly in timing.

```
Test (unit)      — 6 passed, 12 tests
Test (e2e)       — 1 passed, 7 tests
Test (scenarios) — 1 passed, 17 tests
Coverage (unit)  — ~32% statements (orchestration paths are exercised heavily by e2e/scenarios)
```

For submission, point reviewers to the **latest green CI run** and optionally attach or host the HTML coverage report from `npm run test:cov`.
