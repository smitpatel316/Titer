/// <reference types="node" />
// Lane F (plane30) — seq 750 residual audit: dialog serialization.
//
// Audit inventory (origin/main e2fc5b48, owners read in full):
// - Native OS dialogs: src/lib/dialog-gate.ts (per-window FIFO +
//   symmetric render spans) over the process gate
//   (src-tauri/src/dialog_gate.rs; SharedProcessGate twin). Every
//   src/native.ts panel (message/open/save, alert/confirm family,
//   pickers) and the plugin host's save panel show through
//   runDialog; Rust choose_* pickers queue via enqueue_picker;
//   dialog_message presents inside the Rust gate. All pinned by
//   plane12-15 crash750 + sweep131-133 + Rust unit tests + the
//   headless/multi-window E2E specs — controls below re-pin the
//   concurrent-FIFO and destroy-while-queued shapes for this lane.
// - Launch auto-shows: src/lib/launch-dialog-queue.ts (per-window
//   priority queue; presentation only, its native update prompt is
//   itself gated). Residuals documented, not fixed here: whenGranted
//   waiters survive withdraw, and two windows can auto-show in-app
//   sheets simultaneously (per-window by design).
// - In-app <dialog> sheets (src/ui/dialog.tsx): browser top layer,
//   mostly single-selector by construction; unmount-while-open
//   restores focus with .focus() (the controlled-close focus path
//   stays removed per the seq-750 note there). Residual: native Mac
//   proof plan in the PR body includes an unmount-while-open leg.
// - FOUND UNSERIALIZED: window.print() at app-menu (CmdOrCtrl+P),
//   gallery batch print, and the script `print` effect presented the
//   native print panel with no gate at all — it could present over
//   an in-flight export span or another window's sheet, the exact
//   seq-750 overlap. Fixed here via native.printDocument() through
//   dialogGate.runDialog("print", …), holding the slot until
//   afterprint (the event the gallery cleanup already trusts).
// - FOUND (trace): SharedProcessGate.forgetWindow did not mark a
//   forgotten parked render as "noted", so the generic forget line
//   printed alongside the specific one (Rust twin already correct).
//
// FAILS on base e2fc5b48: print pins + forget-trace pin. PASSES head.
// Simulated/headless evidence only — this does NOT prove seq 750
// fixed on native Mac/WebKit (see PR proof plan).
//
// Standalone: node --import tsx tests/plane30/seq750.ts
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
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
const tick = async (n = 12) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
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
const walkSrc = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = resolve(dir, name);
    return statSync(p).isDirectory() ? walkSrc(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });

// ── Source inventory: no unserialized print presentation left ─────────
// Comment lines ignored (print-settings.ts names window.print() in a
// doc comment only).
const codeLines = (rel: string) =>
  read(rel)
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");
const printCallSites = walkSrc(resolve(root, "src"))
  .filter((p) => codeLines(p.slice(root.length + 1)).includes("window.print("))
  .map((p) => p.slice(root.length + 1));
check(
  "750 R30 SRC window.print( only inside native.printDocument",
  printCallSites.length === 1 && printCallSites[0] === "src/native.ts",
  `sites: ${printCallSites.join(", ") || "(none)"}`,
);
check(
  "750 R30 SRC app-menu Print routes through printDocument",
  read("src/app-menu.ts").includes("printDocument()") && !read("src/app-menu.ts").includes("window.print("),
);
check(
  "750 R30 SRC gallery print routes through printDocument",
  read("src/components/gallery-view.tsx").includes("printDocument()") &&
    !read("src/components/gallery-view.tsx").includes("window.print("),
);
check(
  "750 R30 SRC script print effect routes through printDocument",
  read("src/lib/script-effects.ts").includes("printDocument()") &&
    !read("src/lib/script-effects.ts").includes("window.print("),
);
check(
  '750 R30 SRC print shows through the dialog gate as "print"',
  read("src/native.ts").includes('runDialog("print"'),
);

// ── Source controls (pass on base; this lane must not disturb them) ───
const pluginHost = read("src/plugins/plugin-host-view.tsx");
check("750 R30 CONTROL plugin save panel gated", pluginHost.includes('runDialog("pluginSaveFile"'));
const mainRs = read("src-tauri/src/main.rs");
check(
  "750 R30 CONTROL rust pickers enqueue through the gate",
  (mainRs.match(/enqueue_picker/g) ?? []).length >= 6 && mainRs.includes("picker_done(picker_id"),
);
check(
  "750 R30 CONTROL no other Rust .dialog() presentations",
  (read("src-tauri/src/dialog_gate.rs").match(/\.dialog\(\)/g) ?? []).length === 1 &&
    (mainRs.match(/\.dialog\(\)/g) ?? []).length >= 6,
);

