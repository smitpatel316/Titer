/// <reference types="node" />
// Lane E (plane14) — seq 750 residual pin: the dialog-parked GUI leg
// could not be driven in this session (no Accessibility trust:
// AXIsProcessTrusted() = 0, osascript System Events probe times out,
// cliclick refuses verbatim — evidence in PR body), so this pin
// strengthens the headless proof for the process-wide Rust gate
// shipped by #233 (plane13/crash750-xwindow, this PR's base):
// picker-after-span deferral with its release trace, destroyed-
// window paths (showing slot freed, queued dialog refused, clean
// window still logged), and the dismiss-error trace.
//
// New over the #233 base — the trace gaps this lane closes:
// - Rust `acquire` returned Err("window … closed while queued")
//   with NO log line: a refused dialog was silent in the process
//   gate. Now logs `[titer/dialog] xwindow refused …`.
// - `forget_window` (Rust) and `SharedProcessGate.forgetWindow`
//   (JS twin) logged nothing when the destroyed window held no
//   busy span, no queued dialog and no showing slot — the destroy
//   itself left no `[titer/dialog]` trace. Now always logged.
// FAILS on #233 head (655aa66f): S1/S2/S3/B2. PASSES on this head.
// Standalone: node --import tsx tests/plane14/crash750.ts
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
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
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

