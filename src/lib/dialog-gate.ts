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
//
// Symmetric (sweep 131): the serialization used to run one way only —
// dialogs waited for renders, but a render span could START while a
// sheet was showing (or queued), churning layer commits under the
// open sheet: the same crash from the other direction. Now
// `beginRender`/`withRender` also wait while a dialog is showing or
// queued ahead of them, in one FIFO order shared by dialogs and
// render spans, per window and process-wide. The one exemption is a
// span nested in a dialog's own show callback (it would otherwise
// wait on the very dialog that is waiting on it): such a span is
// granted at once, still counts busy so the NEXT dialog waits for
// it, and registers with the process backend as exempt. The backend
// exemption is narrower than the flag (sweep 132 Rust, sweep 133
// twin): it applies only while THIS window's dialog holds the
// slot. The callback runs after its own dialog released, another
// window may have presented since, and an exempt span registering
// then is the seq-750 overlap under that window's sheet — so
// cross-window, the span parks like any other (parking cannot
// deadlock: the other window's dismissal is user-driven). A span
// started synchronously inside the show callback is recognized as
// nested; one started later must use the context the callback
// receives (`show: (ctx) => ctx.withRender(...)`).
//
// Backend failures (sweep 131): registration used to fail OPEN — a
// failed process-gate begin logged and the render ran anyway, over
// whatever sheet another window was showing — and a failed end or
// release wedged the process count/slot so every later dialog queued
// forever. Now begin retries, then fails CLOSED (the span's work does
// not run; the caller hears the error), and end/release retry, then
// keep reconciling on a watchdog timer until the backend accepts
// them, logging every attempt.

export type DialogLogLine = (line: string) => void;

const defaultLog: DialogLogLine = (line) => {
  console.info(`[titer/dialog] ${line}`);
};

/** What a dialog's show callback receives: the reentrancy door. A
 *  render span the dialog itself needs runs through `ctx.withRender`
 *  and is exempt from waiting on its own dialog (see header). */
export interface DialogShowContext {
  withRender<T>(label: string, fn: () => Promise<T>): Promise<T>;
}

interface QueuedDialog<T> {
  seq: number;
  label: string;
  show: (ctx: DialogShowContext) => Promise<T>;
  /** The show itself presents inside the process gate (Rust
   *  dialog_message), so the gate must not acquire a second slot. */
  skipProcessAcquire?: boolean;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

interface QueuedRender {
  seq: number;
  label: string;
  resolve: () => void;
}

/** Options for one render span. `exempt`: the span is nested in a
 *  dialog's show callback, so it must not wait for that dialog. */
export interface RenderSpanOptions {
  exempt?: boolean;
}

/** The process-wide half of the gate: one slot and one busy count for
 *  the whole process, across every window. The app's backend is the
 *  Rust DialogGateState (src-tauri/src/dialog_gate.rs, wired in
 *  src/native.ts); SharedProcessGate below is the same semantics in
 *  memory. `windowLabel` names the calling window ("project-1"…,
 *  "engine") so a destroyed window's spans and queued dialogs can be
 *  forgotten instead of wedging every other window.
 *
 *  `beginRender` WAITS (sweep 131): it resolves only once no dialog
 *  is showing or queued ahead of the span — the Rust
 *  `dialog_gate_begin` command does the same, taking the span's
 *  FIFO place behind any showing/queued dialog. `exempt` marks a
 *  span nested in a dialog callback, but the backend honours it
 *  only while that same window's dialog holds the slot (sweep
 *  132/133): under another window's dialog the span parks. */
export interface ProcessGateBackend {
  beginRender(windowLabel: string, label: string, opts?: RenderSpanOptions): Promise<void>;
  endRender(windowLabel: string, label: string, opts?: RenderSpanOptions): Promise<void>;
  /** Wait for the process dialog slot (no window busy, nothing
   *  showing, FIFO ahead of us), then hold it until release. Resolves
   *  with the grant's slot id (sweep 132): the release must name it,
   *  so a retried/watchdog release that lands late cannot free a
   *  later same-label dialog's slot — labels repeat constantly
   *  ("alert", "askToSave") and the legacy window+label match cannot
   *  tell the two grants apart. A backend with no ids resolves void
   *  and its release falls back to window+label. */
  acquireDialog(windowLabel: string, label: string): Promise<number | void>;
  releaseDialog(windowLabel: string, label: string, slotId?: number): Promise<void>;
}

export interface ProcessGateSnapshot {
  busy: number;
  showing: { window: string; label: string } | null;
  queued: { window: string; label: string }[];
  /** Render spans waiting for a showing/queued dialog (sweep 131). */
  rendersQueued: { window: string; label: string }[];
}

interface QueuedAcquire {
  seq: number;
  window: string;
  label: string;
  /** Resolves with the grant's slot id (its seq — sweep 132). */
  resolve: (slotId: number) => void;
  reject: (err: unknown) => void;
}

interface QueuedProcessRender {
  seq: number;
  window: string;
  label: string;
  resolve: () => void;
  reject: (err: unknown) => void;
}

/** In-memory process gate: the Rust gate's twin, for tests (two
 *  DialogGates sharing one instance simulate two windows) and as the
 *  browser build's backend. Same invariant, now symmetric: a dialog
 *  slot is granted only while no window has a render span in flight,
 *  and a render span starts only while no dialog is showing or
 *  queued ahead of it — one FIFO order for both, one dialog at a
 *  time; every transition logs an `xwindow` line. */
export class SharedProcessGate implements ProcessGateBackend {
  private readonly busyByWindow = new Map<string, number>();
  private showing: { seq: number; window: string; label: string } | null = null;
  private readonly queue: QueuedAcquire[] = [];
  private readonly renderQueue: QueuedProcessRender[] = [];
  /** Destroyed windows (plane30, mirroring the Rust tombstone): a
   *  late begin/acquire for a forgotten label refuses at once
   *  instead of re-parking forever — the Rust gate keeps its
   *  `forgotten` set for exactly this, and labels are never reused. */
  private readonly forgotten = new Set<string>();
  private nextSeq = 1;

