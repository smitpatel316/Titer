/// <reference types="node" />
// Lane E (plane15) — seq 750 residual pin, round 3.
//
// The unproven leg (a determinism rerun with a REAL native dialog
// parked) is still blocked in this session — fresh evidence in the PR
// body: AXIsProcessTrusted()=0, osascript System Events probe times
// out at 8s, no harness webview-eval surface (client.py speaks only
// tools/call + initialize), no MCP-reachable dialog presentation
// (zero hits in src-tauri/src/mcp*, mcp-dispatch.ts never touches the
// dialog gate), and no build slot under the shared disk guard. So
// this pin strengthens the headless proof for the gaps that remain
// AFTER #233 (process gate, merged) and #239 (refused/clean-forget
// trace lines, open — not duplicated here):
//
// - Rust `forget_window` picker extraction popped the queue head to
//   test for a Picker; a Js head was silently DROPPED, so destroying
//   any busy window while a survivor's JS dialog waited at the head
//   (busy reaching 0) lost that dialog and mis-refused it as
//   "window … closed" for a window still alive. pump() already puts
//   a Js head back; forget_window now mirrors it. The JS twin was
//   already correct (splice-only-own-window + grant), pinned here as
//   the parity control.
// - JS `DialogGate.runShow` logged `xwindow released …` even when
//   the backend release REJECTED (the .catch swallowed the failure
//   into backendFailed, then the released line printed anyway) — a
//   misleading trace on the exact path a wedged gate is debugged
//   from. The released line now prints only after a release that
//   actually resolved; a failed release logs only as failed, and the
//   show's own result is unchanged.
// - Multi-window FIFO behind a busy span with THREE queued dialogs
//   (plane13 pinned two), and a destroyed window's queued dialog
//   rejecting while the NEXT survivor still grants in order.
//
// FAILS on main 63e5e290: S1/S2/S3/S4/B3. PASSES on this head.
// This pin does not require #239's trace lines; the two PRs touch
// disjoint regions (forgetWindow clean-log vs runShow release log;
// acquire refusal vs forget extraction) and stack in either order.
// Standalone: node --import tsx tests/plane15/crash750.ts
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => {
  const path = resolve(root, rel);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
};
const tick = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const deferred = <T>() => {
  let resolveFn!: (value: T) => void;
  let rejectFn!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
};

// ── Source: forget extraction put-back + release-log accuracy ──────────
const rustGate = read("src-tauri/src/dialog_gate.rs");
const forgetFn = rustGate.slice(
  rustGate.indexOf("pub(crate) fn forget_window"),
  rustGate.indexOf("fn pump("),
);
check(
  "750 R3 SRC rust forget_window puts a Js head back (via pump push_front, sweep 131)",
  forgetFn.includes("self.pump()") &&
    !forgetFn.includes("pop_front()") &&
    rustGate.slice(rustGate.indexOf("fn pump(")).includes("push_front(front)"),
  "destroying a busy window drops a survivor's queued JS dialog at the head",
);
check(
  "750 R3 SRC rust forget_window has no bare picker-pop (no if-let pop)",
  !forgetFn.includes("if let Some(Queued::Picker"),
  "if-let pop_front consumes and drops a Js head silently",
);
check(
  "750 R3 SRC rust unit test pins forget-keeps-Js-head",
  rustGate.includes("forget_window_keeps_queued_js_head_for_survivor"),
);
const gateSrc = read("src/lib/dialog-gate.ts");
const runShowFn = gateSrc.slice(
  gateSrc.indexOf("private async runShow"),
  gateSrc.indexOf("/** The app-wide gate"),
);
check(
  "750 R3 SRC JS runShow released-line not behind a swallowing .catch",
  runShowFn.includes("xwindow released") &&
    !runShowFn.includes('.catch((err) => this.backendFailed("release", err))'),
  "xwindow released prints even when the backend release rejected",
);
// CONTROLS: lines from #233/#239 this lane must not disturb.
check(
  "750 R3 CONTROL rust queued-picker/show-picker lines kept",
  rustGate.includes("xwindow queued picker") && rustGate.includes("xwindow show picker"),
);
check(
  "750 R3 CONTROL JS dismiss-error + granted formats kept",
  gateSrc.includes('dismiss "${next.label}" (error:') && gateSrc.includes("xwindow granted"),
);

// ── Behaviour: two gates, one process gate ─────────────────────────────
type GateModule = typeof import("../../src/lib/dialog-gate");
let mod: GateModule | null = null;
try {
  mod = (await import("../../src/lib/dialog-gate")) as GateModule;
} catch {
  mod = null;
}
const { DialogGate, SharedProcessGate } = mod ?? ({} as GateModule);
check("750 R3 imports shared process gate", typeof SharedProcessGate === "function");

