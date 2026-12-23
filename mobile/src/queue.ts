/**
 * Offline-first action queue (pure core, storage/transport injected).
 *
 * Every livreur action that must survive a dead zone (status change,
 * delivered+cash, refused, attempt, handover) is enqueued with a
 * client-generated idempotency key, then synced in order when the
 * network returns. Rules that protect the cash:
 *  - dedupe by idempotency key: double-tap / double-scan enqueues once;
 *  - sync is sequential, one action at a time, oldest first;
 *  - server 409 (already done / changed by someone else) -> the action is
 *    marked "conflict", kept visible with the server message, and NEVER
 *    retried automatically — cash can never be posted twice from here;
 *  - network error / 5xx -> stop syncing, keep everything pending;
 *  - other 4xx -> "failed", kept visible, manual retry only.
 * The backend adds its own guarantees on top (atomic transitions,
 * Idempotency-Key replay, immutable ledger).
 */
import { ApiError } from './api';

export type ActionStatus = 'pending' | 'failed' | 'conflict';

export interface QueuedAction {
  key: string;               // idempotency key (also sent as header)
  kind: string;              // e.g. 'order-status', 'shipment-status', 'handover'
  label: string;             // FR label shown in the queue screen
  method: string;
  path: string;              // API path, e.g. /orders/<id>/status
  body: any;
  createdAt: number;
  status: ActionStatus;
  attempts: number;
  error?: string;
  serverState?: any;         // payload returned with a 409, when present
}

export interface QueueStore {
  load(): Promise<QueuedAction[]>;
  save(actions: QueuedAction[]): Promise<void>;
}

export type Sender = (action: QueuedAction) => Promise<any>;

export interface SyncReport {
  sent: number; conflicts: number; failed: number; remaining: number;
  stoppedOffline: boolean;
}

let counter = 0;
/** Unique-enough client key; deterministic keys are preferred for status
 *  actions (see statusKey) so a double scan dedupes even across restarts. */
export function newKey(prefix: string): string {
  counter += 1;
  return `mob:${prefix}:${Date.now().toString(36)}:${counter}:${Math.random().toString(36).slice(2, 10)}`;
}

export function statusKey(kind: string, id: string, status: string): string {
  return `mob:${kind}:${id}:${status}`;
}

export class ActionQueue {
  private actions: QueuedAction[] = [];
  private store: QueueStore;
  private listeners = new Set<(a: QueuedAction[]) => void>();
  private syncing = false;

  constructor(store: QueueStore) { this.store = store; }

  async init(): Promise<QueuedAction[]> {
    this.actions = await this.store.load().catch(() => []);
    this.emit();
    return this.actions;
  }

  list(): QueuedAction[] { return [...this.actions]; }
  pendingCount(): number { return this.actions.filter((a) => a.status === 'pending').length; }
  attentionCount(): number { return this.actions.filter((a) => a.status !== 'pending').length; }

  subscribe(fn: (a: QueuedAction[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    const snapshot = this.list();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private async persist() {
    await this.store.save(this.actions).catch(() => {});
    this.emit();
  }

  /** Enqueue; if the same key is already queued (any status) return it
   *  unchanged — this is the double-scan / double-tap guard. */
  async enqueue(input: Omit<QueuedAction, 'createdAt' | 'status' | 'attempts'>): Promise<{ action: QueuedAction; duplicate: boolean }> {
    const existing = this.actions.find((a) => a.key === input.key);
    if (existing) return { action: existing, duplicate: true };
    const action: QueuedAction = {
      ...input, createdAt: Date.now(), status: 'pending', attempts: 0,
    };
    this.actions.push(action);
    await this.persist();
    return { action, duplicate: false };
  }

  async remove(key: string) {
    this.actions = this.actions.filter((a) => a.key !== key);
    await this.persist();
  }

  /** Manual retry of a failed/conflict action (user decision only). */
  async requeue(key: string) {
    const a = this.actions.find((x) => x.key === key);
    if (a) { a.status = 'pending'; a.error = undefined; a.serverState = undefined; }
    await this.persist();
  }

  async sync(send: Sender): Promise<SyncReport> {
    const report: SyncReport = { sent: 0, conflicts: 0, failed: 0, remaining: 0, stoppedOffline: false };
    if (this.syncing) { report.remaining = this.pendingCount(); return report; }
    this.syncing = true;
    try {
      for (;;) {
        const next = this.actions.find((a) => a.status === 'pending');
        if (!next) break;
        next.attempts += 1;
        try {
          await send(next);
          this.actions = this.actions.filter((a) => a.key !== next.key);
          report.sent += 1;
          await this.persist();
        } catch (err: any) {
          const status = err instanceof ApiError ? err.status : 0;
          if (status === 0 || status >= 500) {
            // Offline or server trouble: keep pending, stop here so
            // later actions never overtake earlier ones.
            next.error = err.message;
            report.stoppedOffline = true;
            await this.persist();
            break;
          }
          if (status === 409) {
            next.status = 'conflict';
            next.error = err.message;
            next.serverState = err.data;
            report.conflicts += 1;
          } else {
            next.status = 'failed';
            next.error = err.message;
            report.failed += 1;
          }
          await this.persist();
        }
      }
    } finally {
      this.syncing = false;
    }
    report.remaining = this.pendingCount();
    return report;
  }
}
