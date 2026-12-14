import { AppError } from '../utils/appError.js';

export interface ToxiproxyToxicPayload {
  name: string;
  type: 'latency' | 'timeout' | 'bandwidth';
  stream?: 'upstream' | 'downstream';
  toxicity?: number;
  attributes: Record<string, number>;
}

export class ToxiproxyClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async addLatencyToxic(
    proxyName: string,
    latencyMs: number,
    jitterMs = 0,
    toxicName = 'cg_latency',
  ): Promise<void> {
    await this.addToxic(proxyName, {
      name: toxicName,
      type: 'latency',
      stream: 'downstream',
      toxicity: 1.0,
      attributes: {
        latency: latencyMs,
        jitter: jitterMs,
      },
    });
  }

  async addTimeoutToxic(
    proxyName: string,
    timeoutMs = 0,
    toxicName = 'cg_timeout',
  ): Promise<void> {
    await this.addToxic(proxyName, {
      name: toxicName,
      type: 'timeout',
      stream: 'downstream',
      toxicity: 1.0,
      attributes: {
        timeout: timeoutMs,
      },
    });
  }

  async removeToxic(proxyName: string, toxicName: string): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/proxies/${encodeURIComponent(proxyName)}/toxics/${encodeURIComponent(toxicName)}`,
      { method: 'DELETE' },
    );
    if (!res.ok && res.status !== 404) {
      throw new AppError(
        502,
        'FAULT_INJECTION_FAILED',
        `Failed to remove toxic ${toxicName}: HTTP ${res.status}`,
      );
    }
  }

  async resetAll(): Promise<void> {
    try {
      const res = await fetch(`${this.baseUrl}/reset`, { method: 'POST' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch {
      // Best-effort reset when toxiproxy container is not up yet.
    }
  }

  private async addToxic(proxyName: string, payload: ToxiproxyToxicPayload): Promise<void> {
    await this.removeToxic(proxyName, payload.name).catch(() => undefined);

    const res = await fetch(
      `${this.baseUrl}/proxies/${encodeURIComponent(proxyName)}/toxics`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new AppError(
        502,
        'FAULT_INJECTION_FAILED',
        `Toxiproxy error (${res.status}): ${text}`,
      );
    }
  }
}
