// Seq 923 multi-window harness fixture (Round 27 Lane D).
//
// Two pages = two webviews. Each page runs the REAL per-window
// DialogGate (src/lib/dialog-gate.ts) and the REAL launch-dialog queue
// hook; the only mock is the process transport: in production the
// cross-window backend is the Rust DialogGateState behind invoke
// (src-native wiring), here page B forwards backend calls over a
// BroadcastChannel to page A's SharedProcessGate — the same backend
// interface, the same grant semantics, a mocked wire. The Rust gate
// itself is covered by cargo tests + plane14/crash750 pins; this
// harness covers the TS gate + transport ordering + destroy semantics
// across two live JS contexts, which no single-page spec can see.
//
// Destroy-while-queued: production forgets a destroyed window from
// the Rust Destroyed event. Here the spec closes page B for real and
// then calls __MW__.forget(win) on the owner — simulating that same
// trigger explicitly. Without it the mock queue wedges by design
// (the destroyed caller's entries never leave), so the spec pins the
// survivor-visible contract WITH the production trigger simulated,
// and says so. Seq 750 is evidence-only here: nothing in this harness
// presents a native sheet or churns WebKit layer commits, so it can
// prove ordering/wedge-freedom shapes, never the crash fix.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DialogGate, SharedProcessGate, type ProcessGateBackend } from "../../src/lib/dialog-gate";
import { useLaunchDialog, type LaunchDialogPhase } from "../../src/components/use-launch-dialog";
import type { LaunchDialogId } from "../../src/lib/launch-dialog-queue";
import {
  loadTelemetryUsage,
  setTelemetryConsent,
  TELEMETRY_CONSENT_CHANGED_EVENT,
} from "../../src/lib/telemetry-consent";
import "../../src/styles.css";

const params = new URLSearchParams(location.search);
const WIN = params.get("win") ?? "project-1";
const OWNER = params.get("owner") === "1";
const ORDER_KEY = "titer.mw.order";

function appendOrder(entry: string): void {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    const arr: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    arr.push(entry);
    localStorage.setItem(ORDER_KEY, JSON.stringify(arr));
  } catch {
    // Order log is a test observability aid, never app behavior.
  }
}

function recordOrder(entry: string): void {
  // Both pages share ORDER_KEY in one browser context: serialize the
  // read-modify-write on a same-origin lock so concurrent appends from
  // the two pages cannot overwrite each other (a lost entry can be the
  // exact callback-start entry waitForOrder polls for).
  if (typeof navigator !== "undefined" && navigator.locks) {
    void navigator.locks
      .request("titer-mw-order", async () => {
        appendOrder(entry);
      })
      .catch(() => appendOrder(entry));
  } else {
    appendOrder(entry);
  }
}

function deferred<T = void>() {
  let resolve!: (v?: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res as (v?: T | PromiseLike<T>) => void;
  });
  return { promise, resolve };
}

// ── Process backend: owner hosts SharedProcessGate; guest forwards ──
const rpc = new BroadcastChannel("titer-mw-gate-v1");
const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let rpcSeq = 0;
rpc.onmessage = (event) => {
  const msg = event.data as { id?: string } & Record<string, unknown>;
  if (msg.reply === true && typeof msg.id === "string" && pending.has(msg.id)) {
    const slot = pending.get(msg.id)!;
    pending.delete(msg.id);
    if (msg.ok === true) slot.resolve(msg.result);
    else slot.reject(new Error(String(msg.error ?? "mw rpc failed")));
  }
};

function rpcCall(op: string, args: Record<string, unknown>): Promise<never> {
  const id = `${WIN}-${++rpcSeq}`;
  return new Promise<never>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    // No timer rejection: rejecting a queued beginRender/acquireDialog
    // here makes backendWithRetry re-send it while the owner still holds
    // the first SharedProcessGate registration, duplicating the grant
    // (busy never returns to zero; a late dialog grant has no receiver).
    // A dead owner tears this page context down with it, so pending
    // entries die here instead of needing a timeout path.
    rpc.postMessage({ id, op, window: WIN, ...args });
  });
}

const guestBackend: ProcessGateBackend = {
  // The label travels in the RPC envelope's window field (WIN); the
  // backend interface's windowLabel arg is the same value.
  beginRender: (_windowLabel, label, opts) => rpcCall("beginRender", { label, opts }) as Promise<void>,
  endRender: (_windowLabel, label, opts) => rpcCall("endRender", { label, opts }) as Promise<void>,
  acquireDialog: (_windowLabel, label) => rpcCall("acquireDialog", { label }) as Promise<number>,
  releaseDialog: (_windowLabel, label, slotId) => rpcCall("releaseDialog", { label, slotId }) as Promise<void>,
};