if (mod && typeof SharedProcessGate === "function") {
  const setup = () => {
    const logs: string[] = [];
    const sharedLog: string[] = [];
    const shared = new SharedProcessGate((line) => sharedLog.push(line));
    const gateA = new DialogGate((line) => logs.push(`A ${line}`), shared, "project-1");
    const gateB = new DialogGate((line) => logs.push(`B ${line}`), shared, "project-2");
    const gateC = new DialogGate((line) => logs.push(`C ${line}`), shared, "project-3");
    const gateD = new DialogGate((line) => logs.push(`D ${line}`), shared, "project-4");
    return { logs, sharedLog, shared, gateA, gateB, gateC, gateD };
  };

  // (B1, parity control) Destroying a CLEAN unrelated window while a
  // survivor's dialog waits at the head behind a busy span must not
  // drop the survivor (the JS twin semantics the Rust fix restores).
  {
    const { shared, gateA, gateB } = setup();
    const span = deferred<string>();
    const showD = deferred<string>();
    let shown = false;
    const rendering = gateA.withRender("figure-svg", () => span.promise);
    await tick();
    const dialog = gateB.runDialog("pickSavePath", async () => {
      shown = true;
      return showD.promise;
    });
    await tick();
    shared.forgetWindow("project-9");
    await tick();
    check("750 R3 PIN clean destroy while queued: survivor not shown over span", !shown);
    span.resolve("done");
    await tick();
    check("750 R3 PIN clean destroy while queued: survivor presents after span", shown);
    showD.resolve("/tmp/x.png");
    const value = await dialog;
    await rendering;
    check("750 R3 PIN clean destroy while queued: survivor answer intact", value === "/tmp/x.png");
  }

  // (B2) Three dialogs from three windows queued behind one busy
  // span grant strictly FIFO, never two showing at once.
  {
    const { gateA, gateB, gateC, gateD } = setup();
    const span = deferred<string>();
    const rendering = gateA.withRender("figure-svg", () => span.promise);
    await tick();
    const order: string[] = [];
    let concurrent = 0;
    let maxConcurrent = 0;
    const mkShow = (name: string) => {
      const d = deferred<string>();
      return {
        d,
        show: async () => {
          order.push(name);
          concurrent++;
          maxConcurrent = Math.max(maxConcurrent, concurrent);
          try {
            return await d.promise;
          } finally {
            concurrent--;
          }
        },
      };
    };
    const b = mkShow("B");
    const c = mkShow("C");
    const dd = mkShow("D");
    const pB = gateB.runDialog("dlgB", b.show);
    const pC = gateC.runDialog("dlgC", c.show);
    const pD = gateD.runDialog("dlgD", dd.show);
    await tick();
    check("750 R3 PIN three queued behind span: none shown early", order.length === 0);
    span.resolve("done");
    await rendering;
    await tick();
    check("750 R3 PIN three queued: head B presents first", order.join(",") === "B");
    b.d.resolve("b");
    await tick();
    check("750 R3 PIN three queued: C presents after B dismisses", order.join(",") === "B,C");
    c.d.resolve("c");
    await tick();
    check("750 R3 PIN three queued: D presents after C dismisses", order.join(",") === "B,C,D");
    dd.d.resolve("d");
    const answers = await Promise.all([pB, pC, pD]);
    check(
      "750 R3 PIN three queued: FIFO answers, never two showing",
      answers.join(",") === "b,c,d" && maxConcurrent === 1,
    );
  }

  // (B3) A backend release that REJECTS must trace as failed only —
  // never as "xwindow released" — and must not swallow the show's
  // own answer.
  {
    const logs: string[] = [];
    const inner = new SharedProcessGate(() => {});
    const backend = {
      beginRender: (w: string, l: string) => inner.beginRender(w, l),
      endRender: (w: string, l: string) => inner.endRender(w, l),
      acquireDialog: (w: string, l: string) => inner.acquireDialog(w, l),
      releaseDialog: (_w: string, _l: string) => Promise.reject(new Error("ipc gone")),
    };
    const gate = new DialogGate((line) => logs.push(line), backend, "project-1");
    const value = await gate.runDialog("msg", async () => "yes");
    await tick();
    check(
      "750 R3 PIN release failure: show answer still resolves",
      value === "yes",
      `got ${JSON.stringify(value)}`,
    );
    check(
      "750 R3 PIN release failure traced as failed",
      logs.some((l) => l.includes("xwindow release failed")),
      logs.join(" | "),
    );
    check(
      "750 R3 PIN release failure never traced as released",
      !logs.some((l) => l.includes('xwindow released "msg"')),
      logs.join(" | "),
    );
  }

  // (B4) A destroyed window's queued dialog rejects while the NEXT
  // survivor (queued behind it) still grants in order once the
  // showing dialog dismisses.
  {
    const { shared, gateA, gateB, gateC } = setup();
    const showA = deferred<string>();
    const showC = deferred<string>();
    let cShown = false;
    const pA = gateA.runDialog("dlgA", async () => showA.promise);
    await tick();
    const pB = gateB.runDialog("dlgB", async () => "b");
    const pC = gateC.runDialog("dlgC", async () => {
      cShown = true;
      return showC.promise;
    });
    const bOutcome = pB.then(
      (v) => `resolved:${v}`,
      (e: unknown) => `rejected:${e instanceof Error ? e.message : String(e)}`,
    );
    await tick();
    shared.forgetWindow("project-2");
    await tick();
    check(
      "750 R3 PIN destroyed queued dialog rejects, showing unaffected",
      (await bOutcome).startsWith("rejected:") && !cShown,
    );
    showA.resolve("a");
    await tick();
    check("750 R3 PIN next survivor grants after showing dismisses", cShown);
    showC.resolve("c");
    check("750 R3 PIN survivors answer in order", (await pA) === "a" && (await pC) === "c");
  }
}

console.log(`\ncrash750 plane15 pin: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