// ── Source: the refusal + clean-forget trace lines ─────────────────────
const rustGate = read("src-tauri/src/dialog_gate.rs");
const acquireFn = rustGate.slice(
  rustGate.indexOf("async fn acquire"),
  rustGate.indexOf("fn release_id"),
);
check(
  "750 RESID SRC rust acquire refusal logged before Err (xwindow refused)",
  acquireFn.includes("xwindow refused") &&
    acquireFn.indexOf("xwindow refused") > -1 &&
    acquireFn.indexOf("xwindow refused") < acquireFn.indexOf("return Err("),
  "window-gone refusal returns silently — no [titer/dialog] trace",
);
const forgetFn = rustGate.slice(
  rustGate.indexOf("pub(crate) fn forget_window"),
  rustGate.indexOf("fn pump("),
);
check(
  "750 RESID SRC rust forget_window logs clean-window destroy",
  forgetFn.includes("xwindow forget (window={window}: window gone)"),
  "destroying a window with nothing pending is silent in the Rust gate",
);
const gateSrc = read("src/lib/dialog-gate.ts");
check(
  "750 RESID SRC JS shared forgetWindow logs clean-window destroy",
  gateSrc.includes("xwindow forget (window=${window}: window gone)"),
  "destroying a window with nothing pending is silent in SharedProcessGate",
);
// CONTROLS: the #233 trace lines this lane must not disturb.
check(
  "750 RESID CONTROL rust queued/granted/release/forget-busy lines kept",
  rustGate.includes("xwindow queued") &&
    rustGate.includes("xwindow granted") &&
    rustGate.includes("xwindow release") &&
    rustGate.includes("xwindow forget busy="),
);
check(
  "750 RESID CONTROL JS dismiss-error log format kept",
  gateSrc.includes('dismiss "${next.label}" (error:'),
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
check("750 RESID imports shared process gate", typeof SharedProcessGate === "function");

if (mod && typeof SharedProcessGate === "function") {
  const setup = () => {
    const logs: string[] = [];
    const sharedLog: string[] = [];
    const shared = new SharedProcessGate((line) => sharedLog.push(line));
    const gateA = new DialogGate((line) => logs.push(`A ${line}`), shared, "project-1");
    const gateB = new DialogGate((line) => logs.push(`B ${line}`), shared, "project-2");
    return { logs, sharedLog, shared, gateA, gateB };
  };

  // (1) Picker-after-span: B's picker dialog waits out A's span,
  // presents after it ends, and the release is traced.
  {
    const { logs, sharedLog, gateA, gateB } = setup();
    const span = deferred<string>();
    const shown: string[] = [];
    const rendering = gateA.withRender("figure-svg", () => span.promise);
    await tick();
    const dialog = gateB.runDialog("pickSavePath", async () => {
      shown.push("B picker");
      return "/tmp/x.png";
    });
    await tick();
    const deferredWhileBusy = shown.length === 0;
    span.resolve("svg");
    await rendering;
    const answer = await dialog;
    check(
      "750 RESID PIN picker-after-span deferred then shown, release traced",
      deferredWhileBusy &&
        shown.join() === "B picker" &&
        answer === "/tmp/x.png" &&
        sharedLog.some((l) => l.includes('xwindow queued "pickSavePath" (window=project-2, busy=1')) &&
        sharedLog.some((l) => l.includes('xwindow release "pickSavePath" (window=project-2')) &&
        logs.some((l) => l.includes('B dismiss "pickSavePath" (ok)')),
      JSON.stringify({ deferredWhileBusy, shown, sharedLog, logs }),
    );
  }

  // (2) Destroyed clean window: nothing pending, still traced.
  // (FAILS on #233 base — forgetWindow was silent here.)
  {
    const { sharedLog, shared } = setup();
    shared.forgetWindow("project-9");
    check(
      "750 RESID PIN clean-window destroy logged (xwindow forget)",
      sharedLog.some((l) => l.includes("xwindow forget (window=project-9: window gone)")),
      sharedLog.join(" | ") || "(no log lines)",
    );
  }

  // (3) Destroyed showing window: its slot frees the survivor's dialog.
  {
    const { sharedLog, shared, gateA, gateB } = setup();
    const hang = deferred<string>();
    const shown: string[] = [];
    const dialogA = gateA.runDialog("alert", async () => hang.promise);
    await tick();
    const dialogB = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    await tick();
    const heldBehindShowing = shown.length === 0;
    shared.forgetWindow("project-1");
    const bAnswer = await dialogB;
    hang.resolve("Ok");
    await dialogA;
    check(
      "750 RESID PIN forgotten showing window frees survivor dialog",
      heldBehindShowing &&
        shown.join() === "B" &&
        bAnswer === "Ok" &&
        sharedLog.some((l) =>
          l.includes('xwindow forget showing "alert" (window=project-1: window gone)'),
        ),
      JSON.stringify({ heldBehindShowing, shown, sharedLog }),
    );
  }

  // (4) Refusal: B queued behind A's showing dialog; B's window is
  // destroyed -> B's dialog rejects closed-while-queued, traced both
  // as forget-queued (process) and dismiss-error (B's gate).
  {
    const { logs, sharedLog, shared, gateA, gateB } = setup();
    const hang = deferred<string>();
    const dialogA = gateA.runDialog("alert", async () => hang.promise);
    await tick();
    const dialogB = gateB
      .runDialog("alert", async () => "Ok")
      .then(
        () => "resolved",
        (err: unknown) => (err instanceof Error ? err.message : String(err)),
      );
    await tick();
    shared.forgetWindow("project-2");
    const bOutcome = await dialogB;
    hang.resolve("Ok");
    await dialogA;
    check(
      "750 RESID PIN refusal traced: forget-queued + dismiss-error logs",
      bOutcome.includes("project-2") &&
        bOutcome.includes("closed") &&
        sharedLog.some((l) =>
          l.includes('xwindow forget queued "alert" (window=project-2: window gone)'),
        ) &&
        logs.some(
          (l) =>
            l.includes('B dismiss "alert" (error:') &&
            l.includes('window project-2 closed while "alert" was queued'),
        ),
      JSON.stringify({ bOutcome, sharedLog, logs }),
    );
  }

  // (5) Dismiss-error: a throwing show logs dismiss (error: …) and
  // the next window's dialog still presents.
  {
    const { logs, gateA, gateB } = setup();
    const aErr = await gateA
      .runDialog("alert", async () => {
        throw new Error("sheet failed");
      })
      .then(
        () => "resolved",
        (err: unknown) => (err instanceof Error ? err.message : String(err)),
      );
    const bAnswer = await gateB.runDialog("alert", async () => "Ok");
    check(
      "750 RESID PIN dismiss-error logged, survivor dialog presents",
      aErr === "sheet failed" &&
        bAnswer === "Ok" &&
        logs.some((l) => l.includes('A dismiss "alert" (error: sheet failed)')),
      JSON.stringify({ aErr, bAnswer, logs }),
    );
  }

  // (6) Unbalanced release is logged and does not wedge the gate.
  {
    const { sharedLog, shared, gateB } = setup();
    await shared.releaseDialog("project-1", "alert");
    const unenforcedLogged = sharedLog.some(
      (l) => l.includes('xwindow release "alert" (window=project-1) without holding the slot'),
    );
    const shown: string[] = [];
    await gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    check(
      "750 RESID PIN unbalanced release logged, gate still grants",
      unenforcedLogged && shown.join() === "B",
      JSON.stringify({ unenforcedLogged, shown, sharedLog }),
    );
  }

  // (7) Destroyed window's busy span (registered via beginRender)
  // frees the other window's queued picker dialog.
  {
    const { sharedLog, shared, gateA, gateB } = setup();
    gateA.beginRender("figure-svg");
    const shown: string[] = [];
    const dialog = gateB.runDialog("pickSavePath", async () => {
      shown.push("B");
      return "/tmp/y.png";
    });
    await tick();
    const deferredWhileBusy = shown.length === 0;
    shared.forgetWindow("project-1");
    await dialog;
    check(
      "750 RESID PIN destroyed busy window frees queued picker dialog",
      deferredWhileBusy &&
        shown.join() === "B" &&
        sharedLog.some((l) => l.includes("xwindow forget busy=1 (window=project-1: window gone)")),
      JSON.stringify({ deferredWhileBusy, shown, sharedLog }),
    );
  }
} else {
  for (const name of [
    "750 RESID PIN picker-after-span deferred then shown, release traced",
    "750 RESID PIN clean-window destroy logged (xwindow forget)",
    "750 RESID PIN forgotten showing window frees survivor dialog",
    "750 RESID PIN refusal traced: forget-queued + dismiss-error logs",
    "750 RESID PIN dismiss-error logged, survivor dialog presents",
    "750 RESID PIN unbalanced release logged, gate still grants",
    "750 RESID PIN destroyed busy window frees queued picker dialog",
  ]) {
    check(name, false, "SharedProcessGate missing (base)");
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All plane14 crash750 residual checks pass.");
