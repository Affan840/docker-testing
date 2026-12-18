# ContainerGuard — Docker Container Reliability Testing Platform

Automated chaos engineering, fault injection, and SLA reliability verification for containerized microservices. Run an application inside Docker, simulate real-world failures (`SIGKILL`, `SIGTERM`, OOM memory exhaustion, Redis cache outages, Toxiproxy network latency, and database crashes), and evaluate restart behavior, resource limits, and recovery time (**MTTR**) from a real-time observability console or CI test suite.

![ContainerGuard SLA Scorecard & Recovery Telemetry](./docs/images/containerguard-run-detail.png)

---

## Visual Showcase

| Cluster Overview (Live 1 Hz Topology) | Chaos Lab (6 Reliability Scenarios) |
| :---: | :---: |
| ![Cluster Overview](./docs/images/containerguard-overview.png) | ![Chaos Lab](./docs/images/containerguard-scenarios.png) |

---

## Architecture

ContainerGuard separates the **Control Plane** (the test engine and UI) from the **System Under Test (SUT)** across isolated Docker bridge networks (`sut-net` vs. `cg-net`), ensuring container crashes never interrupt telemetry collection or test history storage.

```mermaid
flowchart LR
    UI["apps/web\nNext.js 15 SRE Console (:3000)"] <-->|"REST + Socket.IO (1 Hz)"| CP["apps/control-plane\nExpress + dockerode + Load Runner (:4100)"]
    CP -->|"Persist Runs & SLAs"| CGDB[("cg-mongo\nIsolated History DB (:27019)")]
    CP -->|"Inspect / Pause / Exec / Events"| SUT
    CP -->|"HTTP Admin API (:8474)"| TP

    subgraph SUT ["System Under Test (sut-net)"]
        API["sut-api\nExpress + Mongoose + ioredis (:4200)"]
        REDIS["sut-redis\nRedis 7 Cache (:6379)"]
        TP["toxiproxy\nNetwork Fault Proxy (:27018)"]
        MONGO["sut-mongo\nMongoDB 7 + Volume (:27027)"]
        API -->|"Cache (300ms timeout)"| REDIS
        API -->|"Primary DB via Proxy"| TP
        TP -->|"Proxied TCP"| MONGO
    end
```

### Monorepo Packages

| Workspace | Stack | Purpose |
| --- | --- | --- |
| [`packages/shared`](./packages/shared) | TypeScript, Zod | Shared schemas, SLA thresholds, 6 scenario definitions, and Socket.IO event contracts |
| [`apps/target-api`](./apps/target-api) | Express, Mongoose, `ioredis`, Pino | Containerized SUT API (`sut-api`) with `/health`, `/ready`, `SIGTERM` drain, Redis-to-MongoDB fallback, and guarded `/debug/*` chaos hooks |
| [`apps/control-plane`](./apps/control-plane) | Express, `dockerode`, Socket.IO, Vitest | Docker daemon controller, Toxiproxy client, async load generator, 1-second telemetry aggregator, SLA grader, and reliability test suite |
| [`apps/web`](./apps/web) | Next.js 15, shadcn/ui, Radix UI, Recharts, TanStack Table, Sonner | Real-time cluster topology, synchronized 1 Hz telemetry curves, Chaos Lab runner, sortable run history, and Markdown/JSON report export |

### Container Roles (`docker-compose.sut.yml`)

- **`sut-api`** (`256 MB` RAM / `0.5` CPU, `init: true`, `restart: unless-stopped`): Sample REST microservice under test.
- **`sut-mongo`** (`512 MB` RAM, persistent volume `sut_mongo_data`): Primary database for verifying data durability across crashes.
- **`sut-redis`** (`128 MB` RAM): Fast read cache; tests prove `sut-api` degrades gracefully to MongoDB when Redis pauses.
- **`toxiproxy`** (`128 MB` RAM): Sits between `sut-api` and `sut-mongo` to inject cross-platform network latency or packet drops without OS kernel hacks.
- **`cg-mongo`** (`384 MB` RAM, isolated `cg-net`): Stores Control Plane test runs and SLA reports independently of the SUT.

---

## Prerequisites

- **Node.js 22+** and **npm 10+** (verified on Node `v24.18.0` / npm `11.16.0`)
- **Docker Desktop** (Windows with WSL 2 enabled) or Docker Engine + Docker Compose v2
- Available host ports: `3000`, `4100`, `4200`, `6379`, `8474`, `27018`, `27019`, `27027`

