# University Project Demo & Report Guide

## 1. Live Presentation Walkthrough (5–7 Minutes)

1. **Show the Architecture (`PROJECT_PLAN.md` & `docker-compose.sut.yml`):**
   - Explain why the Control Plane is isolated from the System Under Test (`sut-net` vs `cg-net`) so killing `sut-api` or `sut-mongo` never interrupts telemetry collection.
2. **Inspect Live Topology (`http://localhost:3000`):**
   - Point out `sut-api` (256 MB memory limit, 0.5 CPU cap), `sut-mongo` (named volume + healthcheck), `sut-redis`, and `toxiproxy`.
3. **Run an Interactive Chaos Experiment (`http://localhost:3000/scenarios`):**
   - Recommended live demo pick #1: **Cache Outage Graceful Degradation** (`sut-redis` paused -> throughput continues at ~100% availability via MongoDB fallback).
   - Recommended live demo pick #2: **OOM Killer & Memory Isolation** (`sut-api` breaches 256 MB -> `OOMKilled=true`, `ExitCode=137`, Docker restarts it automatically, and `MTTR` marker appears on the live chart).
4. **Inspect the Report (`http://localhost:3000/runs`):**
   - Open the completed run detail page, show the **SLA Verification Scorecard**, and click **Export Markdown** to demonstrate automated reporting.
5. **Run CI/CLI Verification (`npm run test:reliability`):**
   - Show that all 6 reliability hypotheses also run as deterministic **Vitest** assertions and output `reports/latest-reliability-report.md` and `reports/latest-reliability-report.json`.

## 2. Key Talking Points for Viva Questions

- **Why Toxiproxy instead of `tc netem`?** Works identically across Windows Docker Desktop, macOS, and Linux without requiring privileged `NET_ADMIN` containers or host kernel modules.
- **Why 1-second telemetry buckets?** Prevents per-request database write amplification and keeps React chart updates bounded (`MAX_LIVE_POINTS = 600`) at 1 Hz.
- **How is test flakiness avoided?** Pre-flight readiness checks, single-flight run locking (`409 Conflict`), and guaranteed `finally` cleanup (`unpause` + Toxiproxy `/reset`).
