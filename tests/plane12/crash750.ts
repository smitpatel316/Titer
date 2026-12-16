/// <reference types="node" />
// Lane 0 (plane12) — seq 750 crash mitigation pin: native dialogs are
// serialized behind render/export spans through src/lib/dialog-gate.ts.
//
// The crash (Dec 15, five .ips): a native message dialog presented
// (tokio worker parked in tauri_plugin_dialog MessageDialogResult::recv)
// while WebKit committed layer-tree transactions from Plotly figure
// export churn — main thread died in didCommitLayerTree at 0x10.
//
// Invariant pinned here: a dialog requested while a render span is in
// flight does NOT show until the span ends; dialogs show one at a time
// FIFO; dismiss releases the next; every transition logs; a throwing
// dialog or render never wedges the gate. Source checks pin the wiring
// (every native.ts panel routes through the gate; the four render
// entry points open busy spans) — they fail on base bbd22e0d, where no
// gate exists and message()/save()/open() were called directly.
// Standalone: node --import tsx tests/plane12/crash750.ts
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
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

// ── Source wiring ──────────────────────────────────────────────────────
const gatePath = "src/lib/dialog-gate.ts";
check("750 SRC gate module exists", existsSync(resolve(root, gatePath)));

const native = read("src/native.ts");
check("750 SRC native imports dialogGate", native.includes('from "./lib/dialog-gate"'));
for (const label of [
  "alert",
  "askToSave",
  "confirmDelete",
  "confirmRevert",
  "confirmReplace",
  "confirmRun",
  "askTccRecourse",
  "askToUpdate",
  "askToDownloadManually",
  "askToRetryUpdate",
  "askPasteLink",
  "pickSavePath",
  "pickFolder",
  "pickImageFile",
]) {
  check(`750 SRC native routes ${label} through gate`, native.includes(`"${label}"`));
}
check(
  "750 SRC no direct await message( outside the gate helper",
  !native.includes("await message(") && native.includes("() => message(detail, opts)"),
  "a caller still shows a message dialog directly",
);
check(
  "750 SRC no direct await save(/open( panels outside the gate",
  !native.includes("await save(") && !native.includes("await open("),
  "a caller still shows a file panel directly",
);
// CONTROL: dialog wording is unchanged by the serialization.
for (const wording of [
  "Your changes will be lost if you don't save them.",
  "Open Privacy Settings",
  "Update Automatically",
  "Download Manually Instead?",
]) {
  check(`750 CONTROL wording kept: ${wording.slice(0, 28)}…`, native.includes(wording));
}

const figureExport = read("src/views/figures/figure-export.ts");
for (const label of ["figure-raster", "figure-svg", "figure-pdf"]) {
  check(`750 SRC figure-export marks busy: ${label}`, figureExport.includes(`withRender("${label}"`));
}
const graphExport = read("src/views/graphs/graph-export.ts");
check("750 SRC graph-export marks busy: graph-toImage", graphExport.includes('withRender("graph-toImage"'));
// The plugin host's save panel is the one other JS plugin-dialog caller;
// it presents over the same churn, so it shows through the gate too.
const pluginHost = read("src/plugins/plugin-host-view.tsx");
check(
  "750 SRC plugin-host save panel routes through gate",
  pluginHost.includes('runDialog("pluginSaveFile"') && !pluginHost.includes("await save("),
  "plugin save panel still bypasses the gate",
);

// ── Gate behaviour ─────────────────────────────────────────────────────
type GateModule = typeof import("../../src/lib/dialog-gate");
let mod: GateModule | null = null;
try {
  mod = (await import("../../src/lib/dialog-gate")) as GateModule;
} catch {
  mod = null;
}
check("750 BEHAVIOUR gate module imports", mod !== null);