  constructor(private readonly log: DialogLogLine = defaultLog) {}

  private totalBusy(): number {
    let total = 0;
    for (const n of this.busyByWindow.values()) total += n;
    return total;
  }

  private countBusy(window: string, label: string, exempt: boolean): void {
    const busy = (this.busyByWindow.get(window) ?? 0) + 1;
    this.busyByWindow.set(window, busy);
    this.log(
      `xwindow render begin "${label}" (window=${window}, busy=${this.totalBusy()}${exempt ? ", exempt: nested in dialog" : ""})`,
    );
  }

  beginRender(window: string, label: string, opts?: RenderSpanOptions): Promise<void> {
    if (this.forgotten.has(window)) {
      this.log(`xwindow refused render "${label}" (window=${window}: window forgotten)`);
      return Promise.reject(new Error(`window ${window} closed before render "${label}" was queued`));
    }
    // Sweep 133: mirror the Rust gate — exempt registers at once
    // only under THIS window's showing dialog. The old twin
    // granted exempt unconditionally, so a callback span from
    // window A registered under window B's sheet in tests/browser
    // while production parked it: the twin hid the very overlap
    // the gate exists to prevent. Cross-window (or queued-ahead)
    // exempt spans take the normal FIFO path below.
    if (opts?.exempt && this.showing?.window === window) {
      this.countBusy(window, label, true);
      return Promise.resolve();
    }
    // Wait while a dialog is showing or queued ahead of this span.
    // A span arriving while other spans run (and no dialog waits)
    // joins them at once — renders may overlap each other.
    if (this.showing === null && this.queue.length === 0) {
      this.countBusy(window, label, false);
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const entry: QueuedProcessRender = { seq: this.nextSeq++, window, label, resolve, reject };
      this.renderQueue.push(entry);
      const why = this.showing
        ? `showing "${this.showing.label}" (window=${this.showing.window})`
        : `dialog queued ahead`;
      this.log(`xwindow render queued "${label}" (window=${window}, ${why}, rendersQueued=${this.renderQueue.length})`);
      this.grant();
    });
  }

  endRender(window: string, label: string, _opts?: RenderSpanOptions): Promise<void> {
    const busy = this.busyByWindow.get(window) ?? 0;
    if (busy <= 0) {
      this.log(`xwindow render end "${label}" (window=${window}) without a matching begin; ignoring`);
      return Promise.resolve();
    }
    if (busy === 1) this.busyByWindow.delete(window);
    else this.busyByWindow.set(window, busy - 1);
    this.log(`xwindow render end "${label}" (window=${window}, busy=${this.totalBusy()}, queued=${this.queue.length})`);
    this.grant();
    return Promise.resolve();
  }

