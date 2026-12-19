/// <reference types="node" />
// Lane E (plane13) — seq 750 cross-window pin: native dialog
// presentation is serialized PROCESS-WIDE, not per-window.
//
// PR #223 (2.6.1) serialized dialogs in each window's JS gate, but
// every project window is its own webview with its own DialogGate
// instance, so window B's dialog still presented over window A's
// Plotly export churn — the didCommitLayerTree SIGSEGV reproduced
// twice in 2.6.1 E2E reruns (workers parked in
// MessageDialogResult::recv), with new titer-*.ips on 2026-12-16.
//
// Invariant pinned here: a dialog requested in ANY window waits
// while ANY window's render/export span is in flight; one native
// dialog presents at a time across the whole process, FIFO; spans
// that throw still release waiters; a forgotten (destroyed) window's
// spans and queued dialogs cannot wedge the survivors; every
// cross-window transition logs an `xwindow` line. Two DialogGates
// sharing one SharedProcessGate simulate two windows sharing the
// Rust DialogGateState (src-tauri/src/dialog_gate.rs). Source checks
// pin the Rust wiring (gate state, dialog_message presenting inside
// the gate, gated choose_* pickers, Destroyed cleanup, the native.ts
// backend attachment, context-menu gating, the MCP/script-graph
// spans) — they fail on base 6458ce43, where none of it exists.
// Standalone: node --import tsx tests/plane13/crash750.ts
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

// ── Source wiring: the Rust process gate ───────────────────────────────
const rustGate = read("src-tauri/src/dialog_gate.rs");
check("750 XWIN SRC rust gate module exists", rustGate !== "");
check("750 XWIN SRC rust gate state + busy/show/queue", rustGate.includes("DialogGateState") && rustGate.includes("busy") && rustGate.includes("Showing"));
check(
  "750 XWIN SRC rust gate logs xwindow transitions",
  rustGate.includes("[titer/dialog] xwindow render begin") &&
    rustGate.includes("xwindow queued") &&
    rustGate.includes("xwindow granted") &&
    rustGate.includes("xwindow release") &&
    rustGate.includes("xwindow forget"),
);
const dialogMessageFn = rustGate.slice(rustGate.indexOf("pub(crate) async fn dialog_message"));
check(
  "750 XWIN SRC message presents inside the gate (blocking_show_with_result after acquire)",
  dialogMessageFn.includes("blocking_show_with_result") &&
    dialogMessageFn.indexOf("gate.acquire(&win, &label).await?") < dialogMessageFn.indexOf("blocking_show_with_result") &&
    dialogMessageFn.includes("gate.release_id(id, &win, &label)"),
);

