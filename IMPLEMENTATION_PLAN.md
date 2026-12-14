# ContainerGuard — Sequential Implementation Plan

**Execution Rule:** Work proceeds **strictly phase by phase**. A phase begins only after the previous phase's **Definition of Done (DoD)** checks pass (`typecheck`, `lint`, `test`, and live Docker verification where applicable).

---

## Phase Overview

```mermaid
flowchart TD
    P0[Phase 0: Monorepo & Shared Contracts] --> P1[Phase 1: System Under Test + Docker Compose]
    P1 --> P2[Phase 2: Control Plane — Dockerode & Chaos Injectors]
    P2 --> P3[Phase 3: Load Generator, Telemetry & Scenario Runner]
    P3 --> P4[Phase 4: Automated Vitest Reliability Suite]
    P4 --> P5[Phase 5: Next.js SRE Dashboard & Real-Time Telemetry]
    P5 --> P6[Phase 6: Optimization, E2E Verification & Report Export]
```

---

## Phase 0 — Monorepo Foundation & Shared Contracts

**Goal:** Establish a strict, zero-duplication TypeScript workspace and shared Zod contracts used by `target-api`, `control-plane`, and `web`.

### Tasks
1. Initialize root `package.json` with npm workspaces (`packages/*`, `apps/*`) and root scripts: `dev`, `build`, `lint`, `typecheck`, `test`.
2. Create `tsconfig.base.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `moduleResolution: "bundler"` / NodeNext compatibility).
3. Configure ESLint + Prettier + `.env.example`.
4. Build `packages/shared`:
   - `faultTypes.ts`: `CONTAINER_KILL`, `CONTAINER_PAUSE`, `RESOURCE_OOM`, `RESOURCE_CPU_STRESS`, `NETWORK_LATENCY`, `NETWORK_DROP`, `APP_HANG`.
   - `scenario.schema.ts`: `ScenarioDefinition` (id, title, category, hypothesis, targetService, faultConfig, loadProfile, slaThresholds).
   - `testRun.schema.ts`: `TestRunStatus`, `TelemetryPoint` (1s bucket), `FaultTimelineEvent`, `SlaResult`, `TestRunSummary`.
   - `containerStats.schema.ts`: `ContainerSnapshot` (id, name, state, health, restartCount, oomKilled, exitCode, cpuPercent, memoryUsageMb, memoryLimitMb).
   - `socketEvents.ts`: Strongly typed Socket.IO server-to-client & client-to-server event maps.

### Definition of Done (Phase 0)
- `npm run typecheck` and `npm run lint` pass cleanly across `packages/shared`.
- Unit tests validate all shared Zod schemas against valid and malformed payloads.

---

## Phase 1 — System Under Test (SUT) & Docker Compose Stack

**Goal:** Build a realistic, production-styled multi-container microservice (`sut-api`, `sut-mongo`, `sut-redis`, `toxiproxy`) designed to demonstrate both resilience best practices and verifiable failure modes.

### Tasks
1. Build `apps/target-api`:
   - Express + TypeScript + Mongoose + `ioredis` + `pino` + `zod`.
   - **Health & Readiness split:**
     - `GET /health` -> Liveness (returns `200` unless `/debug/hang` was triggered).
     - `GET /ready` -> Readiness (checks MongoDB ping; returns `503` if primary DB is unreachable).
   - **Graceful Degradation on Cache:**
     - `GET /api/items` and `POST /api/items` check Redis with a tight `300ms` timeout; if Redis fails or times out, transparently fall back to MongoDB and increment a `cacheFallback` header/metric rather than failing with `500`.
   - **Graceful Shutdown (`SIGTERM`):**
     - Track active in-flight HTTP requests; on `SIGTERM`, stop accepting new connections, drain in-flight requests up to `5000ms`, close Mongo/Redis clients, and exit `0`.
   - **Guarded Chaos Hooks (`ENABLE_CHAOS_HOOKS=true`):**
     - `POST /debug/oom` -> Allocates memory chunks deterministically to trigger cgroup OOM kill (`exit code 137`).
     - `POST /debug/cpu?durationMs=5000` -> CPU-bound computation spike.
     - `POST /debug/hang` -> Causes `/health` to time out / return `503` to verify Docker `HEALTHCHECK` detection.
2. Create multi-stage `apps/target-api/Dockerfile` (`node:22-bookworm-slim` builder + minimal runtime, non-root `node` user).
3. Create `docker-compose.sut.yml`:
   - `sut-mongo` (`mongo:7-jammy`, named volume `sut_mongo_data`, `healthcheck`, `restart: unless-stopped`, `mem_limit: 512m`).
   - `sut-redis` (`redis:7-alpine`, `healthcheck`, `restart: unless-stopped`, `mem_limit: 128m`).
   - `toxiproxy` (`ghcr.io/shopify/toxiproxy:2.9.0`, proxies port `27018 -> sut-mongo:27017`).
   - `sut-api` (connects to Mongo via `toxiproxy:27018`, `mem_limit: 256m`, `cpus: "0.5"`, `restart: unless-stopped`, `HEALTHCHECK` every `3s`).

### Definition of Done (Phase 1)
- `docker compose -f docker-compose.sut.yml up -d --build` starts all 4 containers in `healthy` state.
- `POST /api/items` and `GET /api/items` persist data to MongoDB and cache in Redis.
- Stopping `sut-redis` still allows `GET /api/items` to return `200 OK` via MongoDB fallback.

---

## Phase 2 — Control Plane: Dockerode Service & Chaos Injectors

**Goal:** Build the core backend service in `apps/control-plane` that inspects Docker containers, streams stats/events, and injects/reverts faults safely.

### Tasks
1. Bootstrap `apps/control-plane`: Express, Zod env config, `pino`, `AppError`, `ApiResponse<T>`, Mongoose connection (to `controlplane-mongo` or dedicated DB).
2. Implement `DockerService` (`src/docker/dockerService.ts`):
   - Connect to Docker socket (`//./pipe/docker_engine` on Windows or `/var/run/docker.sock` on Linux/macOS—configurable via `DOCKER_HOST` / auto-detected).
   - `listSutContainers()`: Inspect state, health status, `RestartCount`, `OOMKilled`, `ExitCode`, `StartedAt`.
   - `streamStats()`: 1-second normalized CPU % (using Docker `cpu_stats` / `precpu_stats` delta formula) and Memory MB / Limit %.
   - `watchEvents()`: Listen to Docker `die`, `oom`, `start`, `health_status` events with timestamps for accurate MTTR measurement.
   - Startup reconciliation: ensure no container is left `paused` and no stale Toxiproxy toxics remain from an earlier crash.
