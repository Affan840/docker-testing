import type { RequestSample } from './telemetryAggregator.js';

export interface LoadGeneratorOptions {
  targetUrl: string;
  targetRps: number;
  concurrency: number;
  requestTimeoutMs?: number;
  onSample: (sample: RequestSample) => void;
}

/**
 * Generates steady paced HTTP load against the System Under Test without blocking
 * the Node.js event loop, recording each request's status group and latency.
 */
export class LoadGenerator {
  private running = false;
  private timer: NodeJS.Timeout | null = null;
  private inFlight = 0;

  start(options: LoadGeneratorOptions): void {
    if (this.running) return;
    this.running = true;

    const timeoutMs = options.requestTimeoutMs ?? 3_500;
    const intervalMs = Math.max(20, Math.floor(1000 / Math.max(1, options.targetRps)));

    this.timer = setInterval(() => {
      if (!this.running || this.inFlight >= options.concurrency) {
        return;
      }
      void this.fireOne(options.targetUrl, timeoutMs, options.onSample);
    }, intervalMs);
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async fireOne(
    url: string,
    timeoutMs: number,
    onSample: (sample: RequestSample) => void,
  ): Promise<void> {
    this.inFlight += 1;
    const start = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'x-cg-load': '1' },
      });
      // Drain body cleanly to reuse keep-alive sockets.
      await res.arrayBuffer().catch(() => undefined);
      const latencyMs = Number((performance.now() - start).toFixed(2));
      onSample({
        statusGroup: res.ok ? '2xx' : '5xx',
        latencyMs,
      });
    } catch {
      const latencyMs = Number((performance.now() - start).toFixed(2));
      onSample({
        statusGroup: 'network_error',
        latencyMs,
      });
    } finally {
      clearTimeout(timeout);
      this.inFlight = Math.max(0, this.inFlight - 1);
    }
  }
}
