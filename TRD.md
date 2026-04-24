# Technical Requirements Document (TRD) — Time-Off Microservice

## Executive summary

ReadyOn (ExampleHR) is the employee-facing system for requesting paid time off (PTO). **Human Capital Management (HCM)** systems such as Workday or SAP remain the **system of record** for employment, accruals, and entitlements. This microservice’s job is to:

- Offer **fast reads** of balances and request state from a **local mirror** (SQLite in this reference build).
- On **submit**, call HCM’s **real-time** APIs so eligibility is never based on stale cache alone.
- Ingest **batch balance corpora** from HCM (nightly feeds, policy resets, anniversary accruals) and reconcile the mirror **defensively** against concurrent employee activity.

The implementation uses **NestJS**, **TypeORM + SQLite**, **`@nestjs/axios`** for HCM HTTP, **class-validator** + a global **ValidationPipe** (`employeeId` and `locationId` required on writes), and a **rigorous automated test suite** (unit, Supertest integration/e2e, and scenario tests against an in-process HCM mock).

---

## The challenge: data integrity and dual-write

### Dual-write (split brain)

Two writers can change “truth” for the same `(employeeId, locationId)` balance:

1. **ReadyOn** — employee submits time off; HCM validates and deducts.
2. **HCM** — policy engine grants accrual, carryover cap adjustment, or correction **without** going through ReadyOn.

If ReadyOn **only** trusted its SQLite mirror, the UI could **over-draft** (show 10 days, HCM already reduced to 6). If ReadyOn **only** proxied HCM on every read, the UI would be **slow** and **fragile** when HCM is unavailable.

### Over-draft prevention (this repo)

1. **Synchronous path (submit):** Before persisting anything, the service calls **`GET /balances`** on HCM for a fresh snapshot, runs a **pure pre-check** (`assertRemoteCoversDeduction`), then **`POST /time-off/validate`**. Only after HCM accepts does a **single DB transaction** insert/update the request row and refresh the mirror from **`GET /balances` again** (post-deduction authoritative value). If HCM throws, **no request row** is created and **no optimistic local deduction** is applied outside that transaction.

2. **Asynchronous path (batch):** `POST /time-off/balances/sync-batch` treats each row as **authoritative** from HCM and upserts the mirror. Concurrent submits still go through HCM first; batch can overwrite cache while a manager is reviewing—production would add **reconciliation jobs** and **alerts** (see alternatives).

3. **Concurrency on the same balance row:** `TimeOffBalance` uses TypeORM **`@VersionColumn()`** optimistic locking; `upsertBalanceFromHcm` **retries** on `OptimisticLockVersionMismatchError` so two batch writers or batch + read are less likely to silently lose updates.

---

## Proposed architecture

### Synchronous path (employee clicks Submit)

1. Optional **idempotency key** → return existing request if present (duplicate-safe UX).
2. **HCM `getBalance`** → defensive pre-check (also catches “HCM lower than UI thought”).
3. **HCM `validateDeduction`** → authoritative business rules + deduction in the mock.
4. **HCM `getBalance` again** → mirror refresh value after deduction.
5. **Ensure `Employee` catalog row** exists for the worker id (supports explicit Employee entity in the data model).
6. **DB transaction:** upsert mirror + insert `TimeOffRequest` with status **`pending_manager`**.

### Asynchronous path (HCM batch)

- **Webhook or poller** (out of scope here) delivers a corpus → **`POST /time-off/balances/sync-batch`**.
- Each item **upserts** `(employeeId, locationId, balanceDays)` and stamps `lastHcmSyncAt`, with optimistic-lock retry on the balance row.

### “Locking” and request state machine

| State / mechanism | Role |
| ----------------- | ---- |
| **`pending_manager`** | HCM validated; awaiting manager decision. |
| **`approved` / `rejected`** | Terminal manager outcomes; reject triggers HCM **refund** + mirror refresh in this reference. |
| **Optimistic lock (`version`)** | Prevents lost updates when the same balance row is updated concurrently. |
| **Idempotency key (unique)** | Prevents duplicate submits from double-clicks / retries. |

**Future hardening (not implemented):** explicit states such as `HCM_VALIDATION_FAILED` persisted for audit, **pessimistic** locks for high-contention tenants, or **SAGA / outbox** if HCM succeeds and DB commit fails.

---

## HCM client resilience: circuit breaker

