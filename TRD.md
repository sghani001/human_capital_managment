# Technical Requirements Document (TRD) — Time-Off Microservice

## 1. Context and goals

ReadyOn (ExampleHR) is the employee-facing system for requesting time off, while an external Human Capital Management (HCM) system remains the **source of truth** for employment and accrual data. Balances change not only due to employee actions (requests) but also due to **independent HCM events** (policy resets, work anniversaries, corrections).

### Goals

- Provide **fast, accurate balance reads** for employees and **trustworthy validation** for managers.
- Integrate with HCM using both **real-time** APIs and **batch reconciliation** payloads.
- Be **defensive** when HCM responses are incomplete, delayed, or inconsistent with local state.

### Non-goals (for this assessment scope)

- Full authentication/authorization, multi-tenant routing, or HR policy engines.
- Calendar scheduling, weekends/holidays logic, or partial-day rules.

## 2. Personas and user journeys

### Employee

- View balance for `(employeeId, locationId)`.
- Submit a time-off request for `N` days.
- Receive immediate feedback if the request cannot be honored.

### Manager

- Approve or reject requests that are already **HCM-validated** (so approvals are not blind guesses).

## 3. Core domain model

### Dimensions

Balances are **per employee per location**, matching the assessment constraint.

### Entities (conceptual)

- **Balance mirror**: cached `availableDays` plus `lastHcmSyncAt` metadata.
- **Time-off request**: amount, lifecycle status, optional idempotency key, optional HCM reference.

### Request lifecycle (implemented)

1. `pending_manager` — created after successful HCM validation (deduction applied in the mock HCM).
2. `approved` — manager approval (no additional HCM call in this reference implementation; see alternatives).
3. `rejected` — manager rejection triggers an HCM **refund** in the mock, then the local mirror is refreshed from HCM.

## 4. Integration assumptions (HCM)

### Real-time APIs (mocked in tests)

- `GET /balances?employeeId&locationId` → authoritative `balanceDays`.
- `POST /time-off/validate` → validates and deducts days in the mock; returns `409` when insufficient.
- `POST /time-off/refund` → adds days back on manager rejection (test mock capability).

### Batch API (implemented on ReadyOn side)

- `POST /time-off/balances/sync-batch` accepts a corpus of balances and upserts local mirrors.

**Important real-world note:** batch sync can temporarily disagree with in-flight requests. Production systems typically combine **versioning**, **reconciliation jobs**, and **explicit reservation** semantics (see alternatives).

## 5. Key engineering challenges

### 5.1 Split-brain between cache and HCM

Local mirrors drift when:

- HCM grants accruals independently.
- Requests succeed in HCM but local persistence fails (outbox pattern mitigates this).
- Batch sync overwrites local values while UI shows stale numbers.

**Mitigations in this repo**

- On request submission: **pre-check** using `getBalance`, then **`validateDeduction`**, then **`getBalance` again** to refresh the mirror to the post-validation authoritative value.
- Batch sync is treated as **authoritative** for the mirror when HCM sends corpus updates.

### 5.2 HCM may not always enforce invariants

We still:

- Reject obviously invalid requests via HCM validation.
- Compare `days` against a fresh HCM snapshot before calling validate.

### 5.3 Concurrency and double submission

**Mitigations**

- Optional `idempotencyKey` on create (unique constraint + duplicate handling).
- HCM validate is treated as the external guardrail; local DB uniqueness prevents duplicate idempotent writes.

### 5.4 Manager approval vs HCM commits

This reference implementation treats HCM validate as the “commit” for eligibility. In many enterprises, you’d separate **reserve**, **approve**, and **finalize** steps.

## 6. Proposed solution architecture

### Service boundaries

- `TimeOffController` — REST endpoints, DTO validation.
- `TimeOffService` — orchestration, transactions, defensive ordering.
- `HcmClient` — HTTP integration, error mapping.
- `test/hcm-mock-server.ts` — in-process mock HCM with basic balance mutation rules.

### Data store

SQLite via TypeORM for simplicity and portability in the assessment.

### Security considerations (assessment-level)

- Input validation on all write endpoints (`class-validator` + `ValidationPipe`).
- Do not trust cached balances for final eligibility — always consult HCM for mutations.
- Configure HCM base URL via `HCM_BASE_URL` (avoid hardcoding secrets; in production use OAuth/mTLS as required).
- Rate limiting, authn/z, and audit trails are recommended extensions (documented here, not fully implemented).

## 7. Alternatives considered

### 7.1 Local “available vs reserved” ledger

Maintain `available`, `reserved`, and `used` locally and reconcile with HCM periodically.

- **Pros:** clearer UX for pending requests; easier reasoning during batch sync.
- **Cons:** more state to reconcile; more complex invariants.

### 7.2 Outbox + async workers

Write an outbox event before/after HCM calls; a worker ensures eventual consistency.

- **Pros:** robust under partial failures; better operability.
- **Cons:** higher complexity; async UX requirements.

### 7.3 Event sourcing for balances

Store accrual/consumption events; derive balances.

- **Pros:** strong auditability.
- **Cons:** heavier implementation; still needs HCM reconciliation.

### 7.4 GraphQL API

- **Pros:** flexible reads for UI.
- **Cons:** not required here; REST is sufficient and easy to test.

## 8. API surface (implemented)

- `GET /health`
- `GET /time-off/balances/:employeeId/:locationId?syncFromHcm=true|false`
- `POST /time-off/balances/sync-batch`
- `POST /time-off/requests`
- `POST /time-off/requests/:id/approve`
- `POST /time-off/requests/:id/reject`

## 9. Test strategy

### Unit tests (`npm test`)

- Fast tests with mocked repositories/clients where appropriate.

### End-to-end tests (`npm run test:e2e`)

- Boots Nest + SQLite temp file + in-process HCM mock.
- Covers batch sync, HCM-backed reads, happy path request flow, insufficient balance, idempotency, manager rejection refund, and health.

### API scenario suite (`npm run test:scenarios`)

- Separate Jest config runs `test/api-scenarios.e2e-spec.ts`: many **success / failure / error** cases in one process (health, batch sync, validation `400`, not found `404`, insufficient / wrong-state `409`, approve/reject flows).

### Coverage (`npm run test:cov`)

- CI-friendly regression signal; not a substitute for thoughtful scenario tests.

## 10. Operational notes

- `DB_PATH` selects the SQLite file (default `timeoff.sqlite`).
- `HCM_BASE_URL` must point to a real HCM integration or a mock server for request flows.
- **Demo seed:** `npm run seed` (or `SEED_ON_START=true`) loads realistic worker/location balance rows from `src/seed/demo-balances.ts` via the same batch-sync path used for HCM corpus imports.

## 11. Future work (production hardening)

- Authn/z, tenant scoping, audit logs, idempotency keys stored with TTL policies.
- Strong consistency model for batch vs realtime (scheduled reconciliation, alerting on drift).
- Structured metrics/tracing around HCM latency and error rates.
- Migrate SQLite → managed RDBMS; add migrations (disable `synchronize`).