// ── Behavioural: fake window whose print panel we drive by hand ───────
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const printLog: string[] = [];
let printThrows = false;
const fakeWindow = {
  print() {
    printLog.push("print");
    if (printThrows) throw new Error("print panel refused");
  },
  addEventListener(type: string, fn: Listener) {
    const set = listeners.get(type) ?? new Set<Listener>();
    set.add(fn);
    listeners.set(type, set);
  },
  removeEventListener(type: string, fn: Listener) {
    listeners.get(type)?.delete(fn);
  },
};
const fireAfterprint = () => {
  printLog.push("afterprint");
  for (const fn of [...(listeners.get("afterprint") ?? [])]) fn();
};
const prevWindow = (globalThis as { window?: unknown }).window;
(globalThis as { window?: unknown }).window = fakeWindow;

type NativeModule = typeof import("../../src/native");
type GateModule = typeof import("../../src/lib/dialog-gate");
let native: NativeModule | null = null;
let gateMod: GateModule | null = null;
try {
  native = (await import("../../src/native")) as NativeModule;
} catch {
  native = null;
}
try {
  gateMod = (await import("../../src/lib/dialog-gate")) as GateModule;
} catch {
  gateMod = null;
}
const printDocument = native?.printDocument;
const dialogGate = gateMod?.dialogGate;
check("750 R30 imports dialog gate", typeof gateMod?.DialogGate === "function");
check("750 R30 PIN native.printDocument exists (base: window.print unserialized)", typeof printDocument === "function");

if (typeof printDocument === "function" && dialogGate) {
  // (P1) Print requested during a render span must not present until
  // the span ends; then it presents once and resolves on afterprint.
  {
    printLog.length = 0;
    const span = deferred<string>();
    const rendering = dialogGate.withRender("figure-svg", () => span.promise);
    await tick();
    let settled = false;
    const printing = printDocument().then(() => {
      settled = true;
    });
    await tick();
    check("750 R30 PIN print queues behind render span: not presented", !printLog.includes("print"));
    check(
      "750 R30 PIN print queued in gate snapshot",
      dialogGate.snapshot().queued.includes("print"),
      JSON.stringify(dialogGate.snapshot()),
    );
    span.resolve("done");
    await rendering;
    await tick(24);
    check("750 R30 PIN print presents after span ends", printLog.includes("print") && !settled);
    fireAfterprint();
    await printing;
    check("750 R30 PIN print resolves on afterprint", settled);
  }

  // (P2) Two concurrent prints present FIFO, one panel at a time.
  {
    printLog.length = 0;
    const first = printDocument();
    await tick(24);
    const second = printDocument();
    await tick(24);
    check(
      "750 R30 PIN second print waits for first panel",
      printLog.filter((e) => e === "print").length === 1,
      printLog.join(","),
    );
    fireAfterprint();
    await first;
    await tick(24);
    check(
      "750 R30 PIN second print presents after first afterprint",
      printLog.filter((e) => e === "print").length === 2,
    );
    fireAfterprint();
    await second;
  }

  // (P3) Print while a message dialog shows queues behind it.
  {
    printLog.length = 0;
    const show = deferred<string>();
    const dialog = dialogGate.runDialog("alert", async () => show.promise);
    await tick();
    const printing = printDocument();
    await tick(24);
    check("750 R30 PIN print queues behind showing dialog", !printLog.includes("print"));
    show.resolve("ok");
    await dialog;
    await tick(24);
    check("750 R30 PIN print presents after dialog dismisses", printLog.includes("print"));
    fireAfterprint();
    await printing;
  }

  // (P4) A throwing print() rejects to the caller and unwedges the gate.
  {
    printLog.length = 0;
    printThrows = true;
    const outcome = await printDocument().then(
      () => "resolved",
      (e: unknown) => `rejected:${e instanceof Error ? e.message : String(e)}`,
    );
    printThrows = false;
    check("750 R30 PIN print throw rejects to caller", outcome.startsWith("rejected:"), outcome);
    const after = await dialogGate.runDialog("alert", async () => "yes");
    check("750 R30 PIN gate unwedged after print throw", after === "yes");
  }
}