3. Implement modular `FaultInjector` adapters (`src/chaos/`):
   - `ContainerFaultAdapter`: `kill(SIGKILL | SIGTERM)`, `pause()`, `unpause()`, `restart()`, plus guaranteed `cleanup()`.
   - `NetworkFaultAdapter`: Toxiproxy client (`addLatencyToxic`, `addBandwidthOrTimeoutToxic`, `resetAllProxies`).
   - `ResourceFaultAdapter`: Triggers controlled `/debug/oom`, `/debug/cpu`, or `/debug/hang` on `sut-api` and observes Docker's reaction.
4. Expose REST endpoints:
   - `GET /api/health`
   - `GET /api/containers` & `POST /api/containers/:service/recover`

### Definition of Done (Phase 2)
- Control plane connects to Docker Desktop, lists all 4 SUT containers with accurate CPU/RAM stats, and can kill/unpause/add Toxiproxy latency cleanly via API calls.
- Unit tests verify CPU/Memory calculation helpers and Toxiproxy client error handling.

---

## Phase 3 — Load Generator, Telemetry Aggregator & Scenario Runner

**Goal:** Build the deterministic test execution engine that runs load against the SUT, injects faults at `t = +10s`, measures recovery, evaluates SLAs, and saves runs.

### Tasks
1. Build `LoadGenerator` (`src/load/loadGenerator.ts`):
   - Lightweight async HTTP worker pool (or `autocannon` wrapper) generating configurable RPS (e.g., 20–50 req/s) against `sut-api`.
   - Aggregates every completed request into **1-second buckets** (`timestamp`, `total`, `success2xx`, `error5xx`, `networkErrors`, `p50Ms`, `p95Ms`, `p99Ms`).
2. Build `ScenarioRunner` (`src/runner/scenarioRunner.ts`):
   - Single-flight execution lock (rejects overlapping runs with `409 Conflict`).
   - **5-Stage Lifecycle:**
     1. **Pre-flight Check:** Confirm all SUT containers are `running` and `healthy`, reset Toxiproxy.
     2. **Baseline Phase (10s):** Run load and record baseline latency & availability.
     3. **Fault Injection Phase:** Inject fault (`t_fault`), record `FAULT_INJECTED` event, keep load running.
     4. **Recovery Observation Phase:** Poll readiness + watch Docker events until container recovers and passes 3 consecutive health probes (`t_recovered`), computing exact `mttrMs`.
     5. **Cooldown & Cleanup (10s, inside `finally`):** Revert any network/pause faults, stop load generator, evaluate SLA thresholds, persist `TestRun` in MongoDB.
3. Define the **6 Core Reliability Scenarios** (`src/scenarios/`):
   - `crash-recovery-sigkill`: `SIGKILL` on `sut-api` -> verify auto-restart & `MTTR <= 10s`.
   - `graceful-shutdown-sigterm`: `SIGTERM` on `sut-api` under active load -> verify `0` dropped in-flight requests.
   - `oom-memory-isolation`: Trigger OOM on `sut-api` -> verify `OOMKilled: true`, `ExitCode: 137`, auto-recovery, and zero impact on `sut-mongo`/`sut-redis`.
   - `cache-dependency-outage`: Pause `sut-redis` -> verify `100%` availability via MongoDB fallback.
   - `db-network-latency`: Inject `1500ms ± 300ms` latency via Toxiproxy on `sut-mongo` -> verify `sut-api` enforces timeouts without crashing or leaking connections.
   - `db-crash-data-durability`: Write sentinel items via `POST /api/items` -> `SIGKILL` `sut-mongo` -> wait for restart -> assert `100%` of sentinel items remain readable.
