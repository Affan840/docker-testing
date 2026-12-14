import type { NextFunction, Request, Response } from 'express';

/**
 * Tracks active HTTP requests so graceful SIGTERM shutdown waits for
 * in-flight requests to drain before closing database connections.
 */
export class InFlightTracker {
  private activeCount = 0;
  private shuttingDown = false;
  private drainWaiters: Array<() => void> = [];

  getActiveCount(): number {
    return this.activeCount;
  }

  isShuttingDown(): boolean {
    return this.shuttingDown;
  }

  markShuttingDown(): void {
    this.shuttingDown = true;
  }

  middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (this.shuttingDown) {
      res.setHeader('Connection', 'close');
      res.status(503).json({
        success: false,
        error: { message: 'Server is shutting down' },
      });
      return;
    }

    this.activeCount += 1;
    let decremented = false;
    const done = (): void => {
      if (decremented) return;
      decremented = true;
      this.activeCount = Math.max(0, this.activeCount - 1);
      if (this.activeCount === 0 && this.drainWaiters.length > 0) {
        const waiters = this.drainWaiters.splice(0, this.drainWaiters.length);
        for (const resolve of waiters) resolve();
      }
    };

    res.on('finish', done);
    res.on('close', done);
    next();
  };

  async waitForDrain(timeoutMs: number): Promise<boolean> {
    if (this.activeCount === 0) return true;
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        resolve(this.activeCount === 0);
      }, timeoutMs);

      this.drainWaiters.push(() => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }
}
