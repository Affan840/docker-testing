# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

University students, software engineers, and QA evaluators learning and verifying Docker container reliability (restart policies, resource limits, and failure recovery).

## Product Purpose

ContainerGuard is an automated Docker reliability and chaos testing console. It runs a multi-container System Under Test (`sut-api`, `sut-mongo`, `sut-redis`, `toxiproxy`), injects controlled faults under load, measures MTTR, availability, p95 latency, OOM isolation, and data durability, and generates verifiable SLA reports.

## Positioning

Combines live Docker Engine telemetry (`dockerode`), deterministic fault injection, and automated Vitest SLA verification in one unified observability workspace.

## Operating Context

Used locally on desktop/laptop browsers (`http://localhost:3000`) alongside Docker Desktop in bright-room daytime study/demo environments.

## Capabilities and Constraints

- Live Console (`/`): Real-time SUT container inspection, CPU/memory telemetry, live traffic/latency charts, fault timeline, and one-click container recovery.
- Chaos Lab (`/scenarios`): 6 reliability scenarios with category filtering, configurable RPS override, and single-flight execution lock with Abort & Recover control.
- Run History (`/runs`, `/runs/[id]`): Sortable/filterable run history table, SLA verification scorecard, replayable telemetry charts, and Markdown/JSON report export.
- Library Stack: shadcn/ui (Radix UI primitives), Recharts, TanStack Table, Sonner, Tailwind CSS v4, Lucide icons, TanStack Query, Socket.IO.

## Brand Commitments

Crisp Daylight Engineering visual system (Vercel / Linear style): clean white/slate surfaces, sharp 1px borders, deep charcoal ink, restrained semantic colors, zero generic dark-neon glow.

## Product Principles

1. Clarity under load: status, MTTR, and SLA pass/fail must be scannable in under 2 seconds.
2. Earned familiarity: standard shadcn/ui + Radix primitives, sortable TanStack tables, and interactive Recharts plots.
3. Safe chaos controls: destructive fault runs clearly communicate blast radius, active phase, and instant abort/recover paths.
