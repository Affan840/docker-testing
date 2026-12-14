import type { TestRun } from '@containerguard/shared';

/** Formats a completed TestRun as a structured Markdown report for documentation or submission. */
export function formatRunMarkdownReport(run: TestRun): string {
  const lines: string[] = [
    `# ContainerGuard Reliability Report — ${run.scenarioTitle}`,
    '',
    `- **Run ID:** \`${run.id}\``,
    `- **Scenario ID:** \`${run.scenarioId}\``,
    `- **Target Service:** \`${run.targetService}\``,
    `- **Fault Type:** \`${run.faultType}\``,
    `- **Status:** **${run.status}**`,
    `- **Started:** ${run.startedAt}`,
    `- **Finished:** ${run.finishedAt ?? 'N/A'}`,
    `- **Duration:** ${(run.durationMs / 1000).toFixed(2)}s`,
    '',
    '## Key Reliability Metrics',
    '',
    '| Metric | Measured Value |',
    '| --- | --- |',
    `| Total Requests | ${run.metrics.totalRequests} |`,
    `| Availability | ${run.metrics.availabilityPct}% |`,
    `| Recovery Time (MTTR) | ${run.metrics.mttrMs !== null ? `${run.metrics.mttrMs} ms` : 'N/A'} |`,
    `| Baseline p95 Latency | ${run.metrics.baselineP95Ms} ms |`,
    `| Overall p95 Latency | ${run.metrics.overallP95Ms} ms |`,
    `| Peak p95 Latency | ${run.metrics.peakP95Ms} ms |`,
    `| Container Restarts | ${run.metrics.restartDelta} |`,
    `| OOMKilled Observed | ${run.metrics.oomKilledObserved} |`,
    `| Exit Code Observed | ${run.metrics.exitCodeObserved ?? 'N/A'} |`,
  ];

  if (run.metrics.dataDurabilityPct !== null) {
    lines.push(`| Data Durability | ${run.metrics.dataDurabilityPct}% |`);
  }
  if (run.metrics.droppedInFlightCount !== null) {
    lines.push(`| Dropped In-Flight Requests | ${run.metrics.droppedInFlightCount} |`);
  }

  lines.push('', '## SLA Verification Scorecard', '', '| Check | Expected | Actual | Result |', '| --- | --- | --- | --- |');
  for (const check of run.slaChecks) {
    lines.push(
      `| ${check.name} | ${check.expected} | ${check.actual} | ${check.passed ? 'PASS' : 'FAIL'} |`,
    );
  }

  lines.push('', '## Fault & Recovery Timeline', '', '| Offset | Event | Details |', '| --- | --- | --- |');
  for (const evt of run.events) {
    lines.push(`| +${evt.secondOffset.toFixed(1)}s | \`${evt.type}\` | ${evt.message} |`);
  }

  lines.push('');
  return lines.join('\n');
}
