import { v4 as uuidv4 } from 'uuid';
import { auditStore as defaultAuditStore } from '../storage/auditStore.js';

export class AuditJobQueue {
  constructor({
    store = defaultAuditStore,
    concurrency = 2,
    defaultTimeoutMs = 120000,
    maxAttempts = 2
  } = {}) {
    this.store = store;
    this.concurrency = concurrency;
    this.defaultTimeoutMs = defaultTimeoutMs;
    this.maxAttempts = maxAttempts;
    this.queue = [];
    this.activeControllers = new Map();
    this.cancelRequestedIds = new Set();
    this.stopped = false;
  }

  async enqueue(runId, executor, { timeoutMs = this.defaultTimeoutMs } = {}) {
    const job = {
      id: uuidv4(),
      runId,
      status: 'queued',
      attempts: 0,
      maxAttempts: this.maxAttempts,
      cancelRequested: false,
      lockedAt: null,
      errorMessage: null
    };
    await this.store.saveJob(job);

    this.queue.push({ job, executor, timeoutMs });
    this._drain();
    return job;
  }

  async cancel(runId) {
    // Remove if still queued
    const queuedIdx = this.queue.findIndex((item) => item.job.runId === runId);
    if (queuedIdx !== -1) {
      const [removed] = this.queue.splice(queuedIdx, 1);
      removed.job.status = 'cancelled';
      removed.job.cancelRequested = true;
      await this.store.saveJob(removed.job);
      await this.store.updateRun(runId, (prev) => ({
        ...prev,
        status: 'cancelled',
        completedAt: new Date().toISOString()
      }));
      return true;
    }

    const controller = this.activeControllers.get(runId);
    if (controller) {
      this.cancelRequestedIds.add(runId);
      controller.abort(new Error('Audit cancelled by user.'));
      return true;
    }
    return false;
  }

  _drain() {
    if (this.stopped) return;
    while (this.activeControllers.size < this.concurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      void this._executeItem(next);
    }
  }

  async _executeItem({ job, executor, timeoutMs }) {
    const controller = new AbortController();
    this.activeControllers.set(job.runId, controller);

    const timer = setTimeout(() => {
      controller.abort(new Error(`Audit timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();

    try {
      while (job.attempts < job.maxAttempts) {
        if (controller.signal.aborted) break;
        job.attempts += 1;
        job.status = 'running';
        job.lockedAt = new Date().toISOString();
        job.errorMessage = null;
        await this.store.saveJob(job);

        try {
          if (controller.signal.aborted) {
            throw controller.signal.reason || new Error('Audit cancelled.');
          }
          await executor({ signal: controller.signal, attempt: job.attempts });
          job.status = controller.signal.aborted ? 'cancelled' : 'completed';
          await this.store.saveJob(job);
          return;
        } catch (err) {
          if (controller.signal.aborted) {
            const isCancelled = this.cancelRequestedIds.has(job.runId);
            job.cancelRequested = isCancelled;
            job.status = isCancelled ? 'cancelled' : 'failed';
            job.errorMessage = err.message;
            await this.store.saveJob(job);
            await this.store.updateRun(job.runId, (prev) => ({
              ...prev,
              status: job.status,
              error: { message: err.message, code: isCancelled ? 'CANCELLED' : 'TIMEOUT' },
              completedAt: new Date().toISOString()
            }));
            return;
          }

          job.errorMessage = err.message;
          const isRetryable = err.retryable !== false && job.attempts < job.maxAttempts;
          if (!isRetryable) {
            job.status = 'failed';
            await this.store.saveJob(job);
            await this.store.updateRun(job.runId, (prev) => ({
              ...prev,
              status: 'failed',
              error: { message: err.message, code: err.code || 'AUDIT_JOB_FAILED' },
              completedAt: new Date().toISOString()
            }));
            return;
          }

          // Transient retry delay
          await new Promise((r) => setTimeout(r, 150 * job.attempts));
        }
      }
    } finally {
      clearTimeout(timer);
      this.activeControllers.delete(job.runId);
      this.cancelRequestedIds.delete(job.runId);
      this._drain();
    }
  }

  stop() {
    this.stopped = true;
    for (const controller of this.activeControllers.values()) {
      controller.abort(new Error('Server shutting down.'));
    }
  }
}
