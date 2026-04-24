# Time-Off Microservice (Wizdaa assessment)

NestJS + SQLite service that mirrors **per-employee, per-location** time-off balances, accepts **batch balance imports** from HCM, and manages a **manager approval lifecycle** while validating deductions against a **mockable HCM HTTP API**.

Full design notes, tradeoffs, and test rationale live in [`TRD.md`](./TRD.md).

### Development approach (agentic + human review)

Parts of this codebase were produced with **AI assistance** (scaffolding, boilerplate, and test harnesses). All changes were **reviewed and adjusted** for correctness: ordering of HCM vs DB work (no local deduction without HCM success), **optimistic locking** on balances, **idempotency**, **circuit breaker** behavior on transport failures, and **explicit test coverage** for success and failure paths. You should treat the **TRD** and **tests** as the primary evidence of engineering judgment.

### Submission layout (zip)

When zipping for Wizdaa, include (no `node_modules` / `dist` / `coverage`):

```text
your-assessment.zip
├── src/
├── test/
├── docs/
├── scripts/
├── TRD.md
├── README.md
├── package.json
├── package-lock.json
├── hcm-mock-server.cjs    ← standalone fake HCM (node hcm-mock-server.cjs)
└── … (config files: tsconfig*, nest-cli, eslint, .gitignore, .github/workflows)
```

## Continuous integration (tests on GitHub)

Pushes and pull requests to **`main`** run [`.github/workflows/ci.yml`](./.github/workflows/ci.yml): **build → lint (no autofix) → unit tests → e2e → API scenarios → coverage**, then upload **`coverage/lcov.info`** as a workflow artifact.

**View results:** in your repository, go to **Actions** → select the latest **CI** workflow run → expand each step for logs. For a written matrix and commands, see [`docs/TESTING.md`](./docs/TESTING.md).

After replacing `OWNER` and `REPO` with your GitHub path, you can add a status badge to this README:

```markdown
![CI](https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg)
```

## Prerequisites

- Node.js 20+ (the repo was developed/tested on Node 22.x; you may see an `EBADENGINE` warning from a transitive ESLint dependency on slightly older Node 22 patch versions)

## Setup

```bash
npm install
```

## Configuration

| Variable         | Required | Description |
| ---------------- | -------- | ----------- |
| `HCM_BASE_URL`   | For request flows | **Root URL of your HCM (Workday, SAP, …) integration** — the service calls `GET {HCM_BASE_URL}/balances` and `POST {HCM_BASE_URL}/time-off/validate`. In production this is a real vendor URL. **For local development you do not need a real HCM** — run the included fake HCM (below) and set this to that URL (e.g. `http://127.0.0.1:3333`). |
| `DB_PATH`        | No       | SQLite file path (default: `timeoff.sqlite`) |
| `PORT`           | No       | HTTP port for **this** API (default: `3000`) |
| `SEED_ON_START`  | No       | `true` = load demo balances on app boot (same as `npm run seed`) |
| `HCM_MOCK_PORT`  | No       | Port for **`npm run hcm:mock`** or **`hcm-mock-server.cjs`** (default: `3333`) |
| `HCM_CIRCUIT_ENABLED` | No  | `false` disables transport circuit breaker (default: enabled). |
| `HCM_CIRCUIT_FAILURE_THRESHOLD` | No | Consecutive transport/5xx failures before opening circuit (default: `5`). |
| `HCM_CIRCUIT_OPEN_MS` | No | How long the circuit stays open (default: `30000`). |

**You can ignore `HCM_BASE_URL` until you use** `syncFromHcm=true`, **create time-off requests**, or **reject** (those paths call the HCM HTTP API). Reading **cached** balances after a batch sync or seed does not need it.

### Local “fake HCM” (no Workday/SAP account needed)

**Option A — no build:** from the repo root, demo balances baked in:

```bash
node hcm-mock-server.cjs
```

**Option B** (TypeScript mock + full demo state from `demo-balances.ts`):

```bash
npm run hcm:mock
```

Terminal B — point the app at it and run:

```bash
export HCM_BASE_URL=http://127.0.0.1:3333
npm run start:dev
```

Then Swagger flows like **POST /time-off/requests** will validate against that mock.

## Demo data (seed)

Realistic **per-employee, per-location** balances are defined in `src/seed/demo-balances.ts` (e.g. worker `10384721` at `US-NY-NYC-HQ` with **18.5** days).

Load them anytime (writes/updates SQLite):

```bash
npm run seed
```

Or start the API and seed automatically:

```bash
SEED_ON_START=true npm run start:dev
```

After seeding, try in Swagger: `GET /time-off/balances/10384721/US-NY-NYC-HQ` (no HCM required).

## Run

```bash
# development
npm run start:dev

# production build + run
npm run build
npm run start:prod
```

With the app running, open **Swagger UI** at [http://localhost:3000/docs](http://localhost:3000/docs) (or the same path on your `PORT`) to browse schemas and execute requests. Raw OpenAPI JSON: `/docs/json`.

## API (quick reference)

- `GET /health`
- `GET /time-off/balances/:employeeId/:locationId?syncFromHcm=true|false`
- `POST /time-off/balances/sync-batch`
- `POST /time-off/requests`
- `POST /time-off/requests/:id/approve`
- `POST /time-off/requests/:id/reject`

## Tests and coverage

```bash
# unit tests
npm test

# e2e tests (includes an in-process HCM mock server)
npm run test:e2e

# scripted API scenarios: success paths, 4xx validation, 409 conflicts, 404 not found
npm run test:scenarios

# coverage (unit tests)
npm run test:cov

# unit + e2e + scenario suite (recommended before zipping a submission)
npm run test:all

# same checks as GitHub Actions (build, lint, all tests, coverage)
npm run test:ci
```

See [`docs/TESTING.md`](./docs/TESTING.md) for the **test matrix**, **expected counts**, and where to find **CI logs and coverage artifacts**.

**Proof of a real local run:** run `npm run test:report` and open [`docs/LATEST_TEST_RUN.txt`](./docs/LATEST_TEST_RUN.txt) (committed after you regenerate it) — it includes command output, coverage table, and every test case listed as **PASS**.

## Submission zip notes

- Exclude `node_modules/`, `dist/`, `coverage/`, and local `*.sqlite` files.
- Keep the archive under 50MB.