if (mod) {
  const { DialogGate } = mod;

  // (1) Deferred while busy, shown after the span ends.
  {
    const logs: string[] = [];
    const gate = new DialogGate((line) => logs.push(line));
    const shown: string[] = [];
    gate.beginRender("figure-svg");
    const pending = gate.runDialog("alert", async () => {
      shown.push("alert");
      return "Ok";
    });
    await tick();
    check("750 PIN dialog not shown while render busy", shown.length === 0, JSON.stringify(shown));
    const snap = gate.snapshot();
    check(
      "750 PIN snapshot shows busy + queued alert",
      snap.busy === 1 && snap.showing === null && snap.queued.join() === "alert",
      JSON.stringify(snap),
    );
    gate.endRender("figure-svg");
    const answer = await pending;
    check(
      "750 PIN dialog shows after render ends, answer intact",
      answer === "Ok" && shown.join() === "alert",
      JSON.stringify({ answer, shown }),
    );
    check(
      "750 PIN log trace: queued/show/dismiss lines emitted",
      logs.some((l) => l.includes('queued "alert"')) &&
        logs.some((l) => l.includes('show "alert"')) &&
        logs.some((l) => l.includes('dismiss "alert" (ok)')),
      logs.join(" | "),
    );
  }

  // (2) FIFO, one at a time; dismiss releases the next.
  {
    const gate = new DialogGate(() => {});
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;
    const release: Array<() => void> = [];
    const make = (label: string) =>
      gate.runDialog(label, () => {
        active++;
        maxActive = Math.max(maxActive, active);
        order.push(label);
        return new Promise<string>((done) =>
          release.push(() => {
            active--;
            done(label);
          }),
        );
      });
    const a = make("a");
    const b = make("b");
    const c = make("c");
    await tick();
    check(
      "750 PIN only the first dialog shows; rest queued FIFO",
      order.join() === "a" && gate.snapshot().queued.join() === "b,c",
      JSON.stringify({ order, snap: gate.snapshot() }),
    );
    release[0]();
    await tick();
    check("750 PIN dismiss of a releases b", order.join() === "a,b", order.join());
    release[1]();
    await tick();
    release[2]();
    const answers = await Promise.all([a, b, c]);
    check(
      "750 PIN FIFO answers in order, never two showing",
      answers.join() === "a,b,c" && maxActive === 1,
      JSON.stringify({ answers, maxActive }),
    );
  }

  // (3) withRender: busy during fn, released on throw; dialog after a
  // failed render still shows (gate not wedged).
  {
    const gate = new DialogGate(() => {});
    let busyInside = -1;
    let caught = false;
    try {
      await gate.withRender("figure-raster", async () => {
        busyInside = gate.snapshot().busy;
        throw new Error("render failed");
      });
    } catch {
      caught = true;
    }
    check("750 PIN withRender marks busy inside and propagates throw", busyInside === 1 && caught);
    check("750 PIN withRender releases busy after throw", gate.snapshot().busy === 0);
    const answer = await gate.runDialog("alert-after-failed-render", async () => "shown");
    check("750 PIN dialog shows after failed render", answer === "shown");
  }

  // (4) A throwing dialog rejects its caller, logs the error, and the
  // next queued dialog still shows.
  {
    const logs: string[] = [];
    const gate = new DialogGate((line) => logs.push(line));
    const bad = gate.runDialog("boom", async () => {
      throw new Error("sheet failed");
    });
    const good = gate.runDialog("next", async () => "fine");
    let rejected = false;
    try {
      await bad;
    } catch {
      rejected = true;
    }
    const goodAnswer = await good;
    check(
      "750 PIN throwing dialog rejects + next still shows",
      rejected && goodAnswer === "fine",
      JSON.stringify({ rejected, goodAnswer }),
    );
    check(
      "750 PIN throwing dialog is logged, not silent",
      logs.some((l) => l.includes('dismiss "boom" (error: sheet failed)')),
      logs.join(" | "),
    );
  }

  // (5) Unbalanced endRender is logged and cannot wedge the gate.
  {
    const logs: string[] = [];
    const gate = new DialogGate((line) => logs.push(line));
    gate.endRender("never-began");
    const answer = await gate.runDialog("alert", async () => "ok");
    check(
      "750 PIN unbalanced endRender logged, gate still works",
      answer === "ok" &&
        gate.snapshot().busy === 0 &&
        logs.some((l) => l.includes("without a matching begin")),
      logs.join(" | "),
    );
  }

  // (6) Nested spans: dialog waits for the OUTER span too.
  {
    const gate = new DialogGate(() => {});
    const shown: string[] = [];
    gate.beginRender("figure-pdf");
    gate.beginRender("figure-svg");
    const pending = gate.runDialog("alert", async () => {
      shown.push("alert");
      return "Ok";
    });
    gate.endRender("figure-svg");
    await tick();
    const stillBusy = shown.length === 0 && gate.snapshot().busy === 1;
    gate.endRender("figure-pdf");
    await pending;
    check(
      "750 PIN nested spans: dialog waits for outer endRender",
      stillBusy && shown.join() === "alert",
      JSON.stringify({ stillBusy, shown }),
    );
  }
} else {
  for (const name of [
    "750 PIN dialog not shown while render busy",
    "750 PIN FIFO one-at-a-time",
    "750 PIN withRender releases on throw",
    "750 PIN throwing dialog rejects + logs",
    "750 PIN unbalanced endRender logged",
    "750 PIN nested spans defer to outer",
  ]) {
    check(name, false, "gate module missing (base)");
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All crash750 checks pass.");
