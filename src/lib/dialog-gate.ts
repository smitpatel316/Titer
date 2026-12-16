// Serializing every native dialog behind render/export work (seq 750).
//
// The crash: presenting a native message dialog (tauri-plugin-dialog's
// blocking_show parks a tokio worker in MessageDialogResult::recv while
// the sheet presents on the main thread) at the same moment WebKit is
// committing layer-tree transactions from Plotly export churn crashed
// the app in RemoteLayerTreeDrawingAreaProxyMac::didCommitLayerTree —
// five times on Dec 15, each killing an E2E gate run mid figure-export.
//
// This gate is the single choke point: `runDialog` shows one native
// panel at a time, in FIFO order, and only while no render/export span
// is in flight. Renders mark themselves busy with `withRender` around
// the Plotly/canvas work only — never around a dialog wait — so a
// dialog requested mid-export is queued (and logged) instead of raced,
// and the export's own later prompts still show as soon as its render
// span ends. Every queue/show/dismiss transition logs a visible line:
// a crashed or refused dialog path must not be silent (seq 788 class).
//
// Cross-window (seq 750, round 13): the gate above is per-window — each
// project window is its own webview with its own JS context and its own
// DialogGate, so window B's dialog still presented over window A's
// export churn (the crash reproduced in 2.6.1). The process gate below
// closes that: every busy span and dialog slot also registers with a
// process-wide backend (in the app, the Rust DialogGateState in
// src-tauri/src/dialog_gate.rs — one per process, shared by all
// windows; SharedProcessGate is its in-memory twin for tests and the
// browser build). A dialog in any window now waits while ANY window's
// render span is in flight, and only one native dialog presents at a
// time across the whole process. Message dialogs go further: they
// present inside the Rust gate (dialog_message), so the busy check and
// the sheet presentation are atomic — no IPC gap between grant and
// show. Rust's own file pickers queue through the same state.

export type DialogLogLine = (line: string) => void;

const defaultLog: DialogLogLine = (line) => {
  console.info(`[titer/dialog] ${line}`);
};

interface QueuedDialog<T> {
  label: string;
  show: () => Promise<T>;
  /** The show itself presents inside the process gate (Rust
   *  dialog_message), so the gate must not acquire a second slot. */
  skipProcessAcquire?: boolean;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

/** The process-wide half of the gate: one slot and one busy count for
 *  the whole process, across every window. The app's backend is the
 *  Rust DialogGateState (src-tauri/src/dialog_gate.rs, wired in
 *  src/native.ts); SharedProcessGate below is the same semantics in
 *  memory. `windowLabel` names the calling window ("project-1"…,
 *  "engine") so a destroyed window's spans and queued dialogs can be
 *  forgotten instead of wedging every other window. */
export interface ProcessGateBackend {
  beginRender(windowLabel: string, label: string): Promise<void>;
  endRender(windowLabel: string, label: string): Promise<void>;
  /** Wait for the process dialog slot (no window busy, nothing
   *  showing, FIFO ahead of us), then hold it until release. */
  acquireDialog(windowLabel: string, label: string): Promise<void>;
  releaseDialog(windowLabel: string, label: string): Promise<void>;
}

export interface ProcessGateSnapshot {
  busy: number;
  showing: { window: string; label: string } | null;
  queued: { window: string; label: string }[];
}

interface QueuedAcquire {
  id: number;
  window: string;
  label: string;
  resolve: () => void;
  reject: (err: unknown) => void;
}

/** In-memory process gate: the Rust gate's twin, for tests (two
 *  DialogGates sharing one instance simulate two windows) and as the
 *  browser build's backend. Same invariant: a dialog slot is granted
 *  only while no window has a render span in flight, one at a time,
 *  FIFO; every transition logs an `xwindow` line. */
export class SharedProcessGate implements ProcessGateBackend {
  private readonly busyByWindow = new Map<string, number>();
  private showing: { id: number; window: string; label: string } | null = null;
  private readonly queue: QueuedAcquire[] = [];
  private nextId = 1;

  constructor(private readonly log: DialogLogLine = defaultLog) {}

  private totalBusy(): number {
    let total = 0;
    for (const n of this.busyByWindow.values()) total += n;
    return total;
  }

  beginRender(window: string, label: string): Promise<void> {
    const busy = (this.busyByWindow.get(window) ?? 0) + 1;
    this.busyByWindow.set(window, busy);
    this.log(`xwindow render begin "${label}" (window=${window}, busy=${this.totalBusy()})`);
    return Promise.resolve();
  }