  acquireDialog(window: string, label: string): Promise<number> {
    if (this.forgotten.has(window)) {
      this.log(`xwindow refused "${label}" (window=${window}: window forgotten)`);
      return Promise.reject(new Error(`window ${window} closed before "${label}" was queued`));
    }
    return new Promise<number>((resolve, reject) => {
      const entry: QueuedAcquire = { seq: this.nextSeq++, window, label, resolve, reject };
      this.queue.push(entry);
      if (this.totalBusy() > 0 || this.showing !== null || this.queue.length > 1 || this.renderQueue.length > 0) {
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

  releaseDialog(window: string, label: string, slotId?: number): Promise<void> {
    // By slot id when the caller has one (sweep 132, mirroring the
    // Rust release_id): a stale release names its own grant and can
    // never free a later same-label dialog. Window+label is the
    // legacy fallback for a caller without an id.
    const holds =
      this.showing !== null &&
      (slotId !== undefined
        ? this.showing.seq === slotId
        : this.showing.window === window && this.showing.label === label);
    if (holds) {
      this.log(`xwindow release "${label}" (window=${window}, queued=${this.queue.length})`);
      this.showing = null;
      this.grant();
    } else {
      this.log(`xwindow release "${label}" (window=${window}) without holding the slot; ignoring`);
    }
    return Promise.resolve();
  }

  /** Forget a destroyed window: its busy spans end, its queued
   *  dialogs and render spans reject (their webview is gone), and
   *  its showing slot — if it held one — frees the next waiter.
   *  Mirrors the Rust Destroyed-event cleanup. */
  forgetWindow(window: string): void {
    this.forgotten.add(window);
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
    for (let i = this.renderQueue.length - 1; i >= 0; i--) {
      if (this.renderQueue[i].window === window) {
        noted = true;
        const [gone] = this.renderQueue.splice(i, 1);
        this.log(`xwindow forget queued render "${gone.label}" (window=${window}: window gone)`);
        gone.reject(new Error(`window ${window} closed while render "${gone.label}" was queued`));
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
      rendersQueued: this.renderQueue.map((e) => ({ window: e.window, label: e.label })),
    };
  }

  /** Grant whatever the FIFO head allows: while a dialog shows or a
   *  span runs, nothing new starts on the other side. When idle, the
   *  earlier of (head dialog, head render) goes first; consecutive
   *  renders ahead of the head dialog all start together. */
  private grant(): void {
    if (this.showing !== null || this.totalBusy() > 0) return;
    const headDialog = this.queue[0];
    const headRender = this.renderQueue[0];
    if (headRender && (!headDialog || headRender.seq < headDialog.seq)) {
      while (this.renderQueue.length && (!headDialog || this.renderQueue[0].seq < headDialog.seq)) {
        const next = this.renderQueue.shift()!;
        this.countBusy(next.window, next.label, false);
        this.log(
          `xwindow render granted "${next.label}" (window=${next.window}, rendersQueued=${this.renderQueue.length})`,
        );
        next.resolve();
      }
      return;
    }
    if (!headDialog) return;
    const next = this.queue.shift()!;
    this.showing = { seq: next.seq, window: next.window, label: next.label };
    this.log(`xwindow granted "${next.label}" (window=${next.window}, queue=${this.queue.length})`);
    next.resolve(next.seq);
  }
}

export interface DialogGateSnapshot {
  busy: number;
  showing: string | null;
  queued: string[];
  /** Render spans waiting for a showing/queued dialog (sweep 131). */
  rendersQueued: string[];
  /** Process-wide state when a backend with snapshot() is attached. */
  process?: ProcessGateSnapshot;
}

/** Retry/watchdog tuning, injectable so tests don't wait real time. */
export interface DialogGateOptions {
  /** Delays between backend begin/end/release attempts. */
  retryDelaysMs?: number[];
  /** How often a failed end/release is reconciled in the background. */
  watchdogMs?: number;
  /** Watchdog attempts before giving up loudly. */
  watchdogMaxAttempts?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class DialogGate {
  private busy = 0;
  private showing: string | null = null;
  private readonly queue: QueuedDialog<unknown>[] = [];
  private readonly renderQueue: QueuedRender[] = [];
  private nextSeq = 1;
  /** >0 only while a show callback is being invoked synchronously:
   *  a render span started in that window is nested in the dialog. */
  private inDialogCallback = 0;
  private backend: ProcessGateBackend | null;
  private windowLabel: string;
  private readonly retryDelaysMs: number[];
  private readonly watchdogMs: number;
  private readonly watchdogMaxAttempts: number;

  constructor(
    private readonly log: DialogLogLine = defaultLog,
    backend: ProcessGateBackend | null = null,
    windowLabel = "window",
    opts?: DialogGateOptions,
  ) {
    this.backend = backend;
    this.windowLabel = windowLabel;
    this.retryDelaysMs = opts?.retryDelaysMs ?? [50, 150, 400];
    this.watchdogMs = opts?.watchdogMs ?? 1000;
    this.watchdogMaxAttempts = opts?.watchdogMaxAttempts ?? 30;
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

  /** One backend call with retries. Throws the last error when every
   *  attempt fails — callers decide fail-closed vs watchdog. */
  private async backendWithRetry(what: string, call: () => Promise<void>): Promise<void> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.retryDelaysMs.length; attempt++) {
      try {
        await call();
        if (attempt > 0) this.log(`xwindow ${what} recovered on retry ${attempt} (window=${this.windowLabel})`);
        return;
      } catch (err) {
        lastErr = err;
        this.backendFailed(`${what} (attempt ${attempt + 1})`, err);
        if (attempt < this.retryDelaysMs.length) await sleep(this.retryDelaysMs[attempt]);
      }
    }
    throw lastErr;
  }

  /** A failed end/release must not wedge the process gate: keep
   *  reconciling on a timer until the backend accepts it (or the
   *  attempt cap runs out, loudly). The local gate has already moved
   *  on; dialogs elsewhere stay queued in the backend until this
   *  lands, which is the safe side to be stuck on. */
  private watchdogReconcile(what: string, call: () => Promise<void>): void {
    let attempts = 0;
    const tick = () => {
      attempts++;
      void call().then(
        () =>
          this.log(`xwindow ${what} reconciled by watchdog after ${attempts} attempt(s) (window=${this.windowLabel})`),
        (err) => {
          this.backendFailed(`${what} watchdog (attempt ${attempts})`, err);
          if (attempts >= this.watchdogMaxAttempts) {
            this.log(
              `xwindow ${what} watchdog giving up after ${attempts} attempts (window=${this.windowLabel}); process gate may stay wedged until restart`,
            );
            return;
          }
          const timer = setTimeout(tick, this.watchdogMs);
          (timer as { unref?: () => void }).unref?.();
        },
      );
    };
    const timer = setTimeout(tick, this.watchdogMs);
    (timer as { unref?: () => void }).unref?.();
    this.log(`xwindow ${what} watchdog scheduled (window=${this.windowLabel})`);
  }

  /** Wait this window's turn for a render span (sweep 131): resolves
   *  once no dialog is showing or queued ahead of the span, with the
   *  span counted busy. Exempt spans (nested in a dialog callback)
   *  and spans arriving while only other spans run grant at once.
   *  `cancel` withdraws a still-queued span (backend fail-closed)
   *  or releases a granted one. */
  private acquireRender(label: string, exempt: boolean): { promise: Promise<void>; cancel: () => void } {
    if (exempt || (this.showing === null && this.queue.length === 0)) {
      this.busy++;
      this.log(`render begin "${label}" (busy=${this.busy}${exempt ? ", exempt: nested in dialog" : ""})`);
      let cancelled = false;
      return {
        promise: Promise.resolve(),
        cancel: () => {
          if (!cancelled) {
            cancelled = true;
            this.releaseRender(label);
          }
        },
      };
    }
    let entry: QueuedRender;
    const promise = new Promise<void>((resolve) => {
      entry = { seq: this.nextSeq++, label, resolve };
      this.renderQueue.push(entry);
      const why = this.showing !== null ? `showing "${this.showing}"` : "dialog queued ahead";
      this.log(`render queued "${label}" (${why}, rendersQueued=${this.renderQueue.length})`);
      this.pump();
    });
    return {
      promise,
      cancel: () => {
        const at = this.renderQueue.indexOf(entry);
        if (at >= 0) {
          this.renderQueue.splice(at, 1);
          this.log(`render queued "${label}" withdrawn (backend registration failed)`);
          this.pump();
        } else {
          // Already granted: the span counts busy, so release it.
          this.releaseRender(label);
        }
      },
    };
  }

  /** Register one span locally and with the process backend. The
   *  backend begin is INITIATED synchronously, before any await, so
   *  the span takes its process FIFO place at call time — a dialog
   *  requested in another window in the same tick queues behind it
   *  instead of slipping into the microtask gap. Resolves when both
   *  grants land; a backend failure after retries withdraws the
   *  local span and throws (fail closed). */
  private async registerRender(label: string, exempt: boolean): Promise<void> {
    const local = this.acquireRender(label, exempt);
    if (!this.backend) {
      await local.promise;
      return;
    }
    const backend = this.backend;
    const registered = this.backendWithRetry(`begin "${label}"`, () =>
      backend.beginRender(this.windowLabel, label, { exempt }),
    );
    try {
      await Promise.all([local.promise, registered]);
    } catch (err) {
      local.cancel();
      throw err;
    }
  }

  private releaseRender(label: string): void {
    this.busy = Math.max(0, this.busy - 1);
    this.log(`render end "${label}" (busy=${this.busy}, queued=${this.queue.length})`);
    this.pump();
  }

  /** Mark one render/export span in flight. Nested spans count up.
   *  WAITS while a dialog is showing or queued ahead (sweep 131) —
   *  await it before starting the work; `withRender` is the path
   *  that does. With a process backend the registration is awaited
   *  too, and fails closed: a backend that cannot register the span
   *  after retries rejects here and the span does not start. */
  async beginRender(label: string, opts?: RenderSpanOptions): Promise<void> {
    const exempt = opts?.exempt ?? this.inDialogCallback > 0;
    await this.registerRender(label, exempt);
  }

  /** End one span. An unbalanced end is logged, never silent, and the
   *  count clamps at zero so one bad caller cannot wedge the gate.
   *  The backend end retries, then reconciles on the watchdog — a
   *  lost end must not leave the process busy count wedged. */
  endRender(label: string, opts?: RenderSpanOptions): Promise<void> {
    if (this.busy <= 0) {
      this.log(`render end "${label}" without a matching begin (busy=0); ignoring`);
      return Promise.resolve();
    }
    this.releaseRender(label);
    if (!this.backend) return Promise.resolve();
    const backend = this.backend;
    const exempt = opts?.exempt ?? false;
    return this.backendWithRetry(`end "${label}"`, () => backend.endRender(this.windowLabel, label, { exempt })).catch(
      () => {
        this.watchdogReconcile(`end "${label}"`, () => backend.endRender(this.windowLabel, label, { exempt }));
      },
    );
  }

  /** Run `fn` as one busy span; the span ends even when `fn` throws.
   *  The span WAITS while a dialog is showing or queued ahead of it
   *  (sweep 131), unless nested in that dialog's callback. With a
   *  process backend, registration lands (awaited) before `fn`
   *  starts and unregistration is awaited before returning, so no
   *  other window's dialog can be granted in the gap at either end.
   *  A registration that fails after retries fails CLOSED: `fn`
   *  never runs and the error propagates, instead of rendering over
   *  another window's sheet unregistered. */
  async withRender<T>(label: string, fn: () => Promise<T>, opts?: RenderSpanOptions): Promise<T> {
    const exempt = opts?.exempt ?? this.inDialogCallback > 0;
    await this.registerRender(label, exempt);
    try {
      return await fn();
    } finally {
      this.releaseRender(label);
      if (this.backend) {
        const backend = this.backend;
        await this.backendWithRetry(`end "${label}"`, () =>
          backend.endRender(this.windowLabel, label, { exempt }),
        ).catch(() => {
          this.watchdogReconcile(`end "${label}"`, () => backend.endRender(this.windowLabel, label, { exempt }));
        });
      }
    }
  }

  /** Show one native dialog through the gate. Resolves with the
   *  dialog's own answer; a throwing dialog rejects here (logged) and
   *  releases the next queued dialog instead of wedging the queue.
   *  `skipProcessAcquire`: the show presents inside the process gate
   *  itself (Rust dialog_message), so acquiring here would self-wait.
   *  The show callback receives a context whose `withRender` is
   *  exempt from waiting on this dialog. */
  runDialog<T>(
    label: string,
    show: (ctx: DialogShowContext) => Promise<T>,
    opts?: { skipProcessAcquire?: boolean },
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        seq: this.nextSeq++,
        label,
        show,
        skipProcessAcquire: opts?.skipProcessAcquire ?? false,
        resolve,
        reject,
      } as QueuedDialog<unknown>);
      if (this.busy > 0 || this.showing !== null || this.renderQueue.length > 0) {
        const why =
          this.busy > 0
            ? `busy=${this.busy}`
            : this.showing !== null
              ? `showing "${this.showing}"`
              : "render queued ahead";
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
      rendersQueued: this.renderQueue.map((entry) => entry.label),
    };
    const backend = this.backend as (ProcessGateBackend & { snapshot?: () => ProcessGateSnapshot }) | null;
    if (backend && typeof backend.snapshot === "function") snap.process = backend.snapshot();
    return snap;
  }

  /** Grant whatever the FIFO head allows (see SharedProcessGate):
   *  while a dialog shows or a span runs, the other side waits; when
   *  idle, the earlier of (head dialog, head render) goes first. */
  private pump(): void {
    if (this.showing !== null || this.busy > 0) return;
    const headDialog = this.queue[0];
    const headRender = this.renderQueue[0];
    if (headRender && (!headDialog || headRender.seq < headDialog.seq)) {
      while (this.renderQueue.length && (!headDialog || this.renderQueue[0].seq < headDialog.seq)) {
        const next = this.renderQueue.shift()!;
        this.busy++;
        this.log(`render begin "${next.label}" (busy=${this.busy}, granted after dialog)`);
        next.resolve();
      }
      return;
    }
    if (!headDialog) return;
    const next = this.queue.shift()!;
    this.showing = next.label;
    this.log(`show "${next.label}" (queue=${this.queue.length})`);
    void (async () => {
      try {
        const value = await this.runShow(next);
        this.log(`dismiss "${next.label}" (ok)`);
        next.resolve(value);
      } catch (err) {
        this.log(`dismiss "${next.label}" (error: ${err instanceof Error ? err.message : String(err)})`);
        next.reject(err);
      } finally {
        this.showing = null;
        this.pump();
      }
    })();
  }

  /** Run one show, holding the process slot around it when a backend
   *  is attached (and the show does not present inside the gate
   *  itself). The slot releases even when the show throws; a release
   *  the backend refuses retries, then reconciles on the watchdog
   *  instead of wedging the slot. The show is invoked with the
   *  reentrancy context, and spans started synchronously inside it
   *  count as nested. */
  private async runShow<T>(next: QueuedDialog<T>): Promise<T> {
    const ctx: DialogShowContext = {
      withRender: (label, fn) => this.withRender(label, fn, { exempt: true }),
    };
    const invokeShow = (): Promise<T> => {
      this.inDialogCallback++;
      try {
        return next.show(ctx);
      } finally {
        this.inDialogCallback--;
      }
    };
    if (!this.backend || next.skipProcessAcquire) return invokeShow();
    const backend = this.backend;
    this.log(`xwindow acquire "${next.label}" (window=${this.windowLabel})`);
    // The grant's slot id (sweep 132): every release attempt below —
    // retry and watchdog included — names THIS grant, so a release
    // that lands after a later same-label dialog took the slot is a
    // no-op in the backend instead of freeing that dialog's slot.
    const slotId = (await backend.acquireDialog(this.windowLabel, next.label)) ?? undefined;
    this.log(`xwindow granted "${next.label}" (window=${this.windowLabel})`);
    try {
      return await invokeShow();
    } finally {
      // The released line traces a slot actually given back: a failed
      // release is logged as failed and must not also read as
      // released — the trace is what a wedged gate is debugged from.
      // Retry first; if that still fails, the watchdog reconciles.
      try {
        await this.backendWithRetry(`release "${next.label}"`, () =>
          backend.releaseDialog(this.windowLabel, next.label, slotId),
        );
        this.log(`xwindow released "${next.label}" (window=${this.windowLabel})`);
      } catch (err) {
        this.backendFailed("release", err);
        this.watchdogReconcile(`release "${next.label}"`, () => backend.releaseDialog(this.windowLabel, next.label, slotId));
      }
    }
  }
}

/** The app-wide gate every native dialog in src/native.ts shows through. */
export const dialogGate = new DialogGate();