4. Wire Socket.IO broadcaster (`1 Hz` throttled ticks) + `/api/scenarios` and `/api/runs` routes.

### Definition of Done (Phase 3)
- Triggering any of the 6 scenarios via `POST /api/scenarios/:id/run` executes end-to-end, streams 1s telemetry buckets, saves a `TestRun` document, and leaves the SUT healthy afterward.

---

## Phase 4 — Automated Vitest Reliability Test Suite

**Goal:** Enable CI/CD and command-line execution (`npm run test:reliability`) using **Vitest** so reliability SLAs are verified like real software tests.

### Tasks
1. Create `apps/control-plane/tests/reliability/reliability.spec.ts` using Vitest (`testTimeout: 120_000`, sequential execution).
2. Before suite: verify SUT containers are up and healthy (with clear error message if Docker Compose isn't running).
3. Run each of the 6 scenarios through `ScenarioRunner` and assert:
   - `run.status === "PASSED"`
   - `run.metrics.mttrMs <= scenario.slaThresholds.maxMttrMs`
   - `run.metrics.availabilityPct >= scenario.slaThresholds.minAvailabilityPct`
   - Scenario-specific assertions (`oomKilled === true`, `dataDurabilityPct === 100`, etc.).
4. Generate a summary table in console output / JSON artifact (`reports/latest-reliability-report.json`).

### Definition of Done (Phase 4)
- `npm run test:reliability` runs all 6 reliability tests cleanly and passes reproducibly on a healthy Docker Desktop environment.

---

## Phase 5 — Next.js SRE Dashboard & Real-Time UI/UX

**Goal:** Build a responsive, high-craft observability UI in `apps/web` tailored for live university demos and deep inspection of container reliability.

### Tasks
1. **Design System & App Shell (`apps/web`):**
   - Dark-first SRE palette (slate/zinc surfaces, emerald/amber/rose/sky semantic tokens, `JetBrains Mono` / `tabular-nums` for all metrics, light/dark toggle).
   - Persistent top bar: Docker Engine status pill, overall SUT status, active run indicator + **Abort & Recover** button.
   - Clean sidebar/nav: **Live Console (`/`)**, **Chaos Lab (`/scenarios`)**, **Run History (`/runs`)**.
2. **Live Console (`/`):**
   - **Topology Health Grid:** 4 container cards (`sut-api`, `sut-mongo`, `sut-redis`, `toxiproxy`) updating smoothly at 1 Hz via Socket.IO without layout shift.
   - **Synchronized Telemetry Charts:**
     - Chart A: RPS & HTTP Error Rate (`5xx` + network errors).
     - Chart B: p95 Latency (ms) & Target CPU/RAM (%).
     - Vertical reference markers for `FAULT_INJECTED`, `OOM_KILLED`, and `RECOVERED`.
   - **Live Event Stream:** Compact scrollable timeline of Docker events & phase transitions.
3. **Chaos Lab (`/scenarios`):**
   - Scenario cards explaining the *Hypothesis*, *Fault Vector*, *Target Service*, and *SLA Budget*.
   - **Run Scenario** button (with confirmation modal for destructive tests) and **Run Full Suite** mode.
4. **Run History & Report Detail (`/runs` and `/runs/[id]`):**
   - Filterable history table (Scenario, Status badge, MTTR, Availability %, p95 Latency, Timestamp).
   - Run Detail page: SLA Scorecard, MTTR phase breakdown (`Detection -> Restart -> Readiness`), replayable telemetry charts, and **Export Report (Markdown / JSON)** button.
5. **UX Safeguards:**
   - Skeleton loaders, graceful offline banner when Docker or Control Plane is disconnected, toast notifications, and `React.memo` optimization on live chart panels.

### Definition of Done (Phase 5)
- Full UI works end-to-end with zero console errors, responsive across desktop/tablet, and smooth 1 Hz live charting during an active fault injection.
- Playwright smoke tests verify navigation, scenario listing, and run detail rendering.

---

## Phase 6 — Optimization, Final Verification & University Documentation

**Goal:** Harden performance, ensure clean one-command developer setup, and package artifacts for university submission & demo.

### Tasks
1. Audit memory/resource bounds (verify telemetry streams unsubscribe on idle, bounded buffers, clean `finally` recovery on aborted runs).
2. Add root convenience scripts: `npm run sut:up`, `npm run sut:down`, `npm run dev`, `npm run test:unit`, `npm run test:reliability`.
3. Write `README.md` with clear quickstart instructions, architecture diagram, SLA definitions, and troubleshooting for Windows Docker Desktop.
4. Write `docs/BENCHMARK_RESULTS.md` capturing real measured outputs from running the full suite (MTTR, availability, latency graphs/tables) for the university report and viva demo.

### Definition of Done (Phase 6)
- Fresh clone -> `npm install` -> `npm run sut:up` -> `npm run test:reliability` -> `npm run dev` works seamlessly.
- All unit tests, reliability tests, typechecks, and linters pass with zero warnings/errors.