const mainRs = read("src-tauri/src/main.rs");
check("750 XWIN SRC gate state managed", mainRs.includes(".manage(dialog_gate::DialogGateState::default())"));
for (const cmd of ["dialog_gate_begin", "dialog_gate_end", "dialog_gate_acquire", "dialog_gate_release", "dialog_message"]) {
  check(`750 XWIN SRC command registered: ${cmd}`, mainRs.includes(`dialog_gate::${cmd}`));
}
for (const [fn, label] of [
  ["choose_project", "chooseProject"],
  ["choose_prism_file", "choosePrismFile"],
  ["choose_data_file", "chooseDataFile"],
  ["choose_fcs_file", "chooseFcsFile"],
  ["choose_wsp_file", "chooseWspFile"],
  ["choose_method_file", "chooseMethodFile"],
  ["choose_merge_file", "chooseMergeFile"],
] as const) {
  const from = mainRs.indexOf(`fn ${fn}(`);
  const next = mainRs.indexOf("#[tauri::command]", from + 1);
  const body = from >= 0 ? mainRs.slice(from, next > from ? next : undefined) : "";
  check(
    `750 XWIN SRC ${fn} picker gated (${label})`,
    body.includes("enqueue_picker") && body.includes(`"${label}"`) && body.includes("picker_done"),
    "picker presents outside the process gate FIFO",
  );
}
check(
  "750 XWIN SRC destroyed window forgotten from the gate",
  mainRs.includes("DialogGateState>().forget_window(&label)"),
);
check(
  "750 XWIN SRC no ungated pick_file outside presenters (7 pickers, all in choose_*)",
  (mainRs.match(/\.pick_file\(/g) ?? []).length === 7,
  `${(mainRs.match(/\.pick_file\(/g) ?? []).length} pick_file sites`,
);

// ── Source wiring: the JS side ─────────────────────────────────────────
const gateSrc = read("src/lib/dialog-gate.ts");
check(
  "750 XWIN SRC JS process backend + shared gate exported",
  gateSrc.includes("export interface ProcessGateBackend") &&
    gateSrc.includes("export class SharedProcessGate") &&
    gateSrc.includes("skipProcessAcquire"),
);
const native = read("src/native.ts");
check(
  "750 XWIN SRC native attaches Rust backend with window label",
  native.includes("dialogGate.setProcessGate(processGateBackend") &&
    native.includes('invoke<void>("dialog_gate_begin"') &&
    native.includes('invoke<number>("dialog_gate_acquire"'),
);
check(
  "750 XWIN SRC message dialogs present via Rust dialog_message (skipProcessAcquire)",
  native.includes('invoke<string>("dialog_message"') && native.includes('invoke<string>("dialog_message"') && native.includes("skipProcessAcquire: true"),
);
check(
  "750 XWIN SRC buttons conversion mirrors the plugin guest",
  native.includes("messageButtonsToRust") &&
    native.includes("OkCancelCustom") &&
    native.includes("YesNoCancelCustom") &&
    native.includes("OkCustom"),
);
check(
  "750 XWIN SRC context-menu popup gated",
  native.includes('runDialog("contextMenu"'),
);
check(
  "750 XWIN SRC plugin message() only in the non-native fallback",
  native.includes("() => message(detail, opts)") && !native.includes("await message("),
);
// CONTROL: dialog wording is unchanged by the cross-window move (#223 wording).
for (const wording of [
  "Your changes will be lost if you don't save them.",
  "Open Privacy Settings",
  "Update Automatically",
  "Download Manually Instead?",
]) {
  check(`750 XWIN CONTROL wording kept: ${wording.slice(0, 28)}…`, native.includes(wording));
}
// Busy spans: the #223 four, plus the two offscreen paths that churned
// Plotly with no span (MCP/gallery and script-graph exports).
const figureExport = read("src/views/figures/figure-export.ts");
for (const label of ["figure-raster", "figure-svg", "figure-pdf"]) {
  check(`750 XWIN SRC figure-export span kept: ${label}`, figureExport.includes(`withRender("${label}"`));
}
check(
  "750 XWIN SRC graph-export span kept",
  read("src/views/graphs/graph-export.ts").includes('withRender("graph-toImage"'),
);
check(
  "750 XWIN SRC mcp-export offscreen span registered",
  read("src/store/mcp-export.ts").includes('withRender("mcp-graph"'),
);
const scriptExport = read("src/views/graphs/script-graph-export.ts");
check(
  "750 XWIN SRC script-graph spans registered",
  scriptExport.includes('withRender("script-graph"') && scriptExport.includes('withRender("script-graph-page"'),
);
check(
  "750 XWIN SRC plugin-host save still routes through the gate",
  read("src/plugins/plugin-host-view.tsx").includes('runDialog("pluginSaveFile"'),
);

// ── Cross-window behaviour: two gates, one process gate ────────────────
type GateModule = typeof import("../../src/lib/dialog-gate");
let mod: GateModule | null = null;
try {
  mod = (await import("../../src/lib/dialog-gate")) as GateModule;
} catch {
  mod = null;
}
const { DialogGate, SharedProcessGate } = mod ?? ({} as GateModule);
check("750 XWIN BEHAVIOUR shared process gate imports", typeof SharedProcessGate === "function");

if (mod && typeof SharedProcessGate === "function") {
  const setup = () => {
    const logs: string[] = [];
    const sharedLog: string[] = [];
    const shared = new SharedProcessGate((line) => sharedLog.push(line));
    const gateA = new DialogGate((line) => logs.push(`A ${line}`), shared, "project-1");
    const gateB = new DialogGate((line) => logs.push(`B ${line}`), shared, "project-2");
    return { logs, sharedLog, shared, gateA, gateB };
  };

  // (1) Window B's dialog waits out window A's render span, releases after.
  {
    const { logs, sharedLog, gateA, gateB } = setup();
    const span = deferred<string>();
    const shown: string[] = [];
    const rendering = gateA.withRender("figure-svg", () => span.promise);
    await tick();
    const dialog = gateB.runDialog("alert", async () => {
      shown.push("B alert");
      return "Ok";
    });
    await tick();
    const deferredWhileBusy = shown.length === 0;
    span.resolve("svg");
    await rendering;
    const answer = await dialog;
    check(
      "750 XWIN PIN B dialog deferred while A renders, shown after span ends",
      deferredWhileBusy && shown.join() === "B alert" && answer === "Ok",
      JSON.stringify({ deferredWhileBusy, shown, answer }),
    );
    check(
      "750 XWIN PIN deferral + grant logged xwindow",
      logs.some((l) => l.includes('xwindow acquire "alert" (window=project-2)')) &&
        sharedLog.some((l) => l.includes('xwindow queued "alert" (window=project-2')) &&
        sharedLog.some((l) => l.includes('xwindow granted "alert" (window=project-2,')) &&
        sharedLog.some((l) => l.includes('xwindow render begin "figure-svg" (window=project-1')),
      `logs=${logs.slice(0, 6).join(" | ")} shared=${sharedLog.join(" | ")}`,
    );
  }

  // (2) One dialog at a time across windows; dismiss releases the next.
  {
    const { gateA, gateB } = setup();
    const first = deferred<string>();
    const shown: string[] = [];
    const dialogA = gateA.runDialog("confirmDelete", async () => {
      shown.push("A");
      return first.promise;
    });
    await tick();
    const dialogB = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    await tick();
    const held = shown.join() === "A";
    first.resolve("Delete");
    await dialogA;
    await dialogB;
    check(
      "750 XWIN PIN cross-window dialogs serialize one-at-a-time FIFO",
      held && shown.join() === "A,B",
      JSON.stringify({ held, shown }),
    );
  }

  // (3) Process FIFO: queued during A's span, B's dialog wins before a
  // dialog A itself queues in the same window after the span.
  {
    const { gateA, gateB } = setup();
    const span = deferred<string>();
    const shown: string[] = [];
    const rendering = gateA.withRender("figure-svg", () => span.promise);
    await tick();
    const dialogB = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    const dialogA = gateA.runDialog("pickSavePath", async () => {
      shown.push("A");
      return "/tmp/x.png";
    });
    await tick();
    span.resolve("svg");
    await rendering;
    await dialogB;
    await dialogA;
    check(
      "750 XWIN PIN process FIFO across windows (earlier-queued B first)",
      shown.join() === "B,A",
      JSON.stringify({ shown }),
    );
  }

  // (4a) A throwing render span still releases the other window's dialog.
  {
    const { gateA, gateB } = setup();
    const shown: string[] = [];
    let caught = "";
    const rendering = gateA
      .withRender("figure-raster", async () => {
        throw new Error("plotly died");
      })
      .catch((err) => {
        caught = err instanceof Error ? err.message : String(err);
      });
    const dialog = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    await rendering;
    await dialog;
    check(
      "750 XWIN PIN throwing render span releases cross-window dialog",
      caught === "plotly died" && shown.join() === "B",
      JSON.stringify({ caught, shown }),
    );
  }

  // (4b) A throwing dialog releases the process slot for the next window.
  {
    const { gateA, gateB } = setup();
    const shown: string[] = [];
    const dialogA = gateA
      .runDialog("alert", async () => {
        shown.push("A");
        throw new Error("sheet failed");
      })
      .catch((err) => (err instanceof Error ? err.message : String(err)));
    const dialogB = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    const aErr = await dialogA;
    await dialogB;
    check(
      "750 XWIN PIN throwing dialog releases process slot cross-window",
      aErr === "sheet failed" && shown.join() === "A,B",
      JSON.stringify({ aErr, shown }),
    );
  }

  // (5) Two windows busy: the dialog waits for BOTH spans.
  {
    const { gateA, gateB } = setup();
    const spanA = deferred<string>();
    const spanB = deferred<string>();
    const renderA = gateA.withRender("figure-svg", () => spanA.promise);
    const renderB = gateB.withRender("graph-toImage", () => spanB.promise);
    await tick();
    const shown: string[] = [];
    const dialog = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    await tick();
    spanA.resolve("a");
    await renderA;
    await tick();
    const stillDeferred = shown.length === 0;
    spanB.resolve("b");
    await renderB;
    await dialog;
    check(
      "750 XWIN PIN dialog waits for every window's span (nested busy)",
      stillDeferred && shown.join() === "B",
      JSON.stringify({ stillDeferred, shown }),
    );
  }

  // (6) Forgotten window: its busy span frees B's dialog; its own
  // queued dialog rejects instead of wedging.
  {
    const { sharedLog, shared, gateA, gateB } = setup();
    gateA.beginRender("figure-svg");
    const shown: string[] = [];
    const dialogB = gateB.runDialog("alert", async () => {
      shown.push("B");
      return "Ok";
    });
    await tick();
    const deferredWhileBusy = shown.length === 0;
    shared.forgetWindow("project-1");
    await dialogB;
    check(
      "750 XWIN PIN forgotten window's span frees cross-window dialog",
      deferredWhileBusy && shown.join() === "B" && gateB.snapshot().process?.busy === 0,
      JSON.stringify({ deferredWhileBusy, shown, snap: gateB.snapshot().process }),
    );
    check(
      "750 XWIN PIN forget logged",
      sharedLog.some((l) => l.includes('xwindow forget busy=1 (window=project-1')),
      sharedLog.join(" | "),
    );

    const second = setup();
    const hang = deferred<string>();
    const dialogB2 = second.gateB.runDialog("askToUpdate", async () => hang.promise);
    await tick();
    const dialogA2 = second.gateA
      .runDialog("alert", async () => "Ok")
      .then(
        () => "resolved",
        (err: unknown) => (err instanceof Error ? err.message : String(err)),
      );
    await tick();
    second.shared.forgetWindow("project-1");
    const aOutcome = await dialogA2;
    hang.resolve("Later");
    await dialogB2;
    check(
      "750 XWIN PIN forgotten window's queued dialog rejects, survivor unaffected",
      aOutcome.includes("project-1") && aOutcome.includes("closed"),
      aOutcome,
    );
  }

  // (7) skipProcessAcquire: the show presents inside the Rust gate
  // (dialog_message), so the JS backend must not take a second slot —
  // the dialog shows locally while another window is busy (Rust waits).
  {
    const { gateA, gateB } = setup();
    const span = deferred<string>();
    const rendering = gateA.withRender("figure-svg", () => span.promise);
    await tick();
    const shown: string[] = [];
    const dialog = gateB.runDialog(
      "alert",
      async () => {
        shown.push("B");
        return "Ok";
      },
      { skipProcessAcquire: true },
    );
    await tick();
    const shownWhileBusy = shown.join() === "B";
    span.resolve("svg");
    await rendering;
    await dialog;
    check(
      "750 XWIN PIN skipProcessAcquire shows without a second JS slot",
      shownWhileBusy,
      JSON.stringify({ shown }),
    );
  }

  // (8) Snapshot exposes process state; unbalanced backend end is logged.
  {
    const { sharedLog, shared, gateA } = setup();
    await shared.beginRender("project-9", "figure-pdf");
    const snap = gateA.snapshot().process;
    await shared.endRender("project-9", "figure-pdf");
    await shared.endRender("project-9", "figure-pdf");
    check(
      "750 XWIN PIN process snapshot + unbalanced end logged, no wedge",
      snap?.busy === 1 && snap?.queued.length === 0 &&
        sharedLog.some((l) => l.includes("without a matching begin")),
      JSON.stringify({ snap }),
    );
  }
} else {
  for (const name of [
    "750 XWIN PIN B dialog deferred while A renders, shown after span ends",
    "750 XWIN PIN cross-window dialogs serialize one-at-a-time FIFO",
    "750 XWIN PIN process FIFO across windows (earlier-queued B first)",
    "750 XWIN PIN throwing render span releases cross-window dialog",
    "750 XWIN PIN throwing dialog releases process slot cross-window",
    "750 XWIN PIN dialog waits for every window's span (nested busy)",
    "750 XWIN PIN forgotten window's span frees cross-window dialog",
    "750 XWIN PIN skipProcessAcquire shows without a second JS slot",
  ]) {
    check(name, false, "SharedProcessGate missing (base)");
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All plane13 crash750 cross-window checks pass.");
