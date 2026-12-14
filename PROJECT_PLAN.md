# Docker Container Reliability Testing — Project Plan & Architecture

**Project Title:** ContainerGuard — Automated Docker Container Reliability & Chaos Testing Platform  
**Purpose:** University Capstone / Systems Engineering Project  
**Primary Tech Stack:** Full-Stack TypeScript (Node.js, Express, `dockerode`, Vitest, MongoDB, Redis, Toxiproxy, Next.js, Tailwind CSS, TanStack Query, Socket.IO)

---

## 1. Problem Statement & Objectives

Containerized applications are often tested only on the **happy path** (unit tests and basic functional checks when every service is healthy). In production, containers experience sudden crashes (`SIGKILL`), graceful restarts (`SIGTERM`), Out-Of-Memory (OOM) kills, CPU starvation, slow dependencies, and network partitions.

**ContainerGuard** solves this by providing an automated **reliability verification & chaos testing platform** for Docker Compose microservice stacks. It answers measurable engineering questions:
1. **Crash Recovery (MTTR):** When a container crashes unexpectedly, how many seconds pass before Docker restarts it and its `/ready` probe passes again?
2. **Resource Limits & OOM Behavior:** Do `mem_limit` and `cpus` constraints isolate faults without crashing sibling containers, and is `OOMKilled` (`exit code 137`) properly surfaced?
3. **Graceful Degradation:** When a non-critical dependency (Redis cache) goes down, does the API fall back to the primary database without returning `5xx` errors?
4. **Network Resilience:** Under high latency or packet drops between API and MongoDB, do configured timeouts and retries prevent cascading hangs?
5. **Data Durability:** After a hard kill (`SIGKILL`) on the database container, do committed writes persist cleanly on Docker volumes?

---

## 2. Quantified Reliability Metrics (SLAs)

Every reliability test evaluates the System Under Test (SUT) against explicit **Service Level Objectives (SLOs)**:

| Metric | Definition | Example Pass Threshold |
| --- | --- | --- |
| **MTTR (Mean Time to Recovery)** | `t_ready - t_fault_injected` (seconds until readiness returns) | `<= 10.0s` (API) / `<= 15.0s` (MongoDB) |
| **Availability (%)** | `(successful_2xx_requests / total_requests) * 100` during test window | `>= 95.0%` (non-critical fault) / `100%` (Redis outage) |
| **p95 Latency** | 95th percentile HTTP response time during normal & degraded states | `<= 250ms` baseline / `<= 1500ms` under latency fault |
| **OOM Accuracy** | Container exceeding memory cap terminates with `OOMKilled: true` & `ExitCode: 137` | Exact match + auto-recovery |
| **Data Durability** | `%` of committed records readable after database crash & restart | `100%` (zero data loss) |
| **Graceful Shutdown** | In-flight requests completed before exit on `SIGTERM` | `0` dropped in-flight requests |

---

## 3. System Architecture

```mermaid
flowchart LR
    UI["apps/web\nNext.js SRE Console"] <-->|"REST + Socket.IO\n(1s telemetry ticks)"| CP["apps/control-plane\nExpress + dockerode + Load Runner"]
    CP -->|"Vitest / Runner"| TS["Reliability Test Engine"]
    CP <-->|"Persist runs & SLAs"| CPDB[("Control Plane MongoDB\n(or test_runs collection)")]

    CP -->|"Docker Engine API\n(kill, pause, stats, inspect)"| SUT
    CP -->|"HTTP Admin API\n(latency, bandwidth, drop)"| TP["Toxiproxy Container"]

    subgraph SUT ["System Under Test (Docker Compose Network)"]
        API["sut-api\nExpress + Mongoose + ioredis"]
        REDIS["sut-redis\nRedis 7"]
        TP -->|"Proxied TCP"| MONGO["sut-mongo\nMongoDB 7 + Volume"]
        API -->|"Cache"| REDIS
        API -->|"Primary DB via Toxiproxy"| TP
    end
```