  endRender(window: string, label: string): Promise<void> {
    const busy = this.busyByWindow.get(window) ?? 0;
    if (busy <= 0) {
      this.log(`xwindow render end "${label}" (window=${window}) without a matching begin; ignoring`);
      return Promise.resolve();
    }
    if (busy === 1) this.busyByWindow.delete(window);
    else this.busyByWindow.set(window, busy - 1);
    this.log(
      `xwindow render end "${label}" (window=${window}, busy=${this.totalBusy()}, queued=${this.queue.length})`,
    );
    this.grant();
    return Promise.resolve();
  }

  acquireDialog(window: string, label: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const entry: QueuedAcquire = { id: this.nextId++, window, label, resolve, reject };
      this.queue.push(entry);
      if (this.totalBusy() > 0 || this.showing !== null || this.queue.length > 1) {
        const why =
          this.totalBusy() > 0
            ? `busy=${this.totalBusy()}`
            : this.showing !== null
              ? `showing "${this.showing.label}" (window=${this.showing.window})`
              : "queued ahead";
        this.log(`xwindow queued "${label}" (window=${window}, ${why}, queue=${this.queue.length})`);
      }
      this.grant();
    });
  }

  releaseDialog(window: string, label: string): Promise<void> {
    if (this.showing && this.showing.window === window && this.showing.label === label) {
      this.log(`xwindow release "${label}" (window=${window}, queued=${this.queue.length})`);
      this.showing = null;
      this.grant();
    } else {
      this.log(`xwindow release "${label}" (window=${window}) without holding the slot; ignoring`);
    }
    return Promise.resolve();
  }

  /** Forget a destroyed window: its busy spans end, its queued
   *  dialogs reject (their webview is gone), and its showing slot —
   *  if it held one — frees the next waiter. Mirrors the Rust
   *  Destroyed-event cleanup. */
  forgetWindow(window: string): void {
    const busy = this.busyByWindow.get(window) ?? 0;
    if (busy > 0) this.busyByWindow.delete(window);
    let noted = busy > 0;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].window === window) {
        noted = true;
        const [gone] = this.queue.splice(i, 1);
        this.log(`xwindow forget queued "${gone.label}" (window=${window}: window gone)`);
        gone.reject(new Error(`window ${window} closed while "${gone.label}" was queued`));
      }
    }
    if (this.showing && this.showing.window === window) {
      this.log(`xwindow forget showing "${this.showing.label}" (window=${window}: window gone)`);
      this.showing = null;
      noted = true;
    }
    if (busy > 0) this.log(`xwindow forget busy=${busy} (window=${window}: window gone)`);
    if (!noted) this.log(`xwindow forget (window=${window}: window gone)`);
    this.grant();
  }

  snapshot(): ProcessGateSnapshot {
    return {
      busy: this.totalBusy(),
      showing: this.showing ? { window: this.showing.window, label: this.showing.label } : null,
      queued: this.queue.map((e) => ({ window: e.window, label: e.label })),
    };
  }

  private grant(): void {
    if (this.showing !== null || this.totalBusy() > 0) return;
    const next = this.queue.shift();
    if (!next) return;
    this.showing = { id: next.id, window: next.window, label: next.label };
    this.log(`xwindow granted "${next.label}" (window=${next.window}, queue=${this.queue.length})`);
    next.resolve();
  }
}

export interface DialogGateSnapshot {
  busy: number;
  showing: string | null;
  queued: string[];
  /** Process-wide state when a backend with snapshot() is attached. */
  process?: ProcessGateSnapshot;
}

export class DialogGate {
  private busy = 0;
  private showing: string | null = null;
  private readonly queue: QueuedDialog<unknown>[] = [];
  private backend: ProcessGateBackend | null;
  private windowLabel: string;

  constructor(
    private readonly log: DialogLogLine = defaultLog,
    backend: ProcessGateBackend | null = null,
    windowLabel = "window",
  ) {
    this.backend = backend;
    this.windowLabel = windowLabel;
  }

  /** Attach (or replace) the process-wide backend — src/native.ts
   *  wires the Rust gate here once per window, with this window's
   *  label. Until then the gate is the original per-window FIFO. */
  setProcessGate(backend: ProcessGateBackend | null, windowLabel = this.windowLabel): void {
    this.backend = backend;
    this.windowLabel = windowLabel;
    this.log(
      backend
        ? `xwindow attached (window=${windowLabel})`
        : `xwindow detached (window=${windowLabel}); per-window gate only`,
    );
  }

  private backendFailed(what: string, err: unknown): void {
    this.log(
      `xwindow ${what} failed (window=${this.windowLabel}, error: ${err instanceof Error ? err.message : String(err)})`,
    );
  }

  /** Mark one render/export span in flight. Nested spans count up.
   *  With a process backend the registration is fire-and-forget —
   *  `withRender` is the path that awaits it before work starts. */
  beginRender(label: string): void {
    this.busy++;
    this.log(`render begin "${label}" (busy=${this.busy})`);
    if (this.backend) {
      void this.backend.beginRender(this.windowLabel, label).catch((err) => this.backendFailed("begin", err));
    }
  }