---

## Step-by-Step Setup & Running Guide

### 1. Install Dependencies & Build Workspaces
```bash
npm install
npm run build
```

### 2. Configure Environment (Optional)
Sensible defaults are built in. If you want an explicit `.env` file:
```bash
cp .env.example .env
```
*(Ensure `CONTROL_PLANE_MONGO_URI=mongodb://localhost:27019/containerguard` so the Control Plane connects to `cg-mongo`.)*

### 3. Start the Docker System Under Test
Ensure Docker Desktop is running, then build and launch all 5 containers:
```bash
npm run sut:up
```
Confirm all containers report `healthy`:
```bash
docker compose -f docker-compose.sut.yml ps
```

### 4. Start the Control Plane & SRE Console
```bash
npm run dev
```
- **Dashboard UI:** `http://localhost:3000`
- **Control Plane Health:** `http://localhost:4100/api/health`
- **Target SUT Readiness:** `http://localhost:4200/ready`

---

## Testing Guidelines

### 1. Static Checks & Unit Tests (No Docker Required)
Runs TypeScript builds (`tsc` + `next build`), strict `tsc --noEmit`, ESLint across all 4 workspaces, and 16 unit tests:
```bash
npm run verify
```

### 2. Automated Docker Reliability Suite (CLI / CI)
With `npm run sut:up` active (and no competing run active in the UI), run all 6 chaos scenarios sequentially:
```bash
npm run test:reliability
```
Results are automatically exported to `reports/latest-reliability-report.md` and `reports/latest-reliability-report.json`.

### 3. Interactive Testing & QA via the Web UI
1. **Cluster Overview (`/`):** Verify all 4 `sut-*` containers show `healthy`, live CPU %, and memory usage. Test the per-container **Recover** button.
2. **Chaos Lab (`/scenarios`):** Filter by category, click **Run Experiment**, optionally adjust target RPS, and watch live throughput, errors, and p95 latency stream on `/` with `Fault` and `Recovered` markers.
3. **Abort & Recovery Safety:** Click **Abort & Recover** in the top bar mid-run to confirm immediate cleanup of paused containers and Toxiproxy rules.
4. **Run History (`/runs` & `/runs/[id]`):** Sort/filter past runs, inspect SLA assertions, and download **Export Markdown** or **Export JSON** reports.

---

## Included Reliability Scenarios & Verified Benchmarks

Measured locally on Windows Docker Desktop (`Docker 29.10.2` / `Docker Compose v5.8.1`):

| Scenario ID | Target | Fault Vector | SLA Budget | Measured MTTR | Availability | Result |
| --- | --- | --- | --- | --- | --- | --- |
| `crash-recovery-sigkill` | `sut-api` | `SIGKILL` (`Exit 137`) | `MTTR <= 12s`, `Avail >= 50%` | `8.11s` | `94.55%` | **PASS** |
| `graceful-shutdown-sigterm` | `sut-api` | `SIGTERM` (`0` dropped in-flight) | `MTTR <= 16s`, `0` dropped | `11.90s` | `80.13%` | **PASS** |
| `oom-memory-isolation` | `sut-api` | Deterministic OOM (`256 MB` cap) | `MTTR <= 15s`, `OOMKilled=true` | `11.47s` | `86.30%` | **PASS** |
| `cache-dependency-outage` | `sut-redis` | Container Pause (`10s`) | `MTTR <= 22s`, `Avail >= 99%` | `17.18s` | `100.0%` | **PASS** |
| `db-network-latency` | `sut-mongo` | Toxiproxy `1500ms ± 300ms` (`10s`) | `MTTR <= 15s`, `Avail >= 80%` | `13.18s` | `100.0%` | **PASS** |
| `db-crash-data-durability` | `sut-mongo` | `SIGKILL` + Volume check | `MTTR <= 20s`, `100%` durability | `10.14s` | `100.0%` | **PASS** |

---

## Additional Documentation & Teardown

- [PROJECT_PLAN.md](./PROJECT_PLAN.md) — Architecture, fault taxonomy, SLA model, and design principles
- [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — Sequential 7-phase build plan and Definition of Done gates
- [docs/DEMO_AND_REPORT_GUIDE.md](./docs/DEMO_AND_REPORT_GUIDE.md) — Live demo walkthrough & viva talking points

To stop and remove all SUT containers and volumes cleanly:
```bash
npm run sut:down
```