### Key Architectural Decisions
1. **Separation of Control Plane & System Under Test (SUT):**  
   The `control-plane` and `web` UI run outside the SUT's failure blast radius (or in separate non-target services), ensuring that killing `sut-api`, `sut-redis`, or `sut-mongo` never kills the test runner or dashboard.
2. **Toxiproxy for Cross-Platform Network Chaos:**  
   Linux `tc` (`iproute2`) inside Docker Desktop on Windows often requires `NET_ADMIN` privilege workarounds and brittle interface matching. **Toxiproxy** runs as a lightweight container (`ghcr.io/shopify/toxiproxy`) controlled cleanly via HTTP from TypeScript—reliable on Windows, macOS, and Linux.
3. **1-Second Batched Telemetry & Ring Buffer:**  
   Instead of writing every load-test HTTP request or raw Docker stats frame to MongoDB (which causes write bottlenecks), the load generator aggregates metrics into **1-second time-series buckets** (`rps`, `okCount`, `errCount`, `p50Ms`, `p95Ms`, `p99Ms`) and streams them over Socket.IO at 1 Hz, persisting a single compact `TestRun` document at completion.
4. **Auto-Cleanup & Idempotent Fault Guards:**  
   Every scenario runs inside a `try / finally` lifecycle hook that unpauses paused containers, removes active Toxiproxy toxics, and verifies SUT health before returning, preventing a failed or aborted test from leaving the environment broken.
5. **Single-Run Concurrency Lock:**  
   Only one chaos test run executes at a time against the SUT, enforced via an in-process run lock (`409 Conflict` if a second run is triggered concurrently).

---

## 4. Monorepo Structure

```text
docker-testing/
├── package.json                      # npm workspaces + root scripts (dev, test, lint, typecheck)
├── tsconfig.base.json                # Strict TS config shared across workspaces
├── docker-compose.sut.yml            # Target microservice stack (sut-api, sut-mongo, sut-redis, toxiproxy)
├── .env.example
├── packages/
│   └── shared/                       # Shared Zod schemas, TS types, SLA defaults, Socket.IO event contracts
│       ├── src/
│       │   ├── schemas/              # scenario.schema.ts, testRun.schema.ts, containerStats.schema.ts
│       │   ├── constants/            # faultTypes.ts, defaultSlas.ts, errorCodes.ts
│       │   └── index.ts
│       └── package.json
├── apps/
│   ├── target-api/                   # Realistic Express + Mongo + Redis SUT microservice
│   │   ├── Dockerfile                # Multi-stage node:22-bookworm-slim production build
│   │   ├── src/
│   │   │   ├── config/               # Zod-validated env, Mongo & Redis clients with timeouts/fallback
│   │   │   ├── routes/               # /health, /ready, /api/items, /debug/* (chaos-hook guarded)
│   │   │   ├── middleware/           # errorHandler, requestTracker (tracks in-flight requests for SIGTERM)
│   │   │   └── server.ts             # Graceful shutdown handler
│   │   └── package.json
│   ├── control-plane/                # Orchestrator API + dockerode engine + load runner + Vitest suite
│   │   ├── src/
│   │   │   ├── config/               # Env schema, Pino logger, Mongoose connection
│   │   │   ├── docker/               # DockerService (inspect, stats stream, events, kill/pause/restart)
│   │   │   ├── chaos/                # FaultInjector interface + ContainerFault, NetworkFault, ResourceFault
│   │   │   ├── load/                 # Typed async load generator + 1s bucket aggregator
│   │   │   ├── runner/               # ScenarioRunner (baseline -> inject -> observe -> recover -> assert)
│   │   │   ├── scenarios/            # 6 declarative reliability test scenarios
│   │   │   ├── models/               # TestRun Mongoose model (metrics timeline, events, SLA results)
│   │   │   ├── routes/               # /api/containers, /api/scenarios, /api/runs, /api/reports
│   │   │   ├── sockets/              # Socket.IO room & throttled telemetry broadcaster
│   │   │   └── server.ts
│   │   ├── tests/
│   │   │   ├── unit/                 # Pure unit tests (SLA evaluator, bucket aggregator, Zod schemas)
│   │   │   └── reliability/          # Vitest end-to-end Docker reliability suite
│   │   └── package.json
│   └── web/                          # Next.js App Router SRE Observability & Chaos Console
│       ├── src/
│       │   ├── app/                  # Dashboard (/), Chaos Lab (/scenarios), Run Detail (/runs/[id])
│       │   ├── components/
│       │   │   ├── ui/               # Reusable primitives (Card, Badge, Button, Skeleton, Modal, Table)
│       │   │   ├── topology/         # Live SUT container health & resource cards
│       │   │   ├── telemetry/        # Synchronized RPS/Latency/Error/CPU/RAM charts with fault markers
│       │   │   └── runs/             # Run history table, SLA breakdown, Markdown/JSON report exporter
│       │   ├── hooks/                # useSocketTelemetry, useContainers, useTestRuns (TanStack Query)
│       │   └── lib/                  # Typed API client, formatters, status color tokens
│       └── package.json
└── docs/                             # University report diagrams, viva demo script, benchmark results
```