// ── Behavioural controls + forget trace (fresh gates, no singleton) ───
const { DialogGate, SharedProcessGate } = gateMod ?? ({} as GateModule);
if (typeof DialogGate === "function" && typeof SharedProcessGate === "function") {
  // (C1) Concurrent requests serialize FIFO, never two showing.
  {
    const shared = new SharedProcessGate(() => {});
    const gateA = new DialogGate(() => {}, shared, "project-1");
    const gateB = new DialogGate(() => {}, shared, "project-2");
    const order: string[] = [];
    let concurrent = 0;
    let maxConcurrent = 0;
    const mk = (name: string) => async () => {
      order.push(name);
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await tick(4);
      concurrent--;
      return name;
    };
    const answers = await Promise.all([
      gateA.runDialog("dlgA", mk("A")),
      gateB.runDialog("dlgB", mk("B")),
      gateA.runDialog("dlgC", mk("C")),
    ]);
    check(
      "750 R30 CONTROL concurrent dialogs FIFO, never two showing",
      order.join(",") === "A,B,C" && answers.join(",") === "A,B,C" && maxConcurrent === 1,
      `${order.join(",")} max=${maxConcurrent}`,
    );
  }

  // (C2) Destroy-while-queued: the dead window's dialog rejects, the
  // survivor behind it still grants.
  {
    const shared = new SharedProcessGate(() => {});
    const gateA = new DialogGate(() => {}, shared, "project-1");
    const gateB = new DialogGate(() => {}, shared, "project-2");
    const gateC = new DialogGate(() => {}, shared, "project-3");
    const showA = deferred<string>();
    const pA = gateA.runDialog("dlgA", async () => showA.promise);
    await tick();
    const bOutcome = gateB
      .runDialog("dlgB", async () => "b")
      .then(
        (v) => `resolved:${v}`,
        (e: unknown) => `rejected:${e instanceof Error ? e.message : String(e)}`,
      );
    const pC = gateC.runDialog("dlgC", async () => "c");
    await tick();
    shared.forgetWindow("project-2");
    check("750 R30 CONTROL destroy-while-queued rejects only its dialog", (await bOutcome).startsWith("rejected:"));
    showA.resolve("a");
    check("750 R30 CONTROL survivor grants after destroy-while-queued", (await pA) === "a" && (await pC) === "c");
  }

  // (F1) Forgetting a window whose ONLY stake is a parked render must
  // log the specific line only — no generic forget line on top.
  {
    const sharedLog: string[] = [];
    const shared = new SharedProcessGate((line) => sharedLog.push(line));
    const gateA = new DialogGate(() => {}, shared, "project-1");
    const gateB = new DialogGate(() => {}, shared, "project-2");
    const showA = deferred<string>();
    const pA = gateA.runDialog("dlgA", async () => showA.promise);
    await tick();
    const parked = gateB.beginRender("figB").then(
      () => "registered",
      (e: unknown) => `rejected:${e instanceof Error ? e.message : String(e)}`,
    );
    await tick();
    sharedLog.length = 0;
    shared.forgetWindow("project-2");
    // Race a real-time bound: on base (no tombstone) the parked span
    // re-parks on retry and never settles — the timeout turns that
    // hang into a named failure instead of a stuck pin.
    const outcome = await Promise.race([
      parked,
      new Promise<string>((res) => setTimeout(() => res("timeout:after-3s"), 3000)),
    ]);
    check("750 R30 PIN forget parked-render rejects the span", outcome.startsWith("rejected:"), outcome);
    check(
      "750 R30 PIN forget parked-render logs specific line only",
      sharedLog.some((l) => l.includes("forget queued render")) &&
        !sharedLog.some((l) => /xwindow forget \(window=/.test(l)),
      sharedLog.join(" | "),
    );
    // Tombstone (Rust parity): late gate calls for the forgotten
    // window refuse at once instead of re-parking forever.
    const bounded = <T>(p: Promise<T>) =>
      Promise.race([
        p.then(
          (v) => `resolved:${String(v)}`,
          (e: unknown) => `rejected:${e instanceof Error ? e.message : String(e)}`,
        ),
        new Promise<string>((res) => setTimeout(() => res("timeout:after-1s"), 1000)),
      ]);
    const lateBegin = await bounded(shared.beginRender("project-2", "late"));
    check("750 R30 PIN forgotten window beginRender refuses (tombstone)", lateBegin.startsWith("rejected:"), lateBegin);
    const lateAcquire = await bounded(shared.acquireDialog("project-2", "late"));
    check("750 R30 PIN forgotten window acquire refuses (tombstone)", lateAcquire.startsWith("rejected:"), lateAcquire);
    showA.resolve("a");
    await pA;
  }
}

(globalThis as { window?: unknown }).window = prevWindow;
console.log(`\ncrash750 plane30 pin: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