Repeated **network / 5xx** failures increment a lightweight **circuit** (`HcmCircuitService`). After **`HCM_CIRCUIT_FAILURE_THRESHOLD`** (default 5) failures, the circuit **opens** for **`HCM_CIRCUIT_OPEN_MS`** (default 30s) and `HcmClient` fails fast with **503** so ReadyOn does not hammer a degraded HCM. **Business errors (4xx including 409 insufficient)** do **not** advance the circuit. Set **`HCM_CIRCUIT_ENABLED=false`** to disable (e.g. tests).

---

## Analysis of alternatives

### Option A: Pure proxy (no local database)

- **Pros:** Always fresh from HCM; no mirror drift.
- **Cons:** Slow UI; no offline resilience; **total outage** if HCM is down; harder rate limits and caching.

### Option B: Local cache + async sync only

- **Pros:** Fast reads.
- **Cons:** **Stale data** and **over-draft** risk unless submit always re-validates against HCM.

### Suggested hybrid (implemented philosophy)

- **Serve reads** from SQLite for latency (optional `syncFromHcm=true` to refresh).
- **Never commit a deduction** without a successful **HCM validate** in the synchronous path.
- **Batch** overwrites mirror when HCM sends corpus updates; submit path still consults HCM in real time.

---

## Security and design decisions (assessment hooks)

| Topic | Approach |
| ----- | -------- |
| **Input validation** | `ValidationPipe` (whitelist, forbid unknown fields) + DTOs with `employeeId` / `locationId` / `days` rules. |
| **Idempotency** | Optional `idempotencyKey` on create; unique constraint + duplicate handling. |
| **Transactional integrity** | HCM calls **outside** the DB transaction until validate succeeds; then one transaction persists mirror + request. If DB fails after HCM deducts, production needs **compensation / outbox** (documented gap). |
| **Secrets / transport** | `HCM_BASE_URL` from env; production would add OAuth2 / mTLS, timeouts, and structured logging. |

---

## Implementation mapping (repository)

| TRD concept | Code |
| ----------- | ---- |
| Employee | `src/time-off/entities/employee.entity.ts` — ensured on batch upsert and submit. |
| Balance + `locationId` | `TimeOffBalance` (`employeeId`, `locationId`, `availableDays`, `version`). |
| Time-off request | `TimeOffRequest` + lifecycle statuses. |
| HCM client | `HcmClient` + `HcmCircuitService`. |
| Batch sync | `POST /time-off/balances/sync-batch` → `TimeOffService.batchSync`. |
| Pure balance rules (unit-tested without DB) | `src/time-off/domain/balance-rules.ts`. |

---

## Test strategy and Wizdaa “rigor” scenarios

### Unit (`npm test`)

- **Balance rules** without DB: `balance-rules.spec.ts`.
- **HCM circuit** behavior: `hcm-circuit.service.spec.ts`.
- **Service / client / controller** with mocks where appropriate.

### Integration / e2e (`npm run test:e2e`, Supertest + SQLite + HCM mock)

Mapped to the assessment’s three HCM stories:

1. **HCM success → ReadyOn saves request** — `creates a request after HCM validation and mirrors HCM balance`.
2. **HCM insufficient → ReadyOn rejects and stays aligned** — `returns 409 when HCM rejects insufficient balance` + defensive pre-check path in scenarios.
3. **HCM balance changes independently → batch sync updates ReadyOn** — `batch sync + cached balance read` and scenario batch tests.

### API scenarios (`npm run test:scenarios`)

Broad **success / 400 / 404 / 409** matrix for regression safety.

### CI

GitHub Actions **CI** runs build, `lint:ci`, unit, e2e, scenarios, and coverage; artifacts include `coverage/lcov.info`.

---

## API surface (implemented)

- `GET /health`
- `GET /time-off/balances/:employeeId/:locationId?syncFromHcm=true|false`
- `POST /time-off/balances/sync-batch`
- `POST /time-off/requests`
- `POST /time-off/requests/:id/approve`
- `POST /time-off/requests/:id/reject`
- `GET /docs` — Swagger UI

---

## Operational notes

- `DB_PATH`, `HCM_BASE_URL`, `SEED_ON_START`, `HCM_MOCK_PORT`, `HCM_CIRCUIT_*` — see `README.md`.
- **Standalone mock (no build):** `node hcm-mock-server.cjs` at repo root (same HTTP contract as TypeScript mock).

---

## Future work

- Outbox + worker for **HCM success / DB failure** compensation.
- Pessimistic locking or sharded balance aggregates for **hot keys**.
- Authn/z, audit trail, rate limits, and multi-tenant isolation.
- Managed RDBMS + migrations (`synchronize: false`).
