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

export type DialogLogLine = (line: string) => void;

const defaultLog: DialogLogLine = (line) => {
  console.info(`[titer/dialog] ${line}`);
};

interface QueuedDialog<T> {
  label: string;
  show: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

export interface DialogGateSnapshot {
  busy: number;
  showing: string | null;
  queued: string[];
}

export class DialogGate {
  private busy = 0;
  private showing: string | null = null;
  private readonly queue: QueuedDialog<unknown>[] = [];

  constructor(private readonly log: DialogLogLine = defaultLog) {}

  /** Mark one render/export span in flight. Nested spans count up. */
  beginRender(label: string): void {
    this.busy++;
    this.log(`render begin "${label}" (busy=${this.busy})`);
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
    this.pump();
  }

  /** Run `fn` as one busy span; the span ends even when `fn` throws. */
  async withRender<T>(label: string, fn: () => Promise<T>): Promise<T> {
    this.beginRender(label);
    try {
      return await fn();
    } finally {
      this.endRender(label);
    }
  }

  /** Show one native dialog through the gate. Resolves with the
   *  dialog's own answer; a throwing dialog rejects here (logged) and
   *  releases the next queued dialog instead of wedging the queue. */
  runDialog<T>(label: string, show: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ label, show, resolve, reject } as QueuedDialog<unknown>);
      if (this.busy > 0 || this.showing !== null) {
        const why = this.busy > 0 ? `busy=${this.busy}` : `showing "${this.showing}"`;
        this.log(`queued "${label}" (${why}, queue=${this.queue.length})`);
      }
      this.pump();
    });
  }

  snapshot(): DialogGateSnapshot {
    return {
      busy: this.busy,
      showing: this.showing,
      queued: this.queue.map((entry) => entry.label),
    };
  }

  private pump(): void {
    if (this.showing !== null || this.busy > 0) return;
    const next = this.queue.shift();
    if (!next) return;
    this.showing = next.label;
    this.log(`show "${next.label}" (queue=${this.queue.length})`);
    void (async () => {
      try {
        const value = await next.show();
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
}

/** The app-wide gate every native dialog in src/native.ts shows through. */
export const dialogGate = new DialogGate();
