// The launch dialog queue (seq 693): five surfaces auto-show on launch —
// backup recovery, the crash-report offer, feedback consent, Welcome /
// the startup guide, What's New — plus the native update prompt. Each
// used to present independently (What's New on mount, consent and crash
// report async, Welcome at 500 ms, recovery at ~1 s), so a first launch
// after an update stacked them as top-layer sheets in arrival order.
//
// The queue sequences presentation only: one at a time, in priority
// order. Each dialog keeps its own show-conditions (and consent keeps
// its no-dismiss semantics — the queue never closes a dialog, it only
// decides when an auto-show may present). On-demand opens (Help ▸
// What's New, File ▸ Welcome…) bypass the queue: the user asked.
//
// A surface declares "pending" before its async check settles, so a
// lower-priority dialog that is ready first still waits its turn. A
// pending declaration that never settles (hung IPC, a stalled error-log
// flush) stops blocking after a timeout instead of wedging launch; the
// surface still gets its turn if it becomes ready later, behind
// whatever is open — a ready dialog never preempts the open one.
//
// Granting is deferred a microtask: mount effects run child-first, so
// What's New can be ready before the parent hook declares Welcome, the
// guide, and recovery pending. Deferring lets same-commit declarations
// land, so presentation orders by priority, not mount order.
//
// One queue per window (module singleton): cross-window dedupe stays
// with each dialog's existing re-check, as before.

export type LaunchDialogId =
  "backup-recovery" | "crash-report" | "feedback-consent" | "welcome" | "startup-guide" | "whats-new" | "update";

/** Presentation order: recovery first, the update prompt last. */
export const LAUNCH_DIALOG_PRIORITY: readonly LaunchDialogId[] = [
  "backup-recovery",
  "crash-report",
  "feedback-consent",
  "welcome",
  "startup-guide",
  "whats-new",
  "update",
];

const RANK = new Map(LAUNCH_DIALOG_PRIORITY.map((id, i) => [id, i]));

/** How long a pending declaration blocks lower-priority dialogs before
 *  it is treated as never settling. Generous: the slowest legitimate
 *  check is the crash dialog awaiting the startup error flush. */
export const LAUNCH_PENDING_TIMEOUT_MS = 15_000;

export interface LaunchDialogQueueOptions {
  /** Defers grant evaluation; a microtask in production, synchronous in tests. */
  schedule?: (fn: () => void) => void;
  now?: () => number;
  pendingTimeoutMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

interface Entry {
  state: "pending" | "ready";
  pendingSince: number;
}

export class LaunchDialogQueue {
  private entries = new Map<LaunchDialogId, Entry>();
  private active: LaunchDialogId | null = null;
  private listeners = new Set<() => void>();
  private waiters = new Map<LaunchDialogId, ((release: () => void) => void)[]>();
  private scheduled = false;
  private expiryTimer: unknown = null;
  private readonly schedule: (fn: () => void) => void;
  private readonly now: () => number;
  private readonly pendingTimeoutMs: number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (timer: unknown) => void;

  constructor(options: LaunchDialogQueueOptions = {}) {
    this.schedule = options.schedule ?? ((fn) => queueMicrotask(fn));
    this.now = options.now ?? (() => Date.now());
    this.pendingTimeoutMs = options.pendingTimeoutMs ?? LAUNCH_PENDING_TIMEOUT_MS;
    this.setTimer =
      options.setTimer ??
      ((fn, ms) => {
        const timer = setTimeout(fn, ms);
        // Never keep a process alive for a launch-dialog expiry.
        (timer as { unref?: () => void }).unref?.();
        return timer;
      });
    this.clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  }

  /** "I may auto-show; my check hasn't settled." Blocks lower-priority
   *  presentation until ready/withdrawn or the pending timeout. */
  declare(id: LaunchDialogId): void {
    if (this.active === id || this.entries.has(id)) return;
    this.entries.set(id, { state: "pending", pendingSince: this.now() });
    this.requestEvaluate();
  }

  /** "My show-conditions are met; present me when my turn comes." */
  ready(id: LaunchDialogId): void {
    if (this.active === id) return;
    const existing = this.entries.get(id);
    this.entries.set(id, { state: "ready", pendingSince: existing?.pendingSince ?? this.now() });
    this.requestEvaluate();
  }

  /** "I decided not to show" — or the dialog closed. Withdrawing the
   *  active dialog releases the queue to the next in line. */
  withdraw(id: LaunchDialogId): void {
    if (this.active === id) {
      this.active = null;
      this.notify();
      this.requestEvaluate();
      return;
    }
    if (this.entries.delete(id)) this.requestEvaluate();
  }

  /** The active dialog closed; present the next in line. */
  release(id: LaunchDialogId): void {
    if (this.active !== id) return;
    this.active = null;
    this.notify();
    this.requestEvaluate();
  }

  activeId(): LaunchDialogId | null {
    return this.active;
  }

  isGranted(id: LaunchDialogId): boolean {
    return this.active === id;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** For non-React surfaces (the native update prompt): resolves with a
   *  release function when this dialog's turn comes. */
  whenGranted(id: LaunchDialogId): Promise<() => void> {
    if (this.active === id) return Promise.resolve(() => this.release(id));
    return new Promise((resolve) => {
      const waiters = this.waiters.get(id) ?? [];
      waiters.push(resolve);
      this.waiters.set(id, waiters);
      this.ready(id);
    });
  }

  /** Grant the highest-priority ready dialog, unless a higher-priority
   *  surface is still deciding (and hasn't timed out). */
  evaluate(): void {
    this.scheduled = false;
    if (this.active !== null) return;
    let top: LaunchDialogId | null = null;
    for (const [id, entry] of this.entries) {
      if (entry.state !== "ready") continue;
      if (top === null || RANK.get(id)! < RANK.get(top)!) top = id;
    }
    if (top === null) {
      this.clearExpiry();
      return;
    }
    const now = this.now();
    let earliestExpiry: number | null = null;
    for (const [id, entry] of this.entries) {
      if (entry.state !== "pending" || RANK.get(id)! >= RANK.get(top)!) continue;
      const expiresAt = entry.pendingSince + this.pendingTimeoutMs;
      if (now < expiresAt && (earliestExpiry === null || expiresAt < earliestExpiry)) {
        earliestExpiry = expiresAt;
      }
    }
    if (earliestExpiry !== null) {
      // Re-evaluate when the blocking declaration goes stale, even if
      // nothing else in the queue moves meanwhile.
      this.clearExpiry();
      this.expiryTimer = this.setTimer(() => this.evaluate(), earliestExpiry - now);
      return;
    }
    this.clearExpiry();
    this.entries.delete(top);
    this.active = top;
    this.notify();
    const waiters = this.waiters.get(top);
    if (waiters) {
      this.waiters.delete(top);
      for (const resolve of waiters) resolve(() => this.release(top));
    }
  }

  private requestEvaluate(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    this.schedule(() => this.evaluate());
  }

  private clearExpiry(): void {
    if (this.expiryTimer !== null) {
      this.clearTimer(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/** The one queue for this window. */
export const launchDialogQueue = new LaunchDialogQueue();