---

## 5. Engineering & Code Quality Standards

- **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, zero `any` in application code; all external inputs (HTTP bodies, env vars, Docker API payloads, Socket events) validated with **Zod**.
- **Consistent Backend Patterns:** Centralized `AppError` class, uniform `ApiResponse<T>` envelope, `pino` structured JSON logging, and `helmet` + CORS + rate-limiting.
- **No Duplicated Logic:** Parameterized `ScenarioDefinition` data objects drive both the UI Chaos Lab and the automated Vitest reliability suite—one single source of truth for scenarios and SLAs.
- **Resource & Memory Optimization:**
  - Use Docker event streams (`docker.getEvents`) rather than aggressive polling where possible; cap container stats polling to 1s intervals and unsubscribe streams when no clients or runs are active.
  - Bound in-memory time-series buffers (`MAX_POINTS = 600`) so long-running sessions never leak memory in either the backend or React state.
  - Use `React.memo` and decoupled state slices for live 1 Hz charts so high-frequency telemetry ticks do not re-render static sidebar/table components.

---

## 6. UI / UX Design Principles

Designed as a crisp **SRE Observability Console** (inspired by Grafana, Datadog, and Vercel Observability):
- **Visual Hierarchy:**
  1. **Top Status Bar:** Docker Engine connection status, SUT overall health (`Healthy` / `Degraded` / `Fault Active`), and active run banner with emergency **"Abort & Recover"** button.
  2. **Live Container Topology Strip:** 4 compact cards (`sut-api`, `sut-mongo`, `sut-redis`, `toxiproxy`) with live status badge, CPU %, Memory MB / Limit, Restart Count, and `OOMKilled` indicator using `tabular-nums`.
  3. **Synchronized Telemetry Charts:** Dual charts (**Throughput & Error Rate** + **p95 Latency & Container Memory %**) with vertical dashed annotations marking `FAULT_INJECTED`, `CRASH_DETECTED`, and `RECOVERED`.
  4. **Chaos Lab & Scenario Runner:** Clear hypothesis-driven cards showing *What breaks*, *Expected behavior*, *SLA target*, and one-click execution.
  5. **Run Report & Export:** Detailed post-run breakdown with Pass/Fail SLA scorecard, exact recovery timeline, and one-click **Export Markdown / JSON Report** for university documentation.
- **Accessibility & Polish:** High-contrast dark-first engineering palette (with light mode toggle), semantic status icons (never relying on color alone), loading skeletons, actionable empty/error states (e.g., clear instructions if Docker Desktop is stopped), and keyboard-accessible dialogs.