let shared: SharedProcessGate | null = null;
if (OWNER) {
  shared = new SharedProcessGate((line) => recordOrder(`${WIN}:gate:${line}`));
  rpc.onmessage = (event) => {
    const msg = event.data as { id?: string; op?: string; window?: string; label?: string; reply?: unknown } & Record<
      string,
      unknown
    >;
    if (msg.reply === true || typeof msg.id !== "string" || typeof msg.op !== "string" || !shared) {
      // Not a request for the owner (or a reply the guest handler owns).
      if (msg.reply === true && typeof msg.id === "string" && pending.has(msg.id)) {
        const slot = pending.get(msg.id)!;
        pending.delete(msg.id);
        if (msg.ok === true) slot.resolve(msg.result);
        else slot.reject(new Error(String(msg.error ?? "mw rpc failed")));
      }
      return;
    }
    if (msg.window === WIN) return; // owner's own calls go direct, never RPC
    void (async () => {
      try {
        let result: unknown;
        if (msg.op === "beginRender") result = await shared!.beginRender(msg.window!, msg.label!, msg.opts as never);
        else if (msg.op === "endRender") result = await shared!.endRender(msg.window!, msg.label!, msg.opts as never);
        else if (msg.op === "acquireDialog") result = await shared!.acquireDialog(msg.window!, msg.label!);
        else if (msg.op === "releaseDialog")
          result = await shared!.releaseDialog(msg.window!, msg.label!, msg.slotId as number | undefined);
        else throw new Error(`unknown mw op ${msg.op}`);
        rpc.postMessage({ id: msg.id, reply: true, ok: true, result });
      } catch (err) {
        rpc.postMessage({ id: msg.id, reply: true, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    })();
  };
}

const gate = new DialogGate(
  (line) => recordOrder(`${WIN}:gate:${line}`),
  OWNER ? (shared as SharedProcessGate) : guestBackend,
  WIN,
);

// Deferred holds keyed by label: the spec resolves them to let spans end.
const holds = new Map<string, ReturnType<typeof deferred>>();
function hold(label: string) {
  let d = holds.get(label);
  if (!d) {
    d = deferred();
    holds.set(label, d);
  }
  return d;
}

interface MwApi {
  win: string;
  owner: boolean;
  dialog: (label: string) => string;
  resolveDialog: (label: string) => void;
  render: (label: string) => string;
  resolveRender: (label: string) => void;
  snapshot: () => unknown;
  forget: (win: string) => void;
  setPhase: (id: LaunchDialogId, phase: LaunchDialogPhase) => void;
  setConsentUsage: (on: boolean) => void;
  order: () => string[];
  clearOrder: () => void;
}

declare global {
  interface Window {
    __MW__?: MwApi;
  }
}

function LaunchSurface({ id, phase }: { id: LaunchDialogId; phase: LaunchDialogPhase }) {
  const granted = useLaunchDialog(id, phase);
  return (
    <div>
      <span data-testid={`phase-${id}`}>{phase}</span>
      {granted && <span data-testid={`granted-${id}`}>granted</span>}
    </div>
  );
}

function Harness() {
  const [phases, setPhases] = React.useState<Record<string, LaunchDialogPhase>>({
    welcome: "off",
    "whats-new": "off",
  });
  const [consentUsage, setConsentUsage] = React.useState(() => loadTelemetryUsage());

  React.useEffect(() => {
    const onChanged = () => setConsentUsage(loadTelemetryUsage());
    window.addEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, onChanged);
  }, []);

  React.useEffect(() => {
    window.__MW__ = {
      win: WIN,
      owner: OWNER,
      dialog: (label) => {
        void gate
          .runDialog(label, async () => {
            recordOrder(`${WIN}:dialog:${label}:show`);
            await hold(label).promise;
            recordOrder(`${WIN}:dialog:${label}:hide`);
            return "Ok";
          })
          .catch((err: unknown) => recordOrder(`${WIN}:dialog:${label}:error:${err instanceof Error ? err.message : String(err)}`));
        return "started";
      },
      resolveDialog: (label) => hold(label).resolve(),
      render: (label) => {
        void gate
          .withRender(label, async () => {
            recordOrder(`${WIN}:render:${label}:start`);
            await hold(label).promise;
            recordOrder(`${WIN}:render:${label}:end`);
          })
          .catch((err: unknown) => recordOrder(`${WIN}:render:${label}:error:${err instanceof Error ? err.message : String(err)}`));
        return "started";
      },
      resolveRender: (label) => hold(label).resolve(),
      snapshot: () => ({ gate: gate.snapshot(), process: shared?.snapshot() ?? null }),
      forget: (win) => shared?.forgetWindow(win),
      setPhase: (id, phase) => setPhases((p) => ({ ...p, [id]: phase })),
      setConsentUsage: (on) => setTelemetryConsent("usage", on),
      order: () => {
        try {
          return JSON.parse(localStorage.getItem(ORDER_KEY) ?? "[]") as string[];
        } catch {
          return [];
        }
      },
      clearOrder: () => {
        try {
          localStorage.removeItem(ORDER_KEY);
        } catch {
          // ignore
        }
      },
    };
  }, []);

  return (
    <div className="p-4">
      <p data-testid="mw-win">{WIN}</p>
      <p data-testid="consent-usage">{consentUsage ? "on" : "off"}</p>
      <LaunchSurface id="welcome" phase={phases["welcome"] ?? "off"} />
      <LaunchSurface id="whats-new" phase={phases["whats-new"] ?? "off"} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
