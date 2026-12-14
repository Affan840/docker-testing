# ContainerGuard — Docker Container Reliability Testing Platform

Automated chaos engineering, fault injection, and SLA reliability verification for containerized microservices, built with a full-stack TypeScript monorepo.

## Architecture

- **`packages/shared`** (`@containerguard/shared`): Zod schemas, SLA threshold definitions, 6 reliability scenario definitions, and Socket.IO event contracts.
- **`apps/target-api`** (`@containerguard/target-api`): Express + MongoDB + Redis microservice under test (`sut-api`), featuring `/health` & `/ready` probes, `SIGTERM` in-flight request draining, Redis-to-MongoDB graceful fallback, and guarded `/debug/*` chaos hooks.
- **`apps/control-plane`** (`@containerguard/control-plane`): Express + `dockerode` + Toxiproxy + Socket.IO + Mongoose orchestrator with 1-second bucketed load telemetry, SLA verification, and Vitest reliability test suite.
- **`apps/web`** (`@containerguard/web`): Next.js 15 + Tailwind CSS + TanStack Query SRE observability console with live container topology, interactive dual-series SVG telemetry charts, Chaos Lab, and Markdown/JSON report export.
- **`docker-compose.sut.yml`**: Spins up `sut-mongo`, `sut-redis`, `toxiproxy`, `sut-api`, and isolated `cg-mongo`.

## Prerequisites

- **Node.js 22+** (tested on `v24.18.0`) & **npm 10+**
- **Docker Desktop** (or Docker Engine + Docker Compose v2) running locally

## Quickstart

1. **Install dependencies and build shared contracts:**
   ```bash
   npm install
   npm run build
   ```

2. **Configure environment (optional — sensible defaults exist):**
   ```bash
   cp .env.example .env
   ```

3. **Start the System Under Test (SUT) containers:**
   ```bash
   npm run sut:up
   ```

4. **Launch the Control Plane + Next.js SRE Dashboard:**
   ```bash
   npm run dev
   ```
   - SRE Console: `http://localhost:3000`
   - Control Plane API: `http://localhost:4100/api/health`
   - SUT API: `http://localhost:4200/ready`

5. **Run Automated Tests:**
   ```bash
   # Unit tests (no Docker required)
   npm run test:unit

   # Live Docker reliability test suite (requires Docker + `npm run sut:up`)
   npm run test:reliability
   ```

## Included Reliability Scenarios

| Scenario ID | Target | Fault Vector | Primary Verification |
| --- | --- | --- | --- |
| `crash-recovery-sigkill` | `sut-api` | `SIGKILL` | Auto-restart & `MTTR <= 12s` |
| `graceful-shutdown-sigterm` | `sut-api` | `SIGTERM` | `0` dropped in-flight requests |
| `oom-memory-isolation` | `sut-api` | Deterministic OOM | `OOMKilled=true`, `ExitCode=137`, sibling isolation |
| `cache-dependency-outage` | `sut-redis` | Container Pause | `>= 99%` availability via MongoDB fallback |
| `db-network-latency` | `sut-mongo` | Toxiproxy `1500ms` latency | Timeout resilience without deadlock |
| `db-crash-data-durability` | `sut-mongo` | `SIGKILL` + Volume | `100%` committed sentinel record durability |

## Troubleshooting (Windows Docker Desktop)

- **Docker Engine offline in UI:** Ensure Docker Desktop is started and the Linux container engine is running (`docker version`).
- **Port conflicts:** Default ports used are `3000` (Web), `4100` (Control Plane), `4200` (SUT API), `6379` (Redis), `8474`/`27018` (Toxiproxy), `27019` (Control Plane Mongo), `27027` (SUT Mongo).
- **Resetting the SUT environment cleanly:** Run `npm run sut:down` followed by `npm run sut:up`.
