/// <reference types="node" />
// Lane E (plane21) — seq 750 narrowing pin (NOT a fix claim).
//
// The four .ips crashes (2.6.4/2.6.5/2.7.0) fault in WebKit
// RemoteLayerTreeDrawingAreaProxyMac::didCommitLayerTree while a
// dialog_message worker is parked in blocking_show_with_result.
// The process gate already serializes dialogs against REGISTERED
// export spans, but three offscreen exporters released their span
// with the detached-div purge still floating unawaited
// (`void loadPlotly().then(purge); el.remove();` in a finally):
// the purge's layer commits could land after the span ended and a
// dialog had been granted. This head awaits the purge (guarded)
// before removing the div, inside the span. The Rust gate gains
// showing/shown trace lines bracketing the physical presentation
// and an orphan note when forget_window frees a showing slot
// whose blocking_show cannot be cancelled.
//
// FAILS on base 3219c06a (void purge + no showing/shown trace):
// the three purge pins + the three Rust trace pins. PASSES here.
// Standalone: node --import tsx tests/plane21/seq750.ts
// (or the repo's tsx binary from a worktree without node_modules).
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

// ── Offscreen exporters: purge awaited inside the span ─────────────
// The detached div's purge commits layers; it must finish (or fail
// guarded) before el.remove() and before withRender's span-end
// backend call, so no commit from this exporter can land after a
// dialog is granted in the gap.
for (const [name, rel] of [
  ["figure-export drawFigureImage", "src/views/figures/figure-export.ts"],
  ["script-graph-export offscreen draw", "src/views/graphs/script-graph-export.ts"],
  ["mcp-export offscreen draw", "src/store/mcp-export.ts"],
] as const) {
  const src = read(rel);
  const purged = src.indexOf("Plotly.purge(el)");
  const finallyAt = purged >= 0 ? src.lastIndexOf("} finally {", purged) : -1;
  const awaited = finallyAt >= 0 ? src.indexOf("await loadPlotly()", finallyAt) : -1;
  const removeAt = purged >= 0 ? src.indexOf("el.remove()", purged) : -1;
  check(
    `750 PURGE ${name}: purge awaited before el.remove()`,
    finallyAt >= 0 && awaited > finallyAt && awaited < purged && removeAt > purged,
    "purge still floats void after the span (base) or remove precedes it",
  );
  check(
    `750 PURGE ${name}: no void floating purge remains`,
    !src.includes("void loadPlotly().then((Plotly) => Plotly.purge(el));"),
    "a floating purge can commit after the span ends",
  );
}

// ── Rust dialog_message: physical presentation bracketed in trace ──
const rustGate = read("src-tauri/src/dialog_gate.rs");
const msgStart = rustGate.indexOf("pub(crate) async fn dialog_message");
const msgFn = rustGate.slice(msgStart, rustGate.indexOf("#[cfg(test)]", msgStart));
const iAcquire = msgFn.indexOf("gate.acquire(&win, &label).await");
const iShowing = msgFn.indexOf("[titer/dialog] xwindow showing");
const iBlock = msgFn.indexOf("builder.blocking_show_with_result()");
const iShown = msgFn.indexOf("[titer/dialog] xwindow shown");
const iRelease = msgFn.indexOf("gate.release_id(id, &win, &label)");
check(
  "750 TRACE dialog_message logs showing before blocking_show",
  iAcquire >= 0 && iShowing > iAcquire && iShowing < iBlock,
  "no trace line brackets the physical sheet presentation",
);
check(
  "750 TRACE dialog_message logs shown after blocking_show returns",
  iBlock >= 0 && iShown > iBlock && iShown < iRelease,
  "no trace line marks presentation end (double-show is invisible)",
);

// ── Rust forget_window: orphaned showing slot called out ───────────
const forgetStart = rustGate.indexOf("pub(crate) fn forget_window");
const forgetFn = rustGate.slice(forgetStart, rustGate.indexOf("fn pump(", forgetStart));
check(
  "750 TRACE forget_window notes the in-flight presentation cannot be cancelled",
  forgetFn.includes("xwindow forget showing") && forgetFn.includes("cannot be cancelled"),
  "freeing a showing slot reads as clean while its sheet may still be up",
);

// ── Control: the underlying serialization still holds ──────────────
const { SharedProcessGate } = await import("../../src/lib/dialog-gate");
{
  const lines: string[] = [];
  const gate = new SharedProcessGate((l: string) => lines.push(l));
  await gate.beginRender("project-1", "figure-svg");
  let dialogShown = false;
  const pending = gate.acquireDialog("project-2", "alert").then(() => {
    dialogShown = true;
  });
  await Promise.resolve();
  await Promise.resolve();
  check("750 CTRL dialog queues while a render span runs", !dialogShown);
  await gate.endRender("project-1", "figure-svg");
  await pending;
  check("750 CTRL dialog grants after the span ends", dialogShown);
}

console.log(`\nplane21 seq750: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All plane21 seq750 narrowing checks pass (narrowing, NOT a seq750 fix claim).");