  /** End one span. An unbalanced end is logged, never silent, and the
   *  count clamps at zero so one bad caller cannot wedge the gate. */
  endRender(label: string): void {
    if (this.busy <= 0) {
      this.log(`render end "${label}" without a matching begin (busy=0); ignoring`);
      return;
    }
    this.busy--;
    this.log(`render end "${label}" (busy=${this.busy}, queued=${this.queue.length})`);
    if (this.backend) {
      void this.backend.endRender(this.windowLabel, label).catch((err) => this.backendFailed("end", err));
    }
    this.pump();
  }

  /** Run `fn` as one busy span; the span ends even when `fn` throws.
   *  With a process backend, registration lands (awaited) before `fn`
   *  starts and unregistration is awaited before returning, so no
   *  other window's dialog can be granted in the gap at either end. */
  async withRender<T>(label: string, fn: () => Promise<T>): Promise<T> {
    this.busy++;
    this.log(`render begin "${label}" (busy=${this.busy})`);
    if (this.backend) {
      await this.backend.beginRender(this.windowLabel, label).catch((err) => this.backendFailed("begin", err));
    }
    try {
      return await fn();
    } finally {
      this.busy = Math.max(0, this.busy - 1);
      this.log(`render end "${label}" (busy=${this.busy}, queued=${this.queue.length})`);
      if (this.backend) {
        await this.backend.endRender(this.windowLabel, label).catch((err) => this.backendFailed("end", err));
      }
      this.pump();
    }
  }

  /** Show one native dialog through the gate. Resolves with the
   *  dialog's own answer; a throwing dialog rejects here (logged) and
   *  releases the next queued dialog instead of wedging the queue.
   *  `skipProcessAcquire`: the show presents inside the process gate
   *  itself (Rust dialog_message), so acquiring here would self-wait. */
  runDialog<T>(
    label: string,
    show: () => Promise<T>,
    opts?: { skipProcessAcquire?: boolean },
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        label,
        show,
        skipProcessAcquire: opts?.skipProcessAcquire ?? false,
        resolve,
        reject,
      } as QueuedDialog<unknown>);
      if (this.busy > 0 || this.showing !== null) {
        const why = this.busy > 0 ? `busy=${this.busy}` : `showing "${this.showing}"`;
        this.log(`queued "${label}" (${why}, queue=${this.queue.length})`);
      }
      this.pump();
    });
  }

  snapshot(): DialogGateSnapshot {
    const snap: DialogGateSnapshot = {
      busy: this.busy,
      showing: this.showing,
      queued: this.queue.map((entry) => entry.label),
    };
    const backend = this.backend as (ProcessGateBackend & { snapshot?: () => ProcessGateSnapshot }) | null;
    if (backend && typeof backend.snapshot === "function") snap.process = backend.snapshot();
    return snap;
  }

  private pump(): void {
    if (this.showing !== null || this.busy > 0) return;
    const next = this.queue.shift();
    if (!next) return;
    this.showing = next.label;
    this.log(`show "${next.label}" (queue=${this.queue.length})`);
    void (async () => {
      try {
        const value = await this.runShow(next);
        this.log(`dismiss "${next.label}" (ok)`);
        next.resolve(value);
      } catch (err) {
        this.log(
          `dismiss "${next.label}" (error: ${err instanceof Error ? err.message : String(err)})`,
        );
        next.reject(err);
      } finally {
        this.showing = null;
        this.pump();
      }
    })();
  }

  /** Run one show, holding the process slot around it when a backend
   *  is attached (and the show does not present inside the gate
   *  itself). The slot releases even when the show throws. */
  private async runShow<T>(next: QueuedDialog<T>): Promise<T> {
    if (!this.backend || next.skipProcessAcquire) return next.show();
    const backend = this.backend;
    this.log(`xwindow acquire "${next.label}" (window=${this.windowLabel})`);
    await backend.acquireDialog(this.windowLabel, next.label);
    this.log(`xwindow granted "${next.label}" (window=${this.windowLabel})`);
    try {
      return await next.show();
    } finally {
      // The released line traces a slot actually given back: a failed
      // release is logged as failed (above) and must not also read as
      // released — the trace is what a wedged gate is debugged from.
      try {
        await backend.releaseDialog(this.windowLabel, next.label);
        this.log(`xwindow released "${next.label}" (window=${this.windowLabel})`);
      } catch (err) {
        this.backendFailed("release", err);
      }
    }
  }
}

/** The app-wide gate every native dialog in src/native.ts shows through. */
export const dialogGate = new DialogGate();
